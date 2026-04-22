---
name: credit-unit-economics
description: 'Compute per-credit and per-endpoint gross margin using ClickHouse token_history — reveals which plans, endpoints, and customers are profitable vs subsidized. Use when: credit economics, margin per credit, COGS per request, endpoint profitability, plan margin, cost to serve, API cost allocation.'
---

# Credit Unit Economics

[Company] is a **credit-based** product: each endpoint call consumes credits, each plan bundles a credit allowance. The headline question: **does a credit of usage actually cost us less than the customer paid for it?** This skill answers that by endpoint, by plan, and by customer segment using real usage logs.

This is the [Company]-specific unit economics skill. Generic SaaS frameworks (LTV/CAC, MRR) don't ask it, but it dominates actual margin.

## Context

- `../../shared/pricing-and-plans.md` — price per plan, credits per plan
- `../../shared/sources-catalog.md` — endpoints
- `~/agents-kb/product-analyst/knowledge/playbook.md` — prior COGS / credit analyses
- Endpoint → upstream cost mapping: ask human if not yet documented — some endpoints call paid third-party APIs (LinkedIn scrape cost, Exa, OpenAI, etc.). Without this mapping, COGS is incomplete. **Flag [NEEDS COGS MAPPING] explicitly in output.**

## Definitions

| Metric | Formula |
|---|---|
| **$/credit (revenue)** | plan price / monthly credit allowance. Varies ~3x across plans — this is the first thing to plot |
| **Credits used / credits purchased** | actual utilization by plan. Low utilization = hidden margin; high utilization + overage = risk |
| **Cost per credit** | upstream API cost + infra cost amortized over credits served in period |
| **Gross margin per credit** | ($/credit revenue) − (cost per credit) |
| **Endpoint margin** | per-endpoint revenue (credits × $/credit) − per-endpoint upstream cost × calls |
| **Plan margin** | plan revenue − sum(cost per call × calls) for subscribers on that plan |

## Data Sources

**$/credit by plan (derive from pricing-and-plans.md, sanity-check against DB):**
```bash
psql "$BILLING_DB_URL" -c "
SELECT sp.name, sp.price_cents / 100.0 AS price_usd, sp.monthly_credits,
       ROUND((sp.price_cents / 100.0) / NULLIF(sp.monthly_credits, 0), 5) AS usd_per_credit
FROM subscription_plan sp
ORDER BY sp.price_cents;"
```

**Credits consumed by plan (ClickHouse — fast):**
```bash
clickhouse-client --query "
SELECT fk_plan_name,
       count() AS calls,
       sum(cost) AS credits_used,
       count(DISTINCT fk_user_id) AS active_users,
       avg(cost) AS avg_credits_per_call,
       sum(duration) / 1000 AS total_duration_sec
FROM billing_prod.token_history
WHERE started_at >= now() - INTERVAL 30 DAY
GROUP BY fk_plan_name
ORDER BY credits_used DESC;"
```

**Per-endpoint usage (ClickHouse):**
```bash
clickhouse-client --query "
SELECT endpoint,
       count() AS calls,
       sum(cost) AS credits_used,
       avg(cost) AS avg_cost_per_call,
       avg(duration) AS avg_duration_ms,
       sum(response_execution_time) AS total_exec_time_ms,
       countIf(response_status_code >= 400) AS errors
FROM billing_prod.token_history
WHERE started_at >= now() - INTERVAL 30 DAY
GROUP BY endpoint
ORDER BY credits_used DESC
LIMIT 30;"
```

**MCP vs direct API share (matters for cost model — MCP often wraps multiple upstream calls):**
```bash
clickhouse-client --query "
SELECT is_ai_based, count() AS calls, sum(cost) AS credits
FROM billing_prod.token_history
WHERE started_at >= now() - INTERVAL 30 DAY
GROUP BY is_ai_based;"
```

**Power users — who burns the most credits relative to plan allowance:**
```bash
clickhouse-client --query "
SELECT fk_email, fk_plan_name, sum(cost) AS credits_used, count() AS calls
FROM billing_prod.token_history
WHERE started_at >= now() - INTERVAL 30 DAY
GROUP BY fk_email, fk_plan_name
ORDER BY credits_used DESC
LIMIT 50;"
```

## Process

1. Compute **$/credit** for every plan. Show the table sorted — this alone often reveals pricing asymmetry
2. Compute **credits consumed by plan** and **utilization** = credits_used / (subs × monthly_credits)
3. Get endpoint breakdown. Label endpoints by whether they call paid upstream APIs (human may need to confirm)
4. If upstream cost mapping is available: compute **cost per credit per endpoint** and **gross margin per endpoint**. If not: report revenue attribution only and explicitly tag COGS as [NEEDS DATA]
5. Identify **loss-making segments**:
   - Plans with < 60% utilization = margin cushion (but also pricing-too-high risk for conversion)
   - Plans with > 95% utilization = overage likely → check overage revenue
   - Individual customers whose credit consumption × cost-per-credit > their MRR → subsidized
6. Compute **blended GM%** for feeding into `ltv-cac-payback` skill — this is the only place it's measured from data rather than assumed
7. Post findings

## Output Format

**Scope:** last 30 days, n = {calls}, users = {active_users}

**Revenue per credit by plan:**
| Plan | Price | Credits | $/credit | vs cheapest plan |
|---|---|---|---|---|
| MCP Unlimited | $30 | 259,200 | $0.00012 | 1.0x |
| Starter | $49 | 15,000 | $0.00327 | 27x |
| Enterprise | $1,199 | 1,200,000 | $0.00100 | 8.3x |

**Utilization by plan:**
| Plan | Subs | Allowance | Used | Utilization | Overage calls |
|---|---|---|---|---|---|
| Starter | N | N × 15K | X credits | XX% | X |
| ... | | | | | |

**Top endpoints by credits consumed:**
| Endpoint | Calls | Credits | Avg cost/call | Upstream cost? | Est. GM% |
|---|---|---|---|---|---|
| linkedin/user | 450K | 2.1M | 4.7 | Yes — $/call | XX% |
| ... | | | | | |

**Loss-making / subsidized customers (top 10):**
| user (masked) | Plan | MRR | Credits used | Est. COGS | Est. margin |
|---|---|---|---|---|---|

**Blended gross margin:** XX% (feeds into LTV)

**Diagnosis (2–4 sentences):**
- Pricing asymmetry (biggest $/credit variance between plans)
- Which endpoint eats margin
- Whether MCP plan is structurally profitable or a growth loss-leader
- Plans with alarming utilization (too low → over-pricing, too high → overage risk)

**Suggested actions:** up to 3 specific, data-backed moves. Examples: "Introduce a soft credit cap on MCP Unlimited" / "Raise Starter price to $59 — current $/credit is 27x the Unlimited rate and churn is not sensitive to it in cohort data."

## Caveats

- Without upstream cost mapping, GM numbers are incomplete. Always flag
- Promotional plans / free trials must be excluded or tagged — they distort margin
- Infrastructure costs (compute, storage) are typically small per credit but include if known
- Deprecated plans (Basic $20, old Pro $50) have stale $/credit ratios — analyze separately

## Anti-patterns

- Reporting a single "GM%" across the whole business when plan-level GMs range 30–90%
- Computing $/credit from plan price alone without checking actual utilization
- Ignoring MCP vs direct API split — cost profiles differ substantially
- Pulling from PostgreSQL for ClickHouse-sized queries (4M+ rows = timeout)
