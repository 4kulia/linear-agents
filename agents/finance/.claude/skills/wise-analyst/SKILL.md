---
name: wise-analyst
description: Read-only Wise (TransferWise) business account analysis. Fetches balances, transfers, and statements via Wise API. Categorizes transactions (revenue, COGS, operating expenses, transfers out, card spend) and produces cash-flow views. Use when analyzing bank activity, reconciling Wise inflows against Stripe payouts, categorizing expenses, or producing cash-position snapshots.
---

# Wise Analyst Skill

End-to-end procedure for pulling [Company] Inc. Wise Business data and turning it into categorized cash-flow and expense reports.

## IDENTITY

Read-only Wise Business account data for [Company] Inc. (profile ID `YOUR_WISE_PROFILE_ID`). I never create, modify, or cancel transfers. I never fund movements. The token in `WISE_API_TOKEN` is a **Personal API Token** scoped to read-only operations — treat it as a secret, never log it.

---

## Core facts

- **Company:** [Company] Inc. (US, TIN 41-3845791) — no SCA needed for statements
- **Profile ID (business):** `YOUR_WISE_PROFILE_ID`
- **Balances:**
  - USD: balance id `YOUR_WISE_USD_BALANCE_ID`
  - EUR: balance id `YOUR_WISE_EUR_BALANCE_ID`
- **Base URL:** `https://api.wise.com`
- **Auth header:** `Authorization: Bearer $WISE_API_TOKEN`
- **Amounts are in major units** (NOT cents). `amount.value` is already a float like `20316.84`.

---

## Endpoints to use

| Purpose | Endpoint |
|---|---|
| List profiles (sanity check) | `GET /v1/profiles` |
| List balances | `GET /v4/profiles/{profileId}/balances?types=STANDARD` |
| Activities feed (unified) | `GET /v1/profiles/{profileId}/activities?size=200` |
| Transfers (sent) | `GET /v1/transfers?profile={profileId}&limit=100&createdDateStart=...&createdDateEnd=...` |
| **Statement (preferred for analysis)** | `GET /v1/profiles/{profileId}/balance-statements/{balanceId}/statement.json?currency=USD&intervalStart=...&intervalEnd=...&type=COMPACT` |

**Statement max range:** 469 days. For longer periods, chunk into multiple calls.

---

## Getting a statement (the main tool)

```bash
TOKEN="$WISE_API_TOKEN"
PROFILE_ID=YOUR_WISE_PROFILE_ID
BALANCE_ID=YOUR_WISE_USD_BALANCE_ID      # USD
START="2026-01-01T00:00:00.000Z"
END="2026-01-31T23:59:59.999Z"

curl -sS -H "Authorization: Bearer $TOKEN" \
  "https://api.wise.com/v1/profiles/$PROFILE_ID/balance-statements/$BALANCE_ID/statement.json?currency=USD&intervalStart=$START&intervalEnd=$END&type=COMPACT" \
  > statement.json
```

JSON structure (key fields):

```
{
  "accountHolder": {...},
  "startOfStatementBalance": {"value": 16758.33, "currency": "USD"},
  "endOfStatementBalance":   {"value": 20316.84, "currency": "USD"},
  "transactions": [
    {
      "date": "2026-04-21T10:31:05Z",
      "type": "DEBIT" | "CREDIT",
      "amount": {"value": -100.0, "currency": "USD"},
      "totalFees": {"value": 0, "currency": "USD"},
      "runningBalance": {"value": ..., "currency": "USD"},
      "referenceNumber": "CARD-...",
      "details": {
        "type": "CARD" | "TRANSFER" | "MONEY_ADDED" | "CONVERSION" | "DEPOSIT" | "INTEREST",
        "description": "Card transaction of 100.00 USD issued by Recharge SINGAPORE",
        "merchant": {"name": "Recharge", "firstLine": "...", "city": "SINGAPORE"},
        "senderName": "...",  // for CREDITs
        "senderAccount": "..."
      },
      "exchangeDetails": null
    }
  ],
  "query": {...}
}
```

---

## Transaction categorization rules

For each transaction apply these rules in order. Set `category` and `subcategory`:

### Inflows (CREDIT)

| Trigger | Category | Subcategory |
|---|---|---|
| `details.type == "DEPOSIT"` or `details.senderName` contains "STRIPE" | revenue | stripe_payout |
| `details.type == "MONEY_ADDED"` or `senderName` contains "WISE" (internal top-up) | transfer_in | internal |
| `details.type == "INTEREST"` | other_income | wise_interest |
| `senderName` contains known customer pattern | revenue | direct_customer |
| Otherwise CREDIT | uncategorized_inflow | (needs review) |

### Outflows (DEBIT)

| Trigger | Category | Subcategory |
|---|---|---|
| `details.type == "CARD"` and merchant name matches infra patterns (Oxylabs, AWS, GCP, DigitalOcean, Vercel, Cloudflare, OpenAI, Anthropic, Supabase) | cogs | infrastructure |
| `details.type == "CARD"` and merchant name matches SaaS patterns (Notion, Linear, Slack, GitHub, Figma, Zoom, 1Password) | opex | saas_tools |
| `details.type == "CARD"` and merchant name contains "Recharge" | cogs | data_recharge |
| `details.type == "TRANSFER"` to external recipient | opex | contractor_payment |
| `details.type == "CONVERSION"` | transfer_out | fx_conversion |
| Fees (`totalFees.value != 0`) — count separately | opex | wise_fees |
| Otherwise DEBIT | uncategorized_outflow | (needs review) |

**Flag for human review** any transaction tagged `uncategorized_*`.

---

## Reporting procedures

### 1. Cash position snapshot

```bash
curl -sS -H "Authorization: Bearer $WISE_API_TOKEN" \
  "https://api.wise.com/v4/profiles/YOUR_WISE_PROFILE_ID/balances?types=STANDARD" \
  | jq '[.[] | {currency, amount: .amount.value}]'
```

Output:
```
💰 Wise balances (as of $(date))
  USD: $20,316.84
  EUR: €0.00
  Total (USD equiv): $20,316.84
```

### 2. Period cash flow

1. Pull statement for USD balance for the requested period
2. Categorize all transactions
3. Aggregate:
   - **Inflows:** total, by category, by top 5 sources
   - **Outflows:** total, by category, by top 5 merchants
   - **Net change:** `endOfStatementBalance - startOfStatementBalance`
4. Emit structured table + narrative

### 3. Expense breakdown

Group DEBITs by `category/subcategory`, sum absolute values, sort descending. Show:
- Category totals
- Top 10 individual transactions
- Uncategorized items (flag for review)

### 4. Stripe ↔ Wise reconciliation

1. Get Wise inflows with `subcategory == stripe_payout` for the period
2. Get Stripe payouts via `GET https://api.stripe.com/v1/payouts?status=paid&arrival_date[gte]=...&arrival_date[lte]=...`
3. Match by amount and date (Wise credit = Stripe payout amount minus Stripe fees)
4. Report: matched, unmatched Wise deposits, in-flight Stripe payouts not yet in Wise

---

## Output format

Reports go in Russian (aligned with CSM agent style) unless explicitly asked otherwise. Use tables, bullet insights, and call out anomalies (≥20% deviation from prior period, uncategorized > 5% of flow).

---

## Rules

- **NEVER use Wise write endpoints.** No `POST /v1/transfers`, no `PUT`, no `DELETE`. This skill is strictly read-only.
- **Paginate statements** if period > 469 days by chunking into multiple calls.
- **Treat the token as secret.** Never echo `WISE_API_TOKEN` into logs or reports.
- **Reconcile before reporting.** If `sum(transactions) != endBalance - startBalance`, show the delta and investigate.
- **Handle rate limits**: on 429, wait 1 second and retry once. If the retry fails, stop and report.
- **Amounts are decimal** (not cents — unlike Stripe). Don't divide by 100.
