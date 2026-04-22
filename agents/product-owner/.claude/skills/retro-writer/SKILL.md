---
name: retro-writer
description: 'Write a structured retrospective after completing a Linear issue, extract reusable lessons, and promote them into playbook or collective memory. Use when: issue complete, post-mortem, retro, lessons learned, learning update.'
---

# Retro Writer

Codify what was learned from a completed issue. CLAUDE.md §"Memory and Learning" requires this after every Done issue — this skill is the template + promotion rules so retros don't drift into free-form notes that nobody re-reads.

## When to use

- An issue just moved to Done (required by CLAUDE.md)
- A failed/abandoned issue — capture why before forgetting
- A partial success where the learning matters even if the outcome didn't

## Context before writing

- The parent issue description, all comments, sub-issue outcomes
- `~/agents-kb/product-owner/knowledge/playbook.md` — check if this lesson already exists before adding
- `~/agents-kb/shared/collective-memory/` — check if a cross-agent lesson already covers it

## Process

1. Gather issue metadata: ID, title, date opened/closed, agents involved, sub-issues, turns used, outcome
2. Write the retro to `~/agents-kb/product-owner/knowledge/retros/{ISSUE-ID}.md` using the format below
3. Decide what to **promote**:
   - **PO-only reusable pattern** → append to `~/agents-kb/product-owner/knowledge/playbook.md`
   - **All-agent lesson** → append to `~/agents-kb/shared/collective-memory/{topic}.md` with signature `— product-owner ({YYYY-MM-DD})`
   - **Neither** → retro is enough (most retros end here)
4. Commit and push agents-kb:
   ```bash
   cd ~/agents-kb && git add -A && git commit -m "retro: {ISSUE-ID} — {one-line summary}" && git push
   ```

## Retro file format

```markdown
# Retro — {ISSUE-ID}: {title}

## Metadata
- Issue: ANY-XXX
- Parent: ANY-YYY (or "top-level")
- Opened: YYYY-MM-DD
- Closed: YYYY-MM-DD
- Outcome: Shipped / Partial / Abandoned
- Agents: productowner, marketresearcher, writer, ...
- Sub-issues: ANY-A, ANY-B, ANY-C
- Turns used (rough): N

## What happened
[2–4 sentences — what was asked, what was delivered]

## What worked
- [Concrete thing, with evidence — "market-researcher found 12 competitors via Exa crawling in one turn"]

## What failed or surprised
- [Concrete thing — "writer returned draft without referencing market-researcher output; had to re-delegate"]

## Root causes (if failures)
- [Why it happened — not "agent did X" but "our skill/instruction didn't force X"]

## Lessons
- [Reusable statement — general enough to apply to other issues, specific enough to be actionable]

## Promotion decision
- [ ] Added to `product-owner/knowledge/playbook.md` — [which section]
- [ ] Added to `shared/collective-memory/{file}.md` — [why it applies to all agents]
- [ ] Neither — retro-only
```

## Promotion rules (when to lift a lesson up)

| Level | Criteria |
|---|---|
| Retro only | Specific to this issue's domain or one-off circumstance |
| PO playbook | PO will face this again — decomposition patterns, review heuristics, handoff templates |
| Shared collective memory | Applies to ≥2 agents OR changes how any agent should behave |

**Red flag for premature promotion:** if the "lesson" is really just a restatement of a CLAUDE.md rule, don't promote — the rule already exists.

## Quality bar

Reject retros that:
- Describe what happened without extracting a lesson
- Have vague lessons ("communicate better", "plan more carefully") — force concrete, mechanical rules
- Skip promotion decision — every retro must have the three checkboxes, even if all unchecked
