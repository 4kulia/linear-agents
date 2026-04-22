---
name: opportunity-solution-tree
description: 'Build a Teresa Torres Opportunity Solution Tree mapping outcome → opportunities → solutions → assumption tests. Use when: product discovery, opportunity mapping, solution space, assumption testing, connecting research to delivery.'
---

# Opportunity Solution Tree

Visual map from an **outcome** (business/customer value we want) down through **opportunities** (customer needs), **solutions** (what we could build), to **assumption tests** (cheapest experiment to de-risk). Keeps delivery anchored to the outcome and forces us to compare solutions against the same opportunity.

## When to use

- PO is coordinating discovery work across market-researcher + product-analyst + experiment-designer
- An outcome is known but solution space is wide open
- Team is arguing about features without a shared picture of the underlying customer need

**Not for:** locked-in feature specs (use PR/FAQ) or small bugfixes.

## Context

- `~/agents-kb/shared/product-overview.md` — product state
- `~/agents-kb/shared/collective-memory/` — prior customer insights
- Prior market-researcher / product-analyst comments on the parent issue

## Process

1. Define **Outcome** at the top — a measurable business or customer outcome (not a feature)
   - Good: "Reduce time-to-first-extraction for new users by 40%"
   - Bad: "Launch a new onboarding flow"
2. Enumerate **Opportunities** — unmet customer needs, pains, or desires that, if solved, would move the outcome
   - Source: market-researcher findings, product-analyst usage data, support tickets
   - Each opportunity = a customer problem, not a solution
   - 3–7 opportunities per outcome; if you have more, group them
3. For each opportunity, brainstorm **Solutions** (3–5 each) — distinct ways to address it
   - Different mechanisms, not variants of the same idea
4. For each solution you're seriously considering, identify the **riskiest assumption** and design an **assumption test**:
   - Desirability: do users want it?
   - Viability: does it make business sense?
   - Feasibility: can we build it with current tech/data?
   - Usability: can users figure it out?
5. Sub-issue the assumption tests to `experiment-designer` — one sub-issue per test
6. Post the tree as a Linear comment

## Output Format

```
Outcome: [measurable outcome]
│
├── Opportunity 1: [customer need]
│   ├── Solution 1a: [approach]  [riskiest assumption: desirability]
│   │   └── Test: [experiment type, metric, threshold]
│   ├── Solution 1b: [approach]  [riskiest assumption: feasibility]
│   │   └── Test: [...]
│   └── Solution 1c: [approach]
│
├── Opportunity 2: [customer need]
│   └── ...
│
└── Opportunity 3: [customer need]
    └── ...
```

**Table summary:**

| Opportunity | Solution | Riskiest assumption | Test | Est. cost |
|---|---|---|---|---|
| [need] | [approach] | desirability / viability / feasibility / usability | [experiment] | [agent-turns or $] |

**Recommended next tests (sequenced):**
1. [test] — why it's the cheapest way to kill the biggest unknown
2. [test]
3. [test]

## Multi-agent handoff

- **Opportunities** — delegate discovery to `marketresearcher` (external) + `productanalyst` (internal usage/billing data)
- **Solutions** — PO brainstorms, may ask `researchagent` for prior art / competitor approaches
- **Tests** — one sub-issue per test to `experiment-designer`, which owns the experiment design output

## Anti-patterns

- Outcome is an output ("ship X") → reframe as customer or business outcome
- Opportunities are solutions in disguise ("add a dashboard") → ask "what need would the dashboard serve?"
- Only one solution per opportunity → force at least 3 distinct mechanisms
- Tests that can't kill the assumption → redesign (a test where "inconclusive" is the only outcome is not a test)
