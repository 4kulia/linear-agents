---
name: ltv-cac-payback
description: 'Compute LTV, CAC, payback period, LTV/CAC ratio by plan and cohort using billing DB, Google Ads, and GA4. Use when: unit economics, LTV, CAC, payback, customer economics, acquisition efficiency, plan-level economics.'
---

# LTV / CAC / Payback

Compute acquisition economics from real data — no assumed churn rates, no fabricated CAC.

## Context

- `../../shared/pricing-and-plans.md` — plan prices + credits
- `../../shared/product-overview.md` — value prop
- `~/agents-kb/product-analyst/knowledge/playbook.md` — prior LTV/CAC analyses and their caveats

## Definitions

| Metric | Formula | Notes |
|---|---|---|
| **ARPU** (monthly) | revenue / paying customers | Weight by plan mix for segment ARPU |
| **Gross margin %** | (revenue − COGS) / revenue | [Company] COGS ≈ API/infra cost per credit served. If unknown, compute two scenarios: 70% and 85% GM and flag the assumption |
| **Monthly churn** | churned customers / customers at period start | Use **logo churn** for LTV when ARPU is stable; use **dollar churn** when expansion is meaningful |
| **LTV** | ARPU × GM% / monthly churn | Ceiling: if churn < 1%, cap horizon at 36 months to avoid infinite LTV |
| **CAC** | total acquisition spend / new paying customers in period | Acquisition spend = Google Ads + any attributable content/tooling cost |
| **LTV/CAC** | LTV / CAC | Healthy SaaS ≥ 3.0; < 1.0 = losing money per customer |
| **Payback** (months) | CAC / (ARPU × GM%) | Best-in-class SaaS < 12 mo; > 24 mo is a red flag |

## Data Sources

**ARPU by plan (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "
SELECT sp.name AS plan, sp.price_cents / 100.0 AS price_usd, COUNT(*) AS subs
FROM user_subscription us
JOIN subscription_plan sp ON sp.id = us.subscription_plan_id
JOIN \"user\" u ON u.id = us.user_id
WHERE us.status = 'active' AND u.role = 'member'
GROUP BY sp.name, sp.price_cents
ORDER BY subs DESC;"
```

**Monthly logo churn (last 3 completed months, PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "
WITH monthly AS (
  SELECT date_trunc('month', us.created_at) AS cohort_month, COUNT(*) AS new_subs
  FROM user_subscription us JOIN \"user\" u ON u.id = us.user_id
  WHERE u.role = 'member' GROUP BY 1
),
churned AS (
  SELECT date_trunc('month', updated_at) AS churn_month, COUNT(*) AS lost
  FROM user_subscription us JOIN \"user\" u ON u.id = us.user_id
  WHERE us.status IN ('canceled','unpaid') AND u.role = 'member'
  GROUP BY 1
)
SELECT cohort_month, new_subs, lost, ROUND(100.0 * lost / NULLIF(new_subs,0), 2) AS churn_pct
FROM monthly LEFT JOIN churned ON churn_month = cohort_month
WHERE cohort_month >= (CURRENT_DATE - INTERVAL '6 months')
ORDER BY cohort_month;"
```

**CAC from Google Ads (client account YOUR_ADS_CLIENT_ACCOUNT_ID):**
```
mcp__google-ads__get_campaign_performance(customer_id="YOUR_ADS_CLIENT_ACCOUNT_ID", date_range="LAST_30_DAYS")
```
Cost is in **micros** (1_000_000 = 1 EUR). Convert to USD using a current EUR/USD rate and flag the conversion.

**New paying customers in same window:**
```bash
psql "$BILLING_DB_URL" -c "
SELECT COUNT(DISTINCT us.user_id)
FROM user_subscription us JOIN \"user\" u ON u.id = us.user_id
WHERE us.status = 'active' AND u.role = 'member'
  AND us.created_at >= (CURRENT_DATE - INTERVAL '30 days');"
```

## Process

1. Pick the **time window** — default last 30 days; prefer 90 days if volume is low
2. Compute ARPU **weighted by plan mix** — not a simple average of plan prices
3. Pull monthly churn; if series is noisy, average the last 3 completed months
4. Compute LTV for both GM assumptions (70%, 85%) unless a measured GM is available
5. Pull paid-acquisition spend for the same window; compute new paying customers in that window
6. Compute LTV/CAC and payback. Segment by **plan tier** (Starter, Growth, Scale, Pro, Enterprise) — aggregated LTV hides that Starter may be unprofitable while Enterprise is fine
7. Sanity-check: if LTV < CAC, don't just report the number — name the lever that would fix it (ARPU up, churn down, CAC down)
8. Post findings with the SQL used

## Output Format

**Scope:** {date_from} → {date_to}, n = {paying_customers}, plan_mix = {...}

**Headline:**
| Metric | Value | Assumption |
|---|---|---|
| ARPU (blended) | $X.XX | weighted by plan mix |
| Monthly churn (logo) | X.X% | avg of last 3 mo |
| Gross margin | 70% / 85% | two scenarios — flag which is "best guess" |
| LTV | $X / $Y | two-scenario |
| CAC | $X.XX | Google Ads only; content/organic = [NEEDS DATA] |
| LTV/CAC | X.X | healthy ≥ 3.0 |
| Payback | X mo | healthy < 12 mo |

**By plan:**
| Plan | ARPU | Subs | LTV (85% GM) | % of revenue |
|---|---|---|---|---|
| Starter | $49 | N | $X | X% |
| ... | | | | |

**Diagnosis:** 1–3 sentences on what's healthy, what's not, and the biggest lever.

**Caveats:**
- GM is assumed, not measured — link to `credit-unit-economics` skill for real COGS
- CAC excludes organic/content channels
- Deprecated plans (Basic $20, old Pro $50, old Enterprise $250) still have subscribers — include them but flag separately

## Anti-patterns

- Single blended LTV with no plan breakdown
- Using annual churn when monthly is available (loses signal)
- Ignoring deprecated plans (they skew ARPU low if you exclude, skew LTV high if you include uncritically)
- Claiming a payback number without stating the GM assumption
