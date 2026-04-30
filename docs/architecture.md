# Architecture

How a Linear delegation becomes a Claude Code process on your VM, and how agents find their way back to Linear with results.

## High-level flow

```
   ┌─────────────────┐
   │  Human in Linear │
   │   delegates to   │
   │    an agent      │
   └────────┬─────────┘
            │  AgentSessionEvent (HTTPS POST)
            ↓
   ┌─────────────────────────────────────────────────────┐
   │            Your server (server/index.js)            │
   │                                                     │
   │  1. Verify webhook signature against all secrets    │
   │  2. router.js → determine which agent fired         │
   │  3. agent-runner.js → spawn `claude` process        │
   │  4. session-store.js → resume or create session     │
   │                                                     │
   └────────────┬──────────────────────────────┬─────────┘
                │                              │
                ↓                              ↓
     ┌─────────────────────┐         ┌────────────────────┐
     │   Claude Code CLI   │         │   linear-activity  │
     │   (headless)        │◄────────┤   emits thought /  │
     │                     │         │   response events  │
     │   - reads CLAUDE.md │         └────────────────────┘
     │   - runs skills     │                    ↑
     │   - calls MCPs      │                    │
     │   - writes files    │                    │
     └──────────┬──────────┘                    │
                │                                │
                │  results via Linear MCP        │
                └────────────────────────────────┘
                          ↓
                    ┌─────────────┐
                    │   Linear    │
                    │  (comment,  │
                    │  sub-issue, │
                    │  delegate)  │
                    └─────────────┘
```

## Key components

### `server/index.js` — Fastify app

Two endpoints:
- `GET /oauth/callback` — receives `code` after a user installs an agent's OAuth app, exchanges for an access token, stores in `tokens.json` keyed by `clientId`
- `POST /webhook` — verifies the signature against *all* known webhook secrets (each OAuth app has its own), then dispatches via `routeWebhook`

The signature check iterates all secrets because one domain serves many OAuth apps. Only one will match.

### `server/router.js` — event → agent dispatch

Handles two webhook families:
1. **`AgentSessionEvent`** — the preferred trigger. Fired when an agent is delegated an issue (via `delegateId` on `update_issue` or `create_issue`). Contains `issueId`, `agentSessionId`, and context to spawn the right agent
2. **Issue / Comment events** — fallback path. If a user changes `delegate` on an existing issue, or @mentions an agent in a comment (mention flow uses profile URL parsing), the router figures out which agent should act

The fallback flow exists because Linear sometimes skips `AgentSessionEvent` on re-delegation — the router detects delegate changes and fires directly.

### `server/agent-runner.js` — spawn Claude Code

For each agent action, `agent-runner` runs:

```bash
claude --model <model> \
       --allowedTools <tools> \
       --max-turns <N> \
       --resume <session-id>   # if this agent+issue has history
       --input '<system prompt + user message>'
```

with:
- Working directory = `agents/<agent-name>/`
- Project-scoped `.claude/settings.json` (permissions) + `.mcp.json` (Linear MCP with this agent's OAuth token)
- Prompt assembled from:
  - `agents/shared/COMMUNICATION.md` (auto-injected)
  - `agents/<agent-name>/CLAUDE.md`
  - The current Linear issue's context (description, comments, parent chain)

### `server/oauth.js` — token management

- Stores tokens in `tokens.json` keyed by `clientId`
- Auto-refreshes expired tokens using the stored `refresh_token` and each agent's client secret (read from env: `<AGENT_NAME>_AGENT_SECRET`)
- Also updates the per-agent `.mcp.json` with the refreshed token so the next spawned Claude process picks it up

### `server/session-store.js` — session continuity

Maps `(agentClientId, issueId)` → Claude Code session ID. Persisted to `sessions.json`. Lets an agent pick up a long-running conversation on the same issue across many webhook events without losing context.

## Per-agent identity

Each agent is a separate Linear OAuth app, which gives each agent:
- Its own display name and icon in Linear's UI
- Its own @mention slug
- Its own attribution on comments, sub-issues, and delegations
- Its own API rate limit budget
- Its own granular install/revoke lifecycle

The trade-off: you do the Linear-UI OAuth-app creation once per agent. There's no API for that in Linear (same as GitHub, Slack, Atlassian — it's an admin-only UI action).

## OAuth install flow

```
1. Admin visits https://linear.app/oauth/authorize?client_id=X&actor=app&...
2. Linear asks admin to approve install into their workspace
3. Linear redirects to AGENTS_DOMAIN/oauth/callback?code=...
4. Server's /oauth/callback iterates all known agent credentials,
   calls Linear's /oauth/token endpoint with each until one works,
   saves the access_token + refresh_token in tokens.json
5. Server returns "installed successfully" to the browser
```

`setup-agent.sh` automates this by opening the authorize URL in your browser (`open` on mac, `xdg-open` on linux). You just click "Install" in Linear, the callback fires, and the script continues.

## MCP scopes (and the footgun)

Claude Code supports three MCP scopes, with very different visibility rules:

| Scope | Stored in | Visible from |
|---|---|---|
| `local` (default) | `~/.claude.json` under `projects.<cwd>` | Only when `claude` runs from that exact `cwd` |
| `project` | `<project>/.mcp.json` (committed) | Any `claude` process running in that project dir |
| `user` | `~/.claude.json` at top level | Every `claude` process for that user, regardless of cwd |

**The footgun:** `claude mcp add` defaults to `local`. If you run it from your home directory to install a "shared" MCP, it gets bound to your home directory as the project. Agents spawned from `agents/<name>/` cwd won't see it — and `claude mcp list` from inside the agent dir won't list it either. The MCP is registered, just invisible from the spawn context.

**Rule of thumb for this project:**

- **`linear-agent`** — `setup-agent.sh` installs it `-s project` (per-agent), because each agent has its own OAuth token. Project-scoped is correct here.
- **Shared MCPs (Exa, DataForSEO, GitLab, GitHub)** — install `-s user`. Without the flag they'll work in your test shell but break on the next `agent-runner` spawn.
- **Per-agent MCPs that need credentials from `.env`** (GA4, Google Ads — see `product-analyst/agent.json`) — declared in `agent.json`'s `mcp` field, written into the project `.mcp.json` by `agent-runner` at every spawn, with empty env values auto-populated from `process.env`.

**Diagnosing**: from the agent directory on the VM, `claude mcp list` shows what *that* spawn context sees. If a user-scoped MCP is missing there, it's local-scoped to the wrong cwd. Fix with:

```bash
claude mcp remove <name>
claude mcp add -s user <name> ...   # the -s user is the fix
```

## Troubleshooting

### Webhook not firing

Check Linear Settings → Administration → API → OAuth applications → your app → Webhooks. Linear shows last delivery status. If it's `401`, your signing secret in `.env` (`LINEAR_WEBHOOK_SECRETS`) doesn't match the one Linear displays.

### Agent spawns but hangs

Look for `claude`-process errors:

```bash
sudo journalctl -u linear-agents -f
```

Most common causes:
- `claude login` not run on the VM, or token expired
- Missing env for an MCP the agent's `agent.json` lists
- `settings.json` or `.mcp.json` missing in the agent directory (run `setup-agent.sh` again)
- Shared MCP (Exa, DataForSEO, etc.) installed with default *local* scope instead of `-s user` — see [MCP scopes](#mcp-scopes-and-the-footgun)

### Agent acts as the wrong user

If the agent's comments show up as "you" instead of "Research Agent", you're using `mcp__claude_ai_Linear__*` (cloud Linear MCP) instead of `mcp__linear-agent__*` (project-scoped with the agent's token). Check the agent's `agent.json` `tools` list and `agents/<name>/.claude/settings.json`'s `deny` list.

### Can't find `setup-agent.sh` output

The script writes to `agents/<name>/` plus `.env`. If you need to roll back, delete `agents/<name>/`, remove the `<NAME>_AGENT_SECRET` from `.env`, and remove this agent's webhook secret from the `LINEAR_WEBHOOK_SECRETS` comma list.
