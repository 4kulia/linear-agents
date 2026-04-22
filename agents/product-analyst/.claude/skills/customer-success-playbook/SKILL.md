---
name: customer-success-playbook
description: 'Create CS playbooks for onboarding, adoption, renewal, expansion. Use when: customer success, cs playbook, onboarding playbook, churn prevention, renewal strategy.'
---

# Customer Success Playbook

Create CS playbooks grounded in real customer data from billing DB.

## Context

Read shared knowledge base:
- `../../shared/product-overview.md` — features, activation milestones
- `../../shared/pricing-and-plans.md` — plans, trial structure
- `../../shared/integrations.md` — integration methods

## Data Sources

**Activation gaps (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT count(*) FILTER (WHERE t.last_used_at IS NOT NULL) as activated, count(*) as total, round(100.0 * count(*) FILTER (WHERE t.last_used_at IS NOT NULL) / count(*), 1) as activation_pct FROM \"user\" u LEFT JOIN token t ON u.id = t.user_id WHERE u.role='member' AND u.created_at >= now() - INTERVAL '90 days'"
```

**Churn signals (PostgreSQL):**
```bash
psql "$BILLING_DB_URL" -c "SELECT us.status, count(*) FROM user_subscription us JOIN \"user\" u ON us.user_id = u.id WHERE u.role='member' GROUP BY 1"
```

**Usage patterns (ClickHouse):**
```bash
clickhouse-client --query "SELECT fk_plan_name, countIf(is_ai_based=1) as mcp, countIf(is_ai_based=0) as api, count() as total FROM billing_prod.token_history WHERE started_at >= now() - INTERVAL 30 DAY GROUP BY 1"
```

## Process

1. Read task description for CS focus area
2. Query real activation, churn, usage data
3. Define customer journey stages (Day 0-7, 8-30, 31-90, 91+)
4. Create plays for each stage with goals, activities, triggers
5. Build health scoring framework (green/yellow/red)
6. Define escalation matrix
7. Post playbook as Linear comment or document

## Output Format

For each journey stage:
- Goal, timeline
- Key activities and touchpoints
- Success criteria
- Risk signals (data-driven from DB)
- Email/outreach templates

Plus:
- Health scoring: weighted factors with thresholds
- Escalation matrix: signal → action → owner
- Metrics to track per stage
