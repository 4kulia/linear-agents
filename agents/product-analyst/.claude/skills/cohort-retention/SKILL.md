---
name: cohort-retention
description: 'Build cohort retention tables — both logo retention and dollar retention (GRR/NRR per cohort) — to see how customer quality changes over time. Use when: cohort analysis, retention curve, dollar retention, customer lifetime, cohort table, GRR by cohort, NRR by cohort.'
---

# Cohort Retention

Group customers by their signup month and track who's still paying (logo) and how much they're paying (dollar) at 1, 3, 6, 12, 18 months out. Reveals whether newer cohorts are stickier, what plans retain best, and the real shape of LTV.

## Context

- `../../shared/pricing-and-plans.md` — plans and prices
- `~/agents-kb/product-analyst/knowledge/playbook.md` — prior cohort analyses

## Definitions

| Retention type | What it measures |
|---|---|
| **Logo retention (Mn)** | % of signup cohort still paying at month N |
| **Dollar retention (Mn)** | sum(MRR at month N from cohort) / sum(starting MRR from cohort). Counts expansion, so values can exceed 100% |
| **GRR per cohort** | dollar retention ignoring expansion (floors at contraction+churn) |
| **NRR per cohort** | dollar retention including expansion |

Read **vertically** for a retention curve (a specific cohort's survival over time). Read **diagonally** for same-tenure comparison across cohorts (are newer Month-3 retention rates better than older ones?).

## Data Sources

**Logo cohort table (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "
WITH cohorts AS (
  SELECT us.id AS sub_id, us.user_id,
         date_trunc('month', us.created_at) AS cohort_month,
         us.created_at AS sub_started,
         CASE WHEN us.status IN ('canceled','unpaid') THEN us.updated_at ELSE NULL END AS sub_ended
  FROM user_subscription us
  JOIN \"user\" u ON u.id = us.user_id
  WHERE u.role = 'member'
    AND us.created_at >= (CURRENT_DATE - INTERVAL '18 months')
),
tenure AS (
  SELECT cohort_month, user_id,
         EXTRACT(MONTH FROM AGE(COALESCE(sub_ended, CURRENT_DATE), sub_started))::int AS month_n
  FROM cohorts
)
SELECT cohort_month,
       COUNT(*) FILTER (WHERE month_n >= 0) AS m0,
       COUNT(*) FILTER (WHERE month_n >= 1) AS m1,
       COUNT(*) FILTER (WHERE month_n >= 3) AS m3,
       COUNT(*) FILTER (WHERE month_n >= 6) AS m6,
       COUNT(*) FILTER (WHERE month_n >= 12) AS m12
FROM tenure
GROUP BY cohort_month
ORDER BY cohort_month;"
```

Convert counts to percentages relative to m0 in the output.

**Dollar cohort table — use `subscription_invoice.amount_paid` summed per cohort per tenure month:**
```bash
psql "$BILLING_DB_URL" -c "
WITH cohort_sub AS (
  SELECT us.id AS sub_id,
         date_trunc('month', us.created_at) AS cohort_month,
         us.created_at AS sub_started
  FROM user_subscription us
  JOIN \"user\" u ON u.id = us.user_id
  WHERE u.role = 'member'
    AND us.created_at >= (CURRENT_DATE - INTERVAL '18 months')
),
paid AS (
  SELECT cs.cohort_month,
         EXTRACT(MONTH FROM AGE(si.paid_at, cs.sub_started))::int AS month_n,
         SUM(si.amount_paid) / 100.0 AS revenue_usd
  FROM cohort_sub cs
  JOIN subscription_invoice si ON si.subscription_id = cs.sub_id
  GROUP BY 1, 2
)
SELECT cohort_month, month_n, revenue_usd
FROM paid
WHERE month_n BETWEEN 0 AND 12
ORDER BY cohort_month, month_n;"
```

Pivot in analysis — column per `month_n`, row per `cohort_month`.

**Ideally also pull ClickHouse `token_history` usage by cohort** to see if retention correlates with usage depth:
```bash
clickhouse-client --query "
SELECT toStartOfMonth(started_at) AS usage_month,
       fk_email,
       count() AS requests,
       sum(cost) AS credits_used
FROM billing_prod.token_history
WHERE started_at >= now() - INTERVAL 12 MONTH
GROUP BY usage_month, fk_email;"
```

## Process

1. Pick scope: last 12 or 18 months of cohorts. Skip cohorts too young to have the target tenure (e.g., exclude this month for M1 analysis)
2. Build **logo cohort table** (%)
3. Build **dollar cohort table** (%) — both GRR and NRR flavors
4. Highlight the diagonal: is M3 retention improving cohort-over-cohort?
5. Segment: redo the cohort table sliced by first-plan. Starter vs Growth vs Enterprise cohorts often retain very differently
6. If usage data available: correlate M1 retention with M0 credit usage. Users who consume < X% of credits in month 1 often churn — find the activation threshold
7. Post tables + insights

## Output Format

**Scope:** cohorts from {YYYY-MM} to {YYYY-MM}

**Logo retention (%):**

| Cohort | N | M0 | M1 | M3 | M6 | M12 |
|---|---|---|---|---|---|---|
| 2025-05 | 120 | 100 | 82 | 61 | 48 | 35 |
| 2025-06 | 145 | 100 | 85 | 64 | 50 | — |
| ... |

**Dollar retention — NRR (%):**

| Cohort | $M0 | M1 | M3 | M6 | M12 |
|---|---|---|---|---|---|
| 2025-05 | $5,880 | 95% | 85% | 82% | 110% |
| ... |

**Dollar retention — GRR (%):** [same table, strip expansion]

**By first plan:**
| First plan | M1 logo | M3 logo | M6 logo | M6 NRR |
|---|---|---|---|---|
| Starter | X% | X% | X% | X% |
| Growth | X% | X% | X% | X% |
| ... |

**Diagonal readout:** "M3 retention went from 55% (2025-Q1 cohorts) to 68% (2025-Q4 cohorts) — +13pp, correlated with [event]."

**Activation correlation (if computed):**
"Customers who consumed > X% of credits in month 1 retained Y% at M3 vs Z% for users below the threshold. Suggested activation metric: [threshold]."

**Diagnosis:** 2–4 sentences. Call out the worst-retaining plan; call out the biggest MoM improvement or regression.

## Anti-patterns

- Reporting only logo retention (misses expansion story — SMB-focused products can look worse than they are)
- Including immature cohorts (e.g., showing M6 for a 2-month-old cohort as "0%")
- Ignoring plan mix — aggregated cohorts hide that Enterprise retains 95% and Starter retains 40%
- Treating one bad cohort month as a trend (need ≥ 3 consecutive cohorts)
