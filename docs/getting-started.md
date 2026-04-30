# Getting started

End-to-end walkthrough from zero to your first agent running on Linear delegation. Expect ~30 minutes.

## Prerequisites

- A Linear workspace where you have **admin** access (required to create OAuth apps)
- A Linux server with a public HTTPS domain, or a tunnel (Cloudflare Tunnel, ngrok). The Linear webhook can't reach `localhost`
- Node.js 22+
- Claude Code CLI: `npm i -g @anthropic-ai/claude-code` and `claude login`

## 1. Server setup

Clone and install on your VM:

```bash
git clone https://github.com/4kulia/linear-agents.git
cd linear-agents
npm install
```

Configure `.env`:

```bash
cp .env.example .env
# edit .env:
#   AGENTS_DOMAIN=https://agents.yourdomain.com
#   PORT=3000
```

Option A — use the provided `scripts/setup-vm.sh` to install systemd + Caddy + Claude CLI:

```bash
REPO_URL=https://github.com/4kulia/linear-agents.git ./scripts/setup-vm.sh
```

Option B — wire it up yourself:
- Run `npm start` under systemd, PM2, or your preferred process manager
- Reverse-proxy `AGENTS_DOMAIN` → `localhost:3000` via Caddy / nginx / Cloudflare Tunnel
- Make sure the domain serves HTTPS — Linear rejects plain HTTP webhook URLs

Verify the server is up:

```bash
curl -s https://agents.yourdomain.com/health
# {"status":"ok"}
```

## 2. Shared product context

Agents read three shared files for context on your product. Copy the templates and fill them in:

```bash
cp agents/shared/templates/product-overview.md  agents/shared/product-overview.md
cp agents/shared/templates/data-sources.md       agents/shared/data-sources.md
cp agents/shared/templates/pricing-and-plans.md  agents/shared/pricing-and-plans.md

$EDITOR agents/shared/product-overview.md      # fill in 1–2 paragraphs
$EDITOR agents/shared/pricing-and-plans.md      # copy your plan table in
$EDITOR agents/shared/data-sources.md           # only if you use analyst agents
```

`product-overview.md` is mandatory (all agents read it). The other two only matter for analyst / finance / product-owner workflows.

## 3. Install shared MCPs (one-time)

Some agents use MCPs that don't ship as part of the agent — Exa for the research / market-researcher agents, GitLab / GitHub for the release-manager, DataForSEO if you do paid-acquisition keyword research, etc.

Install these **user-scoped** so every agent on the VM can use them. The `-s user` flag is critical — without it, `claude mcp add` defaults to *local* scope (tied to the directory you ran the command from), and agents spawned from a different cwd won't see the MCP. See [`architecture.md` § MCP scopes](architecture.md#mcp-scopes-and-the-footgun) for details.

```bash
# Exa (web search, company research, crawling — used by research, market-researcher)
claude mcp add -s user exa -e EXA_API_KEY=<your-key> -- npx -y exa-mcp-server

# DataForSEO (keyword research with search volume, CPC, competition — used by market-researcher)
claude mcp add -s user --transport http \
  --header "Authorization: Basic <your-base64-creds>" \
  dfs-mcp https://mcp.dataforseo.com/http
```

Skip MCPs you don't need. You can always add more later — verify with `claude mcp list` from any directory (user-scoped MCPs show up regardless of cwd).

## 4. Your first agent — Research Agent

The simplest agent to start with. It uses WebSearch + Exa (already installed in step 3).

### 4a. Create an OAuth app in Linear

Go to **Settings → Administration → API → OAuth applications → `+`**.

| Field | Value |
|---|---|
| Application name | `Research Agent` |
| Developer name | your company |
| Callback URLs | `https://agents.yourdomain.com/oauth/callback` |
| Client credentials | On |
| Webhooks | On |
| Webhook URL | `https://agents.yourdomain.com/webhook` |
| Webhook events | ✅ Issues, ✅ Comments, ✅ Agent session events |
| Scopes | `read`, `write`, `issues:create`, `comments:create`, `app:mentionable`, `app:assignable` |

Save. Linear shows you:
- **Client ID**
- **Client Secret** (shown once — copy now)
- **Webhook Signing Secret** (shown once — copy now)

### 4b. Run the setup script

```bash
./scripts/setup-agent.sh research <client-id> <client-secret> <webhook-secret>
```

The script:
1. Copies `agents/template/` → `agents/research/` (if not already there)
2. Adds the secrets to `.env`
3. Opens the OAuth install URL in your browser
4. Waits for you to confirm installation
5. Pulls the fresh token from `tokens.json`
6. Configures the Linear MCP per-project with that token
7. Writes permission files and restarts the systemd service

### 4c. Test it

In Linear, create an issue, then delegate it to `Research Agent` (the delegate picker shows all installed agents).

You should see:
- A "thought" comment within ~10 seconds
- The agent setting status to `In Progress`
- A structured research report as a comment when it's done

If nothing happens, tail the logs:

```bash
sudo journalctl -u linear-agents -f
```

Common issues are covered in [architecture.md](architecture.md#troubleshooting).

## 5. Adding more agents

Each additional agent follows the same 3-step pattern (OAuth app in Linear → `setup-agent.sh` → test). See [`adding-an-agent.md`](adding-an-agent.md) for details on customizing the template for a new role.

## 6. What to do next

- Adapt the included agents to your product — see [`customizing-agents.md`](customizing-agents.md)
- Wire up your data sources in `agents/shared/data-sources.md` if using analyst / finance agents
- Set up the knowledge-base pattern (optional — see `agents/shared/COMMUNICATION.md` § Knowledge Management) for long-term agent learning
