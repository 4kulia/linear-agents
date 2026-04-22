# linear-agents

![A Linear board showing agents delivering work across Todo, In Review, and Done columns](assets/linear-board.png)

Self-hosted framework to run Claude Code CLI agents inside Linear, triggered by @mention or delegation.

Each agent is its own Linear app with its own OAuth identity, so comments, delegations, and handoffs are attributed correctly. Agents coordinate by creating sub-issues and reassigning to each other — the same mechanic humans use.

> Not affiliated with Linear's own "Linear Agent" product. This project lets you build your own Linear-native agents with Claude Code running on your infra.

## What you get out of the box

A ready team of 8 agent templates. Pick the ones you need, drop the rest:

| Agent | Role |
|---|---|
| `product-owner` | Coordinator — decomposes tasks, delegates, reviews output |
| `research` | General-purpose research (web, code, Exa) |
| `market-researcher` | Competitive intelligence, ICP, positioning (Exa-based) |
| `draft-writer` | Long-form content grounded in research |
| `release-manager` | Tracks code changes and updates docs |
| `product-analyst` | Usage + revenue analytics (PostgreSQL / warehouse / GA4) |
| `finance` | SaaS unit economics, P&L, reconciliation, forecasts |
| `knowledge-manager` | Optional: nightly consolidation of agent retrospectives |

Plus 20+ skills: task decomposition with RICE-A, PRFAQ writing, Teresa Torres opportunity trees, cohort retention, MRR movement, LTV/CAC, churn deep-dive, experiment design, and more.

## Architecture

```
Human creates Linear issue, delegates to agent
        ↓
Linear sends AgentSessionEvent webhook → your server
        ↓
Fastify → matches agent by OAuth client_id → spawns Claude Code CLI
        ↓
Agent executes workflow (research, write, analyze) with its MCP tools
        ↓
Agent posts results as Linear comment, delegates to next agent or back
```

Key design choices:
- **Per-agent OAuth app** — each agent has its own Linear identity (icon, mentionable name, audit trail)
- **Claude Code CLI** — agents run as headless `claude` processes with project-scoped skills and MCPs
- **Session continuity** — `--resume` per agent+issue, so long conversations stay coherent
- **Token auto-refresh** — OAuth tokens refresh transparently when they expire

## Quick start

### 0. Prerequisites

- A Linux VM (1 vCPU, 2 GB is plenty) with a public HTTPS domain
- Claude Code CLI installed (`npm i -g @anthropic-ai/claude-code`) and authenticated (`claude login`)
- Node.js 22+
- A Linear workspace with admin access

### 1. Clone and configure

```bash
git clone https://github.com/4kulia/linear-agents.git
cd linear-agents
npm install
cp .env.example .env
```

Edit `.env`:
- `AGENTS_DOMAIN` — `https://agents.yourdomain.com` (the public URL of this server, no trailing slash)
- `PORT` — usually `3000`
- Other secrets as you add agents (see step 3)

Set up a reverse proxy (Caddy / nginx / Cloudflare Tunnel) that terminates HTTPS and forwards `AGENTS_DOMAIN` → `localhost:3000`.

### 2. Fill in shared context

Copy the three templates from `agents/shared/templates/` up one level and fill them in for your product:

```bash
cp agents/shared/templates/product-overview.md  agents/shared/product-overview.md
cp agents/shared/templates/data-sources.md       agents/shared/data-sources.md
cp agents/shared/templates/pricing-and-plans.md  agents/shared/pricing-and-plans.md
```

Agents read these to understand your product. See `agents/shared/templates/README.md` for guidance on what's mandatory vs optional.

### 3. Create your first agent

Create an OAuth app in Linear (Settings → Administration → API → OAuth applications → `+`):

| Field | Value |
|---|---|
| Application name | e.g. `Research Agent` |
| Callback URLs | `${AGENTS_DOMAIN}/oauth/callback` |
| Client credentials | On |
| Webhooks | On |
| Webhook URL | `${AGENTS_DOMAIN}/webhook` |
| Webhook events | ✅ Issues, ✅ Comments, ✅ Agent session events |

Save the **Client ID**, **Client Secret**, and **Webhook Signing Secret**.

Run the setup script:

```bash
./scripts/setup-agent.sh research <client-id> <client-secret> <webhook-secret>
```

The script auto-opens the OAuth install URL in your browser. After you see "installed successfully", press Enter and the script finishes configuring MCP and permissions.

### 4. Delegate a task

In Linear, create an issue, click the delegate picker, pick your Research Agent. The agent's webhook fires, Claude Code spawns with the agent's context, work happens, a result comment appears.

## Repo layout

```
linear-agents/
├── server/                          # Fastify webhook server
│   ├── index.js                     # OAuth callback, webhook ingress
│   ├── router.js                    # Webhook → agent dispatch
│   ├── agent-runner.js              # Spawn claude CLI, MCP config, session mgmt
│   ├── agents.js                    # Auto-discover agents from agent.json files
│   ├── oauth.js                     # Token exchange + auto-refresh
│   ├── linear-activity.js           # AgentActivity (thought / response / error)
│   ├── linear-client.js             # Linear SDK wrapper
│   └── session-store.js             # Claude session persistence
├── agents/
│   ├── template/                    # Blank agent template
│   ├── shared/
│   │   ├── COMMUNICATION.md         # Protocol agents all follow
│   │   └── templates/               # Templates for your product-specific context
│   └── <agent>/
│       ├── CLAUDE.md                # Agent system prompt
│       ├── agent.json               # Config: tools, model, OAuth clientId
│       └── .claude/skills/          # Agent-specific skills
├── scripts/
│   ├── setup-vm.sh                  # One-time VM bootstrap
│   ├── setup-agent.sh               # Add a new agent
│   ├── linear-mention.sh            # Look up agent UUIDs for delegation
│   ├── linear-mcp.sh                # Wrapper for Linear MCP with per-agent token
│   └── patch-linear-mcp.py          # Adds parentId/delegateId to create_issue schema
└── docs/                            # Setup, architecture, adding agents
```

## Documentation

- [`docs/getting-started.md`](docs/getting-started.md) — step-by-step from zero to first agent
- [`docs/architecture.md`](docs/architecture.md) — how webhooks, OAuth, and agent spawning fit together
- [`docs/adding-an-agent.md`](docs/adding-an-agent.md) — create a new agent from the template
- [`docs/customizing-agents.md`](docs/customizing-agents.md) — adapt the included agents to your product

## Why not [x]?

- **vs. Linear's own Linear Agent product:** that's a hosted chat-style agent built by Linear. This repo lets you run *your own* agents under your own Claude accounts with your own tools and your own domain. Different tool for a different job.
- **vs. GitHub Actions bots:** GitHub Actions are CI-style; Linear delegation is a first-class workspace primitive. Attribution, mentionability, and delegate-back semantics all come for free.
- **vs. a Slack bot:** Linear is where the decision artifacts live. Issues, sub-issues, and comments are the unit of record — not a chat message.

## Development

```bash
npm install
cp .env.example .env  # fill in keys
npm run dev
```

## Contributing

See `CONTRIBUTING.md`. Short version: open an issue first for anything non-trivial; keep PRs small; tests welcome but not required for docs or agent templates.

## License

MIT — see [`LICENSE`](LICENSE).
