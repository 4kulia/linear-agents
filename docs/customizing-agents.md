# Customizing the included agents

The 8 agents shipped here are written as **starting points**, not finished products. You'll want to adapt them to your product. This guide walks through the changes most projects need.

## The three shared context files

Three files under `agents/shared/` act as the single source of truth that all agents read. Adapting these is 80% of the job:

```
agents/shared/
├── product-overview.md       # What your product does, for whom
├── pricing-and-plans.md      # Plans, pricing model, deprecated tiers
└── data-sources.md           # Where revenue / usage / analytics data lives
```

Templates for all three are under `agents/shared/templates/`. Copy them up one level and fill in.

**The minimum:** `product-overview.md`. Every agent references it. Without it, agents produce generic output.

**If you use analyst agents:** fill in `data-sources.md` too. The `product-analyst` and `finance` agents need to know what DB / warehouse / API to hit. Leaving these as placeholders = queries with `{{USERS_TABLE}}` in them.

**If you use product-owner or finance agents:** fill in `pricing-and-plans.md`. These agents reason about revenue tiers; without the real plan structure they'll invent plausible-looking but wrong numbers.

## Per-agent customizations

### product-owner

- Rewrite `CLAUDE.md` § Quality Standards to list the concrete patterns you'll accept or reject — e.g. "marketing content must be in English" or "all research must cite ≥ 3 competitors"
- Skills `task-decomposition`, `prfaq-writer`, `opportunity-solution-tree`, `retro-writer`, `experiment-designer`, `value-proposition-canvas` — keep what matches how your team actually decides things

### research

- If you have a private code repo, configure a code MCP (`mcp__gitlab__*` or `mcp__github__*`) in `agent.json` and document scope in `CLAUDE.md` § "Code repository access"
- Remove the placeholder section if you don't

### market-researcher

- Keep as-is unless you want to add product-specific MCPs (e.g. customer DB for looking up existing accounts)
- Review the `landscape-mapper` skill — it has competitor-analysis patterns that usually don't need changes

### draft-writer

- Add a `brand-guidelines.md` or `tone-of-voice.md` under `agents/shared/` if you have one, and reference it from `draft-writer/CLAUDE.md` § Style
- Adjust the Style section: replace the default voice rules with yours (e.g. "avoid first-person plural", "British English")

### release-manager

- Fill in the project-specific placeholders in `CLAUDE.md`: code repo location, docs repo URL, docs site URL, docs format (Mintlify / Markdown / reST)
- Pick ONE of `mcp__gitlab__*` / `mcp__github__*` in `agent.json`; delete the other block under `mcp`
- Customize "Documentation style" with your auth pattern, URL conventions, and any framework-specific syntax

### product-analyst

- **The big one.** Fill in `agents/shared/data-sources.md` with real table / column names and query CLI
- Review all 9 skills in `.claude/skills/`:
  - `ltv-cac-payback`, `mrr-movement`, `cohort-retention`, `churn-deep-dive` — generic SaaS, usually minimal changes
  - `credit-unit-economics` — **remove** if your pricing isn't credit / usage-based
  - `funnel-analyzer`, `metric-framework-builder`, `pricing-strategy-analyzer`, `customer-success-playbook` — skim each, remove anything that doesn't apply
- The SQL query templates use placeholders like `"$BILLING_DB_URL"` and `users` / `user_subscription` / `subscription_plan`. Rename to match your schema — or add a view layer that matches these names

### finance

- Remove `wise-analyst` skill if you don't use Wise — or adapt it to your bank's API
- Keep `financial-statements`, `reconciliation`, `variance-analysis`, `financial-analyst`, `saas-metrics-coach`, `stripe-audit` — these are generic
- Configure Stripe secret key env var (`STRIPE_SECRET_KEY`) — the agent expects read-only access

### knowledge-manager

- Only useful if you've set up the separate `~/agents-kb/` git repo — otherwise remove the whole directory
- If you do use it, set up a systemd timer or cron job (not included) to spawn this agent at 3 AM UTC

## Adjusting the whole team's tone

Many projects want all agents to respond in a specific language, or with a specific persona. Rather than editing each `CLAUDE.md`, you can append rules to `agents/shared/COMMUNICATION.md` — every agent reads that file.

Example — add to the bottom of COMMUNICATION.md:

```markdown
## House rules

- Respond in Russian for all comments on Linear issues
- Use European date format (DD.MM.YYYY)
- Prefix every status update with a relevant emoji
```

## Removing agents you don't need

Each agent is a directory. Delete it and remove the corresponding OAuth app in Linear:

```bash
rm -rf agents/finance
# In Linear: Settings → API → OAuth applications → delete Finance Agent
# Remove FINANCE_AGENT_SECRET from .env
# Remove the finance agent's webhook signing secret from LINEAR_WEBHOOK_SECRETS
```

Don't worry about removing entries from `server/` — agent discovery is filesystem-based.

## When to write a new skill vs modify an existing one

- **New skill**: a distinct workflow that produces a specific deliverable (e.g. "competitor-teardown"). Create a new directory under `agents/<agent>/.claude/skills/<name>/SKILL.md`
- **Modify existing**: the pattern is right but the output format / examples don't match your conventions. Edit `SKILL.md` directly — the frontmatter `description` controls when Claude loads it, the body controls what it does

Keep skills **narrow**. Five focused skills beat one sprawling one. Claude is better at pattern-matching a trigger sentence to a tight skill description than at picking the right branch inside a long one.
