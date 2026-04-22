# Data Sources

> **Template.** Copy to `agents/shared/data-sources.md` and fill in. Analyst agents use this to know where to query for live data.

## Billing / subscription database

**Type:** <e.g., PostgreSQL via direct connection, Stripe API, Chargebee API>

**How to query:**
```bash
<example command or SDK call>
```

**Key tables / resources:**

| Table / resource | Contains | Notes |
|---|---|---|
| `users` | <registered users> | filter `role = 'member'` to exclude internal |
| `subscriptions` | <status, plan, trial info> | |
| `invoices` | <paid amounts, dates> | |

**Gotchas:** <timezone handling, soft-deleted rows, test accounts, etc.>

## Usage analytics

**Type:** <e.g., ClickHouse, BigQuery, Snowflake, ProductAnalytics SaaS>

**How to query:**
```bash
<example>
```

**Key tables:**
- `<table>` — <what it logs, approximate row count>

**When to use this vs billing DB:** <rule of thumb — typically usage for aggregates, billing for individual records>

## Web analytics

<Google Analytics 4? Plausible? Fathom? Own tracking?>

**Property / site ID:** <id>

**How to query:** <MCP tool name, SDK, or UI>

## Other sources

- <Search console / SEO data>
- <Ad platforms: Google Ads, Meta, LinkedIn Ads>
- <Support ticketing>
- <NPS / survey tool>

## Query conventions for agents

- Always filter out internal accounts (`role = 'admin'`, `email ILIKE '%@yourcompany.com'`)
- Default time window: last 30 days unless task specifies otherwise
- Never run queries without a `LIMIT` against > 1M row tables
- Prefer the usage warehouse (ClickHouse-class) over the OLTP billing DB for anything that aggregates
