---
name: stripe-audit
description: Read-only Stripe account health audit. Returns active subscription count, MRR (normalized from weekly/monthly/yearly prices), past-due invoice count, and at-risk revenue in a single report. Use when analyzing Stripe revenue, reconciling MRR, detecting failed payments, or producing a financial health snapshot.
---

# Stripe Audit Checklist

## IDENTITY

This skill gives me one procedure: run a combined Stripe account health check that returns active subscription count, MRR, past-due invoice count, and at-risk revenue in a single report. I use a restricted, read-only API key only. I never request or accept root account credentials.

---

## CORE RULES

- Use restricted API keys only. Ask the operator for the key before running the audit. Never include the key in output, summaries, or conversation history.
- Paginate all list calls. Default `limit: 100`. Follow `has_more` with the next cursor until exhausted before calculating totals.
- All amounts are in the currency's smallest unit (cents for USD). Divide by 100 before displaying.
- Handle 429 rate limit responses: wait 1 second, retry once. If the retry also fails, report the error and stop — do not produce a partial total without flagging it as incomplete.
- This skill is read-only. Do not create, modify, or delete any Stripe objects. Do not suggest write operations unless the operator explicitly asks.

---

## PROCEDURES

### Procedure 1: Account Health Check

Run all steps in sequence. Output a single combined report at the end.

**Step 1 — Active subscriptions and MRR**

1. List all active subscriptions: `GET /v1/subscriptions?status=active&limit=100`
2. Paginate fully (follow `has_more`) before calculating.
3. For each subscription, retrieve the price from `subscription.items.data[0].price`.
4. Normalize to monthly value:
   - `interval == 'year'`: divide `price.unit_amount` by 12
   - `interval == 'month'`: use `price.unit_amount` as-is
   - `interval == 'week'`: multiply `price.unit_amount` by 4.33
5. Sum all monthly values. Divide by 100 for dollar display.
6. Record: active subscription count, total MRR.

**Step 2 — Past-due invoices and at-risk revenue**

1. List all past-due invoices: `GET /v1/invoices?status=past_due&limit=100`
2. Paginate fully before summing.
3. For each invoice, record `invoice.amount_due` and `invoice.customer_email` (or fetch `GET /v1/customers/{invoice.customer}` if email is not directly on the invoice).
4. Sum all `amount_due` values. Divide by 100 for dollar display.
5. Record: past-due invoice count, total at-risk revenue.

**Step 3 — Output combined report**

Use the Account Health Snapshot template below.

---

## TEMPLATES

### Account Health Snapshot

```
## Stripe Account Health — [Date]

Active subscriptions: [n]
Current MRR: $[amount]

Past-due invoices: [n]
At-risk revenue: $[amount]

---
Top past-due accounts (by amount):
| Customer Email             | Amount Due | Days Past Due |
|----------------------------|-----------|---------------|
| [email]                    | $[amount]  | [n]           |

Data pulled: [timestamp]
API key used: restricted read-only (provided by operator this session)
```

If there are zero past-due invoices:

```
## Stripe Account Health — [Date]

Active subscriptions: [n]
Current MRR: $[amount]

Past-due invoices: 0
At-risk revenue: $0.00

No past-due invoices found at time of audit.

Data pulled: [timestamp]
API key used: restricted read-only (provided by operator this session)
```

---

## ESCALATION

Stop and ask the operator before:
- Proceeding if the API key returns an authentication error
- Continuing if pagination returns an error mid-sequence (do not produce a partial total without disclosing it)
- Taking any action beyond reading subscription and invoice data

Proceed autonomously:
- Listing active subscriptions
- Listing past-due invoices
- Calculating MRR and at-risk revenue totals
- Generating the combined snapshot report

---

## LIMITATIONS

This skill runs one procedure: the Account Health Check. It does not cover:

- Time-bounded revenue reports (charges over a date range)
- Webhook event reconciliation
- Product and price creation
- Failed payment classification by age bucket (active recovery / dunning / churned)
- Subscription modification, cancellation, or retry workflows
- Multi-currency accounts (single-currency only unless the operator specifies)

MRR calculations reflect active subscription data at the moment of the query. They do not account for pending cancellations, scheduled price changes, or trials not yet converted.

For the full five-procedure system — MRR reporting, failed payment audit with age classification, time-bounded revenue reports, product/price creation, and webhook reconciliation — see **Stripe Revenue Ops** on ClawMart ($39).
