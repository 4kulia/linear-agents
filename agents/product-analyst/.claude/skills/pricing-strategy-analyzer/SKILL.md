---
name: pricing-strategy-analyzer
description: 'Analyze pricing strategy with competitive positioning, packaging, revenue modeling. Use when: pricing analysis, pricing strategy, pricing review, plan structure, pricing change.'
---

# Pricing Strategy Analyzer

Analyze pricing with real billing data, competitive intel, and revenue modeling.

## Context

Read shared knowledge base:
- `../../shared/pricing-and-plans.md` — current plans and credits
- `../../shared/product-overview.md` — value prop
- `../../shared/sources-catalog.md` — what customers get

## Data Sources

**Revenue by plan (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT sp.name, sp.price_cents/100 as price_usd, sp.monthly_credits, count(DISTINCT us.user_id) as subscribers, count(DISTINCT CASE WHEN us.status='active' THEN us.user_id END) as active FROM subscription_plan sp LEFT JOIN user_subscription us ON sp.id = us.subscription_plan_id JOIN \"user\" u ON us.user_id = u.id WHERE u.role='member' GROUP BY 1,2,3 ORDER BY price_usd"
```

**Usage vs plan (ClickHouse):**
```bash
clickhouse-client --query "SELECT fk_plan_name, count(DISTINCT fk_email) as users, sum(cost) as total_credits_used, avg(cost) as avg_credit_per_request FROM billing_prod.token_history WHERE started_at >= now() - INTERVAL 30 DAY GROUP BY 1 ORDER BY users DESC"
```

**Churn by plan (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT sp.name, count(CASE WHEN us.status='canceled' THEN 1 END) as canceled, count(CASE WHEN us.status='past_due' THEN 1 END) as past_due, count(*) as total FROM user_subscription us JOIN subscription_plan sp ON us.subscription_plan_id = sp.id JOIN \"user\" u ON us.user_id = u.id WHERE u.role='member' GROUP BY 1"
```

## Process

1. Read task description for pricing question
2. Document current pricing from shared/pricing-and-plans.md
3. Query real revenue, subscriber, usage data
4. Analyze competitive pricing (use Exa search)
5. Evaluate pricing model fit (credit-based vs seat vs usage)
6. Assess packaging (tier gaps, feature gating, upgrade triggers)
7. Model revenue scenarios
8. Post analysis as Linear comment

## Output Format

- Current pricing structure with subscriber counts
- Revenue per plan, ARPU
- Usage patterns: are customers under/over-using credits?
- Competitive comparison (from web research)
- Packaging assessment: issues and recommendations
- Revenue impact scenarios (conservative, moderate, aggressive)
- Migration plan if changes recommended

Every number must cite source (DB query) or be flagged as estimate.
