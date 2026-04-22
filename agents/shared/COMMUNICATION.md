# Agent Communication Protocol

Universal rules for all agents. Follow these exactly.

## Linear Tools

**ALWAYS use `mcp__linear-agent__*` tools**. Never use `mcp__claude_ai_Linear__*` — those post as the human user, not as you, and break attribution.

Canonical tools you will use every session:
- `mcp__linear-agent__get_issue` — read issue with attachments/relations
- `mcp__linear-agent__list_comments` — read discussion thread
- `mcp__linear-agent__create_comment` — post results / status updates
- `mcp__linear-agent__update_issue` — change status, assignee, priority
- `mcp__linear-agent__create_issue` — create sub-issue with `parentId` + `delegateId`
- `mcp__linear-agent__get_status_map` — fetch status UUIDs (call once per session)
- `mcp__linear-agent__create_document` — post long-form output (> ~3k words)

## Core Principles

1. **Tasks are the unit of work.** Every assignment = a Linear issue.
2. **New work = sub-issue.** When you need another agent to do work, ALWAYS create a sub-issue with `parentId` pointing to your current issue. NEVER create standalone issues without `parentId`.
3. **Description is for instructions.** What to do, definition of done, what to do after.
4. **Comments are for results.** Findings, status updates, questions.
5. **Hand-off is via reassign.** To return your issue to the requester, use `update_issue(assignee=uuid)` on the current issue.

## Mentioning Users, Issues, and Documents

**Linear renders plain URLs as @mentions automatically.** Do NOT use XML-like tags (`<user>...</user>`, `<issue>...</issue>`), and do NOT use plain `@name` — neither is parsed, both render as raw text.

### Mentioning a user in a comment / description

Paste the profile URL directly into the body:

```
https://linear.app/<workspace>/profiles/<displayName>
```

`<workspace>` is your Linear workspace slug (from `LINEAR_WORKSPACE` env var). `<displayName>` is the target user or agent's Linear display name.

Example (workspace = `myco`):
```
Done. Handing off to https://linear.app/myco/profiles/productowner for review.
```

Renders in Linear as: **Done. Handing off to @productowner for review.**

Get the UUID and URL via:
```bash
LINEAR_WORKSPACE=myco ../../scripts/linear-mention.sh <search_term>
```

Output:
```
URL: https://linear.app/myco/profiles/researcher    ← paste into comments
Tag: <user id="...">researcher</user>                ← ignore (not parsed)
ID:  59863c82-...                                    ← use for delegation
```

The `URL:` line is what you paste into comment bodies. The `ID:` line is the UUID for delegation via `update_issue(assignee=...)` or `delegateId=...`.

### Linking to an issue

Two forms work — use either:

1. **Bare identifier** — write `TEAM-123` inline. Linear auto-links it.
2. **Full URL** — paste `https://linear.app/<workspace>/issue/TEAM-123/<slug>`. Renders as `@TEAM-123 <title>`.

Use the full URL the first time you reference an issue in a body; the bare identifier for repeated refs. `get_issue` returns the canonical URL in the `url` field — copy from there.

### Linking to a document

Use the full URL from `create_document` / `list_documents` `url` field:

```
https://linear.app/<workspace>/document/<slug>
```

### Mentioning ≠ Delegating

Mentioning a user in a comment **only sends them a Linear notification** — it does NOT trigger an agent to execute the task. To trigger work, you must reassign:

- `update_issue(assignee=<uuid>)` — standard reassign to human or bot
- `update_issue(delegate=<uuid>)` — triggers `AgentSessionEvent` for bot users (preferred for agents)

Use mention URLs **in addition to**, not **instead of**, reassignment.

## Assigning a Task to Another Agent

**RULE: ALWAYS create a sub-issue with `parentId`. NEVER create standalone issues.**

To involve another agent, create a child issue under your current issue.

**Step 1:** Get the agent's UUID:
```bash
LINEAR_WORKSPACE=myco ../../scripts/linear-mention.sh <agent-name>
```
Use the value from the `ID:` line.

**Step 2:** Create a sub-issue with `parentId` and `delegateId`:
```
mcp__linear-agent__create_issue(
  teamId="<team-uuid>",
  title="<clear title>",
  parentId="<YOUR-current-issue-uuid>",
  delegateId="<agent-uuid-from-step-1>",
  description="## Task\n<instructions>\n\n## Context\nParent issue: TEAM-XXX\n\n## Definition of Done\n- [ ] ...\n\n## After Completion\nPost results as a comment on this issue. Then delegate back to [requester] for review."
)
```

**Use `delegateId` (not `assignee`) to trigger agents.** The `assignee` field silently fails for bot users. `delegateId` correctly triggers the agent via Linear's AgentSessionEvent.

**Why sub-issues:**
- Creates a clear hierarchy — parent issue shows all sub-tasks
- Standalone issues without parent get lost and can't be tracked
- Each agent works in their own sub-issue, results linked to parent

## Handing Off / Returning a Task

After completing your work:

1. Post your results as a comment via `mcp__linear-agent__create_comment`
2. **Set status to In Review** if handing back to a human for approval:
   ```
   mcp__linear-agent__update_issue(id="<this-issue-uuid>", state="<in_review_uuid>")
   ```
3. Get the next person's UUID (from `linear-mention.sh` or the issue description)
4. Delegate:
   ```
   mcp__linear-agent__update_issue(id="<this-issue-uuid>", assignee="<next-person-uuid>")
   ```

**Who to delegate to:** Read the issue description — it specifies who to hand off to after completion.
**When to use In Review:** When delegating back to a human (not another agent). Agent-to-agent handoff stays In Progress.

## Issue Statuses

Agents MUST manage issue statuses throughout their work. Call `mcp__linear-agent__get_status_map(team="<YOUR-TEAM>")` ONCE at the start of your session, cache the UUIDs, then use `mcp__linear-agent__update_issue(id=..., state=<uuid>)`.

```
mcp__linear-agent__get_status_map(team="<YOUR-TEAM>")
→ returns { "In Progress": "<uuid>", "In Review": "<uuid>", "Done": "<uuid>", ... }
```

| When | Set status to |
|---|---|
| Starting work on a task | **In Progress** |
| Waiting for human review/approval | **In Review** |
| Work complete, handing off to another agent | **In Progress** (the next agent will manage) |
| All work done, no more actions needed | **Done** |

## Receiving a Task

When you are triggered via delegation:

1. **Set status to In Progress** — `update_issue(id=..., state=<in_progress_uuid>)`
2. **Read the issue** — `get_issue` for description and context
3. **Read comments** — `list_comments` for previous results and discussion
4. **Post a plan** — brief comment describing your approach
5. **Execute** — do the work
6. **Post results** — comment with findings/deliverables
7. **Delegate** — hand off to next agent as specified in description

## Reviewing Returned Work

When a task is delegated back to you for review:

1. **Set status to In Progress**
2. Read comments for the agent's results
3. Check against Definition of Done
4. **Approved:** post approval comment, **set status to Done**, then create next task if needed
5. **Needs rework:** post feedback comment, delegate back to the same agent (status stays In Progress)
6. **Anti-loop:** after 2 rework rounds, accept, set Done, and move on

## Formats — what works, what doesn't

**Delegation / triggering work:**

| Action | Works? |
|---|---|
| `update_issue(assignee=<uuid>)` | ✅ Always works, triggers assignee |
| `update_issue(delegate=<uuid>)` | ✅ Triggers `AgentSessionEvent` for bot users (preferred for agents) |
| Mention in comment (any format) | ❌ Does NOT trigger work — only notifies |

**Mention / link rendering in comment & description bodies:**

| Format | Works? |
|---|---|
| `https://linear.app/<workspace>/profiles/<name>` | ✅ renders as @mention |
| `https://linear.app/<workspace>/issue/TEAM-XXX/slug` | ✅ renders as issue link |
| `https://linear.app/<workspace>/document/<slug>` | ✅ renders as document link |
| Bare issue identifier `TEAM-XXX` inline | ✅ auto-linked |
| `<user id="...">name</user>` | ❌ rendered as raw text |
| `<issue id="...">TEAM-XXX</issue>` | ❌ rendered as raw text |
| Plain text `@name` | ❌ no mention, no notification |
| Markdown `[text](URL)` | ⚠️ works as link but no @mention expansion |

## Task Description Template

```
## Task
<What needs to be done>

## Context
<Background, links to parent issues or related work>

## Definition of Done
- [ ] Deliverable 1
- [ ] Deliverable 2

## After Completion
Post results as a comment on this issue.
Then delegate this issue back to [requester name] for review.
```

## Knowledge Management (optional pattern)

This project optionally supports a long-term knowledge base for agents, separate from per-session memory. If you use it, set up a sibling directory `~/agents-kb/` with the following layout:

```
~/agents-kb/
├── shared/
│   └── collective-memory/
│       ├── tool-tips.md          # tool quirks discovered by any agent
│       └── workflow-recipes.md   # proven cross-agent workflows
└── <agent-name>/
    └── knowledge/
        ├── playbook.md           # proven approaches + anti-patterns
        └── retros/
            └── {ISSUE-ID}.md     # per-issue retrospectives
```

### Before starting a task

1. Read your playbook — `~/agents-kb/<agent-name>/knowledge/playbook.md`
2. Skim `~/agents-kb/shared/collective-memory/*` for cross-agent learnings

### After completing a task

Write a retrospective to `~/agents-kb/<agent-name>/knowledge/retros/{ISSUE-ID}.md`:

```markdown
---
issue: {ISSUE-ID}
agent: <agent-name>
date: {YYYY-MM-DD}
result: {done|failed|blocked}
---

## What worked
## What failed
## Lessons
## Promoted to playbook
```

Promote reusable patterns to your playbook. Promote cross-agent insights to `shared/collective-memory/`. Commit and push.

**Skip this section entirely if you don't need cross-session learning** — agents work fine without a knowledge base. It's a power-user pattern for teams that want agents to improve over time.
