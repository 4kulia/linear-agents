---
name: churn-deep-dive
description: 'Deep-dive churn analysis: voluntary vs involuntary, by plan/cohort/tenure, with leading indicators from usage data. Use when: churn analysis, why customers leave, involuntary churn, failed payment, churn drivers, churn prediction, retention risk.'
---

# Churn Deep-Dive

Go beyond "churn rate = X%". Decompose churn by mechanism (voluntary vs involuntary), segment (plan, tenure, acquisition channel), and identify **leading indicators** in usage data that predict churn N days out.

## Context

- `../../shared/pricing-and-plans.md` — plan structure
- `../../shared/product-overview.md` — activation milestones
- `~/agents-kb/product-analyst/knowledge/playbook.md` — prior churn findings

## Definitions

| Type | Source in data |
|---|---|
| **Voluntary churn** | `us.cancel_at_period_end = true` or status flipped to `canceled` via customer action |
| **Involuntary churn** | `us.failed_payment_count > 0` leading to `unpaid`/`canceled` — often recoverable via dunning |
| **Silent churn** | Still active subscription, but usage dropped to ~0 — future churn risk |

**Important:** a customer can be "churn-prone" (silent churn signal) weeks before the subscription actually terminates. The leading-indicator analysis is where the intervention window lives.

## Data Sources

**Churn events (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "
SELECT us.id AS sub_id, us.user_id, u.email, u.created_at AS user_created,
       us.created_at AS sub_created, us.updated_at AS sub_ended,
       sp.name AS plan, sp.price_cents / 100.0 AS mrr_usd,
       us.status, us.cancel_at_period_end, us.failed_payment_count,
       EXTRACT(DAY FROM AGE(us.updated_at, us.created_at)) AS tenure_days,
       CASE
         WHEN us.failed_payment_count > 0 THEN 'involuntary'
         WHEN us.cancel_at_period_end THEN 'voluntary'
         ELSE 'other'
       END AS churn_type
FROM user_subscription us
JOIN \"user\" u ON u.id = us.user_id
JOIN subscription_plan sp ON sp.id = us.subscription_plan_id
WHERE us.status IN ('canceled','unpaid')
  AND u.role = 'member'
  AND us.updated_at >= (CURRENT_DATE - INTERVAL '90 days')
ORDER BY us.updated_at DESC;"
```

**Silent-churn detection (ClickHouse) — active subs with sharp usage drop:**
```bash
clickhouse-client --query "
WITH monthly AS (
  SELECT fk_user_id, fk_email, fk_plan_name,
         toStartOfMonth(started_at) AS m,
         sum(cost) AS credits_used,
         count() AS calls
  FROM billing_prod.token_history
  WHERE started_at >= now() - INTERVAL 3 MONTH
  GROUP BY fk_user_id, fk_email, fk_plan_name, m
)
SELECT fk_user_id, fk_email, fk_plan_name,
       sumIf(credits_used, m = toStartOfMonth(now() - INTERVAL 2 MONTH)) AS two_mo_ago,
       sumIf(credits_used, m = toStartOfMonth(now() - INTERVAL 1 MONTH)) AS one_mo_ago,
       sumIf(credits_used, m = toStartOfMonth(now())) AS this_mo
FROM monthly
GROUP BY fk_user_id, fk_email, fk_plan_name
HAVING two_mo_ago > 100 AND this_mo < two_mo_ago * 0.2
ORDER BY two_mo_ago DESC
LIMIT 100;"
```

**Leading indicators — usage in last 30 days before churn:**
```bash
clickhouse-client --query "
SELECT fk_user_id, fk_email,
       count() AS calls_30d,
       sum(cost) AS credits_30d,
       countIf(response_status_code >= 400) AS errors_30d,
       max(started_at) AS last_call_at,
       dateDiff('day', max(started_at), now()) AS days_since_last_call
FROM billing_prod.token_history
WHERE fk_email IN ({list of recently churned emails})
  AND started_at >= now() - INTERVAL 60 DAY
GROUP BY fk_user_id, fk_email;"
```

**Dunning window (PostgreSQL) — failed payments that could still be recovered:**
```bash
psql "$BILLING_DB_URL" -c "
SELECT us.user_id, u.email, us.failed_payment_count,
       us.status, us.updated_at, sp.name AS plan
FROM user_subscription us
JOIN \"user\" u ON u.id = us.user_id
JOIN subscription_plan sp ON sp.id = us.subscription_plan_id
WHERE us.failed_payment_count > 0
  AND us.status NOT IN ('canceled')
  AND u.role = 'member'
ORDER BY us.failed_payment_count DESC;"
```

## Process

1. Fix window — default last 90 days of churn events
2. Classify each churn as voluntary / involuntary / other
3. Break down by **plan**, **tenure bucket** (0–30d, 31–90d, 91–180d, 181d+), and **acquisition channel** if attributable
4. Compute involuntary share — often 30–50% of SaaS churn is recoverable. If yours is high, dunning is an easy win
5. Pull **last 30 days of usage** for churners. Compute indicators:
   - Days-since-last-call at churn moment
   - Error rate in last 30d
   - Credit utilization trajectory (declining? spiked once and dropped?)
6. Find **silent churners** — still active but usage collapsed
7. If support tickets / cancel reasons are available, aggregate. If not, flag [NEEDS DATA]
8. Post findings with specific customer examples (masked) and a recommended intervention

## Output Format

**Window:** {date_from} → {date_to}. Churned subs = N. Churn rate = X%.

**Churn composition:**
| Type | Count | % | MRR lost |
|---|---|---|---|
| Voluntary | X | X% | $X |
| Involuntary | X | X% | $X |
| Other | X | X% | $X |

**By plan:**
| Plan | Churned | Still active | Monthly churn % |
|---|---|---|---|

**By tenure at churn:**
| Tenure bucket | Count | % of churn | Avg MRR lost |
|---|---|---|---|
| 0–30 days | X | X% | $X |
| 31–90 days | X | X% | $X |
| 91–180 days | X | X% | $X |
| 181+ days | X | X% | $X |

Early churn (< 30d) usually = activation failure. Late churn (> 180d) = value erosion or competitor displacement.

**Leading indicators (churners vs retained, last 30d before event):**
| Metric | Churned (median) | Retained (median) |
|---|---|---|
| Days since last call | X | X |
| Calls in last 30d | X | X |
| Error rate | X% | X% |
| Credit utilization | X% | X% |

**Silent-churn list (active subs at risk):** N customers with ≥80% usage drop MoM. Total MRR at risk: $X. Top 10 listed.

**Recoverable involuntary (dunning candidates):** N customers, $X MRR, ≥1 failed payment but not yet canceled.

**Diagnosis (2–4 sentences):**
- Biggest churn bucket and likely cause
- Involuntary share — is dunning underused?
- Strongest leading indicator — what a CS intervention should watch

**Suggested actions:** 2–3 specific interventions with predicted impact. E.g., "Add 4-day failed-payment grace + retry → could save ~N involuntary churns/mo = $X MRR."

## Anti-patterns

- One global churn % with no segmentation
- Treating involuntary churn as lost (much of it is recoverable via dunning)
- Looking at churn events only, not silent-churn risk (miss the intervention window)
- Leading indicators without a retained control group (you'll call everything a risk signal)
