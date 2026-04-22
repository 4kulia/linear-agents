---
name: task-decomposition
description: 'Decompose a parent issue into well-scoped sub-issues and prioritize with RICE-A. Use when: breaking down a task, planning sub-issues, assigning agents, prioritizing backlog, roadmap split.'
---

# Task Decomposition

Break a parent issue into sub-issues — one agent, one deliverable each — and prioritize with RICE-A when there are more candidates than bandwidth allows.

## Context

- `~/agents-kb/shared/product-overview.md` — features, value prop
- `~/agents-kb/shared/collective-memory/` — prior decomposition patterns
- `~/agents-kb/product-owner/knowledge/playbook.md` — reusable decomposition templates

## Process

1. Read the parent issue (`get_issue`) and any linked context
2. Re-state the **outcome** in one sentence. If you can't, ask the human before decomposing — do not invent scope
3. Brainstorm candidate sub-issues. Each must satisfy:
   - **One agent** (pick from `../../scripts/linear-mention.sh`)
   - **One deliverable** (comment, doc, dataset, code change)
   - **Verifiable DoD** (binary check, not "explore X")
4. If candidates > 3, score with **RICE-A**:
   - **Reach** — users/accounts touched (absolute number)
   - **Impact** — 0.25 / 0.5 / 1 / 2 / 3 (minimal → massive)
   - **Confidence** — 50% / 80% / 100%
   - **Effort** — agent-turns or person-days
   - **AI Complexity (A)** — 1 / 2 / 3 (simple prompt → needs new data source / eval loop)
   - Score = `(Reach × Impact × Confidence) / (Effort × AI-Complexity)`
5. Sequence: identify dependencies (which sub-issue must finish before another starts)
6. Run the pre-flight check (CLAUDE.md §3) for each sub-issue
7. Create sub-issues via `mcp__linear-agent__create_issue` with `parentId`, `delegateId`, `teamId`, templated description
8. Post the decomposition plan as a comment on the parent issue

## Output Format (plan comment)

**Outcome:** [one sentence]

**Sub-issues:**
| # | Title | Agent | RICE-A | Depends on | DoD |
|---|---|---|---|---|---|
| 1 | [title] | marketresearcher | 12.0 | — | [deliverable] |
| 2 | [title] | writer | 8.4 | #1 | [deliverable] |

**Cut from scope:** [candidates that didn't make the bar, with one-line reason]

**Sequence:** `#1 → #2 → #3` (parallel where no arrow)

## Anti-patterns (reject during review)

- Sub-issue assigned to 2 agents → split
- Deliverable is "research X" without a named artifact → force to "write a comment with Y findings"
- No DoD checkboxes → force to binary checks
- Sibling sub-issues with overlapping scope → merge or clarify the boundary
