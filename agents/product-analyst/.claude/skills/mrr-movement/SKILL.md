---
name: mrr-movement
description: 'Decompose MRR/ARR into new, expansion, contraction, reactivation, and churn — plus Quick Ratio, Rule of 40, Magic Number. Use when: MRR, ARR, revenue bridge, MRR movement, NRR, GRR, Quick Ratio, Rule of 40, growth efficiency.'
---

# MRR Movement (Revenue Bridge)

The canonical SaaS revenue decomposition. Every MRR change in a period is one of five types — this skill produces the bridge and the efficiency ratios on top of it.

## Context

- `../../shared/pricing-and-plans.md` — plans and prices
- `~/agents-kb/product-analyst/knowledge/playbook.md` — prior bridge analyses

## Definitions

| Component | What counts |
|---|---|
| **New MRR** | First-time paying customers in the period |
| **Expansion MRR** | Plan upgrades + overage revenue from existing customers |
| **Reactivation MRR** | Previously churned customers who reactivate |
| **Contraction MRR** | Plan downgrades (still paying, less revenue) |
| **Churn MRR** | Customers who canceled or failed payment & exited |
| **Net New MRR** | New + Expansion + Reactivation − Contraction − Churn |

| Efficiency metric | Formula | Benchmark |
|---|---|---|
| **GRR** (Gross Retention) | (Starting MRR − Churn − Contraction) / Starting MRR | ≥ 90% healthy, ≥ 95% world-class |
| **NRR** (Net Retention) | (Starting MRR − Churn − Contraction + Expansion) / Starting MRR | ≥ 100% = growing without new logos; ≥ 120% = best-in-class |
| **Quick Ratio** | (New + Expansion) / (Churn + Contraction) | > 4 = efficient growth; < 1 = shrinking |
| **Rule of 40** | Growth rate (%) + FCF margin (%) | ≥ 40 = healthy SaaS |
| **Magic Number** | Net New ARR / prior-period S&M spend | ≥ 1.0 = paying back in < 1 year |

[Company] has no direct FCF data in billing DB — Rule of 40 needs human input or [NEEDS DATA] tag.

## Data Sources

**MRR at month-end (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "
SELECT date_trunc('month', CURRENT_DATE) AS snapshot,
       SUM(sp.price_cents) / 100.0 AS mrr_usd,
       COUNT(*) AS active_subs
FROM user_subscription us
JOIN subscription_plan sp ON sp.id = us.subscription_plan_id
JOIN \"user\" u ON u.id = us.user_id
WHERE us.status = 'active' AND u.role = 'member';"
```

**Movement over a period (PostgreSQL):** use `subscription_invoice` for paid amounts and `user_subscription` status transitions. Period = last completed month.

```bash
psql "$BILLING_DB_URL" -c "
-- New MRR: first successful invoice in the period
WITH first_invoice AS (
  SELECT si.subscription_id, MIN(si.paid_at) AS first_paid
  FROM subscription_invoice si
  GROUP BY si.subscription_id
)
SELECT SUM(si.amount_paid) / 100.0 AS new_mrr
FROM subscription_invoice si
JOIN first_invoice fi ON fi.subscription_id = si.subscription_id AND fi.first_paid = si.paid_at
JOIN user_subscription us ON us.id = si.subscription_id
JOIN \"user\" u ON u.id = us.user_id
WHERE u.role = 'member'
  AND si.paid_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month')
  AND si.paid_at <  date_trunc('month', CURRENT_DATE);"
```

**Expansion / Contraction:** compare a customer's `subscription_plan_id` between periods. If upgraded plan price > previous → expansion; if downgraded → contraction. Use `updated_at` or `stripe_webhook_log` to find transitions.

**Churn:** `status IN ('canceled','unpaid')` with `updated_at` inside the period.

**S&M spend (for Magic Number):** Google Ads client account `YOUR_ADS_CLIENT_ACCOUNT_ID`, cost in micros. Content/other S&M may be [NEEDS DATA].

## Process

1. Fix the period. Default = last completed calendar month. For volatile businesses, also compute trailing 3-month moving values
2. Get **Starting MRR** = MRR at first of period
3. Compute each component (New, Expansion, Reactivation, Contraction, Churn)
4. Verify the bridge: `Ending MRR = Starting MRR + Net New`. If mismatch > 2%, find the leak before publishing
5. Compute GRR, NRR, Quick Ratio
6. Compute Magic Number if S&M data is available
7. Compute growth rate (MRR YoY or MoM annualized) — flag which one
8. Post the bridge + ratios

## Output Format

**Period:** {YYYY-MM}

**MRR Bridge (USD):**
```
Starting MRR               $XX,XXX
  + New MRR                 +$X,XXX   (N customers)
  + Expansion MRR           +$X,XXX   (N upgrades/overage)
  + Reactivation MRR        +$XXX     (N reactivations)
  − Contraction MRR         −$XXX     (N downgrades)
  − Churn MRR               −$X,XXX   (N churned)
Ending MRR                 $XX,XXX
Net New MRR                 +$X,XXX
```

**ARR:** $X.XM (Ending MRR × 12)

**Efficiency:**
| Metric | Value | Benchmark | Status |
|---|---|---|---|
| GRR | XX% | ≥ 90% | ✓/✗ |
| NRR | XX% | ≥ 110% | ✓/✗ |
| Quick Ratio | X.X | > 4 | ✓/✗ |
| Magic Number | X.X | ≥ 1.0 | ✓/✗ / [NEEDS DATA] |
| MoM growth | X% | — | — |

**By plan — new MRR contribution:**
| Plan | New MRR | % of new | N new subs |

**Biggest losers (churn MRR, top 5 customers by dollars):**
| user_id (masked) | Plan | MRR lost | Days since signup |

**Diagnosis:** 2–4 sentences. If NRR < 100%, name the component (is it churn or contraction?). If Quick Ratio < 2, flag unsustainable growth.

**Next-step suggestions:** if anomaly found, propose a sub-issue (e.g., "churn on Starter spiked → delegate to `churn-deep-dive`").

## Anti-patterns

- Treating overage as "new MRR" (it's expansion from existing customers)
- Including trial starts as new MRR (only first paid invoice counts)
- Reporting NRR without GRR — one without the other is misleading
- Magic Number without stating what's included in S&M
