# Adding an agent

Two paths:
1. **From the template** — for a new role not covered by the included agents
2. **From an included agent** — customize one of the 8 shipped agents for your product

## Path 1: new agent from template

### Step 1: Linear OAuth app

See [`getting-started.md § 3a`](getting-started.md#3a-create-an-oauth-app-in-linear) for exact fields. You need name, callback URL, webhook URL, webhook events, scopes — Linear gives you back `client_id`, `client_secret`, `webhook_signing_secret`.

### Step 2: Run the setup script

```bash
./scripts/setup-agent.sh <agent-name> <client-id> <client-secret> <webhook-secret>
```

This copies `agents/template/` → `agents/<agent-name>/`, replacing `{{AGENT_NAME}}` and `{{CLIENT_ID}}` placeholders.

### Step 3: Fill in the prompt

Open `agents/<agent-name>/CLAUDE.md` and replace the placeholders:

```markdown
## Role
<One paragraph — who the agent is, what it's optimizing for>

## Your Workflow
<Numbered steps. Start with "Set status to In Progress", end with "Hand off per issue description">

## Tools
<List the MCPs and CLI commands this agent uses, with one-line purpose each>

## Rules
<Concrete dos and don'ts. Err on the side of specific — vague rules don't get followed>
```

Keep it under ~150 lines. Skills go in `.claude/skills/<skill-name>/SKILL.md` (see next section).

### Step 4: Adjust tools

Edit `agents/<agent-name>/agent.json`:

```json
{
  "tools": [
    "Read", "Write", "Bash",
    "mcp__linear-agent__*",
    // add MCPs this agent needs:
    "mcp__exa__*",
    "mcp__github__*"
  ],
  "mcp": {
    // Per-agent MCP servers spawned by agent-runner with credentials from .env.
    // Use this for MCPs that need agent-specific config or credentials.
  }
}
```

If your agent depends on a shared MCP (Exa, DataForSEO, etc.), install it `-s user` once on the VM — listing it in `tools` only allowlists it; the MCP itself has to actually be registered for Claude Code to load it. See [`architecture.md` § MCP scopes](architecture.md#mcp-scopes-and-the-footgun) for why `-s user` matters and how to debug missing MCPs.

### Step 5: Add skills (optional but recommended)

Skills are Markdown files with YAML frontmatter that Claude loads when their `description` matches the current task.

```
agents/<agent-name>/.claude/skills/
└── <skill-name>/
    └── SKILL.md
```

```markdown
---
name: <skill-name>
description: '<What it does>. Use when: <trigger phrases>.'
---

# <Skill title>

<Short paragraph: what problem this skill solves>

## Context

<Files to read before starting — shared context, prior retros, etc.>

## Process

1. ...
2. ...

## Output Format

<Templates — tables, bullets, headings Claude should fill in>

## Anti-patterns

<What to reject / what not to do>
```

Good skills are narrow. `financial-statements` is a skill; `be a good finance agent` is not.

## Path 2: customize an included agent

Included agents have prompts written around generic defaults. To adapt one (say, `product-analyst`):

### 2a. Fix the data-source section

`agents/product-analyst/CLAUDE.md` points you to `../shared/data-sources.md` for your project's actual DB / warehouse / API details. Fill that file in first — every `product-analyst` skill references it.

### 2b. Adjust MCP list in `agent.json`

The included `product-analyst/agent.json` has Google Analytics, Search Console, and Google Ads MCPs as *examples* (commented out as `_ga4_example` etc). Uncomment and configure the ones you actually use — delete the rest.

### 2c. Pick only the skills you want

Each included agent ships multiple skills in `.claude/skills/`. Delete the ones you won't use — unused skills add noise to Claude's reasoning.

For example, `product-analyst` ships:
- `cohort-retention`, `churn-deep-dive`, `ltv-cac-payback`, `mrr-movement`, `credit-unit-economics` — SaaS finance-adjacent
- `funnel-analyzer`, `metric-framework-builder`, `pricing-strategy-analyzer`, `customer-success-playbook` — product analytics

If you're analytics-only, delete `credit-unit-economics` (which assumes a credit-based pricing model).

### 2d. Rewrite the Role paragraph

Tune the opening paragraph in `CLAUDE.md` to match your domain — generic "you are the Product Analyst" is fine, but adding your company's name and one sentence on what kind of analysis matters most gives Claude better grounding.

## Testing a new agent

### Interactive (fastest loop)

```bash
cd agents/<agent-name>
claude --model opus \
       --allowedTools 'Read,Write,Bash,mcp__linear-agent__*' \
       --max-turns 30
```

You can paste a task description directly and iterate on the prompt without touching Linear.

### Live via Linear

Create an issue in Linear, delegate to your agent, and watch both Linear comments and VM logs:

```bash
sudo journalctl -u linear-agents -f
```

For problems, see [`architecture.md § Troubleshooting`](architecture.md#troubleshooting).

## Removing an agent

```bash
rm -rf agents/<agent-name>/
# Edit .env — remove <AGENT_NAME>_AGENT_SECRET line
# Edit .env — remove this agent's signing secret from LINEAR_WEBHOOK_SECRETS
# In Linear: Settings → API → OAuth applications → delete the app
sudo systemctl restart linear-agents
```
