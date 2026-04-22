---
name: prfaq-writer
description: 'Write a PR/FAQ (Amazon Working Backwards) to pressure-test a new product, feature, or initiative before building. Use when: new feature proposal, product vision, working backwards, pitch, should-we-build, strategic direction.'
---

# PR/FAQ Writer

Write a 5–6 page PR/FAQ (Press Release + FAQ) to decide whether an idea is worth building — by describing the future where it already exists and stress-testing that future with questions.

## When to use

- Human asks "should we build X?" or "propose a direction for Y"
- Before a major initiative gets sub-issued to specialists
- When the team is debating scope and a one-pager won't cut it

**Not for:** small features, bug fixes, experiments (use `experiment-designer` for those).

## Context

- `~/agents-kb/shared/product-overview.md` — current product surface
- `../shared/data-sources.md` — available data sources / integrations (if your project has one)
- `~/agents-kb/shared/pricing-and-plans.md` — monetization implications

## Process

1. Read the task and identify: who is the customer, what problem, what's the ideal future
2. Write the **Press Release** first (forward-dated, 1 page). If you can't write a credible PR, the idea isn't ready
3. Write **Customer FAQs** — questions a skeptical buyer would ask
4. Write **Internal FAQs** — questions the team must answer before building
5. If you find a blocker in the FAQ stage, stop and flag it in the parent issue comment — do not hand-wave
6. Post the full PR/FAQ as a Linear comment (or create a Linear document via `mcp__linear-agent__create_document` if >300 lines)

## Output Format

### Press Release — `[Future date: YYYY-MM-DD]`

**Headline:** [One line customers would read in a tech blog]

**Subhead:** [One sentence on who it's for and the benefit]

**Summary paragraph:** [3–4 sentences. City, date, [Company] announces X which does Y for Z customers.]

**Problem paragraph:** [What sucks today — written from the customer's POV, not ours]

**Solution paragraph:** [How [Company] solves it — concrete, no vague "AI-powered"]

**Leader quote:** [A named executive, 1–2 sentences on why this matters strategically]

**Customer quote:** [A named (or plausibly fabricated with `[Fictional]` tag) customer, 1–2 sentences on the pain being solved]

**How to get started:** [Exact steps — signup, endpoint, pricing tier]

### Customer FAQ (5–8 Q&A)

- What exactly is this?
- Who is it for?
- How is it different from [closest competitor / existing [Company] feature]?
- How much does it cost?
- What data sources / integrations does it support?
- What are the limits / failure modes?
- When can I use it?

### Internal FAQ (5–10 Q&A)

- Which agents and engineers are required to build this?
- What data do we need that we don't have? (flag for market-researcher)
- What's the cheapest experiment to validate demand before building? (delegate to experiment-designer)
- What's the pricing model and projected revenue? (delegate to product-analyst)
- What could cannibalize or conflict with existing offerings?
- What's the riskiest assumption?
- What happens if we don't build this?
- Estimated build cost (agent-turns + engineer-weeks)

## Quality bar

Reject drafts where:
- PR contains no concrete numbers, timeframes, or customer scenarios
- No named competitor or comparison — "best in class" is not an answer
- Internal FAQ has fewer than 5 questions, or avoids the "riskiest assumption" question
- No recommendation at the end: **Build / Don't build / Need more data (specify what)**

## After writing

- Post as comment or create Linear document
- If recommendation is "Build" → propose decomposition via `task-decomposition` skill
- If "Need more data" → create sub-issue for the specific agent who can collect it
