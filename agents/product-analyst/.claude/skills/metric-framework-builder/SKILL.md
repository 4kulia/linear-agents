---
name: metric-framework-builder
description: 'Design metrics framework with North Star, input metrics, guardrails. Use when: metrics framework, KPI, success metrics, measurement plan, north star metric.'
---

# Metric Framework Builder

Design a metrics framework using AARRR, HEART, or North Star approach — grounded in real [Company] data.

## Context

Read shared knowledge base:
- `../../shared/product-overview.md` — value prop, features
- `../../shared/pricing-and-plans.md` — plans, monetization
- `../../shared/sources-catalog.md` — product capabilities

## Data Sources

Query real baselines — mark unknown data as `[NEEDS DATA]`:

**Current metrics (ClickHouse):**
```bash
clickhouse-client --query "SELECT count(DISTINCT fk_email) as active_users, count() as total_requests, countIf(is_ai_based=1) as mcp_requests FROM billing_prod.token_history WHERE started_at >= now() - INTERVAL 30 DAY"
```

**Retention (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT us.status, count(*) FROM user_subscription us JOIN \"user\" u ON us.user_id = u.id WHERE u.role='member' GROUP BY 1"
```

**GA4:** Use `mcp__ga4__run_report` for traffic/acquisition metrics.

## Process

1. Read task description for what product/feature to design metrics for
2. Read shared context files for product understanding
3. Query current baselines from DB/GA4
4. Choose framework (AARRR for full funnel, HEART for UX, Custom)
5. Define North Star metric capturing core value
6. Map 3-5 input metrics (leading indicators)
7. Set guardrail metrics (quality, margin)
8. Define review cadence
9. Post framework as Linear comment

## Output Format

- North Star: name, definition, calculation, current value, target
- Input metrics table: metric, how it drives North Star, current, target
- Health/guardrail metrics: what it protects, floor value, current
- AARRR breakdown if applicable
- Review cadence: metric type, frequency, owner
