---
name: funnel-analyzer
description: 'Analyze conversion funnels using billing DB and GA4 data. Use when: funnel analysis, conversion, drop-off, funnel optimization, onboarding funnel, activation.'
---

# Funnel Analyzer

Analyze conversion funnels to identify drop-off points and optimization opportunities using real data from billing DB, ClickHouse, and GA4.

## Context

Read shared knowledge base before starting:
- `../../shared/product-overview.md` — product features, value prop
- `../../shared/pricing-and-plans.md` — plans, credits, pricing
- `../../shared/sources-catalog.md` — API sources

## Data Sources

Pull real funnel data — do NOT fabricate numbers:

**Registration → Activation funnel (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT DATE_TRUNC('week', created_at) as week, count(*) as registrations FROM \"user\" WHERE role='member' GROUP BY 1 ORDER BY 1 DESC LIMIT 12"
```

**Activation → Subscription (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT count(DISTINCT u.id) as users_with_sub FROM \"user\" u JOIN user_subscription us ON u.id = us.user_id WHERE u.role='member' AND us.status IN ('active','trialing')"
```

**Usage funnel (ClickHouse):**
```bash
clickhouse-client --query "SELECT fk_plan_name, count(DISTINCT fk_email) as users, count() as requests FROM billing_prod.token_history WHERE started_at >= now() - INTERVAL 30 DAY GROUP BY fk_plan_name ORDER BY users DESC"
```

**GA4 for traffic funnel:** Use `mcp__ga4__run_report` with property ID `YOUR_GA4_PROPERTY_ID`.

## Process

1. Read the task description for which funnel to analyze
2. Query real data from appropriate sources
3. Calculate drop-offs and conversion rates
4. Segment by plan, source, device where possible
5. Generate hypotheses for each drop-off
6. Prioritize by absolute impact
7. Post findings as Linear comment

## Output Format

Post as comment with:
- Funnel overview table (stage, users, conversion rate, drop-off, lost)
- Drop-off analysis with hypotheses per stage
- Segment comparison table
- Impact projection (if we improve X by Y%, Z more users convert)
- Prioritized recommendations

Always include actual SQL queries for reproducibility.
