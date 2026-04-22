---
name: value-proposition-canvas
description: 'Create Value Proposition Canvas mapping customer needs to product value. Use when: value proposition, value prop, customer jobs, jobs pains gains, product-market fit.'
---

# Value Proposition Canvas

Map customer needs to [Company]'s value using Strategyzer's framework.

## Context

Read shared knowledge base:
- `../../shared/product-overview.md` — features, value prop
- `../../shared/data-sources.md` — data sources / integrations (if available)
- `../../shared/pricing-and-plans.md` — plans and pricing
- `../../shared/integrations.md` — integration methods

## Process

1. Read task description for target customer segment
2. Read shared context for product understanding
3. Map Customer Profile: jobs (functional, social, emotional), pains (ranked by severity), gains (ranked by desirability)
4. Map Value Map: products/services, pain relievers, gain creators
5. Analyze fit: strong fits, gaps, over-delivery
6. Calculate fit score
7. Recommend feature prioritization
8. Post canvas as Linear comment

## Output Format

**Customer Profile:**
| Job | Type | Importance |
|---|---|---|
| [job] | functional/social/emotional | critical/important/nice |

| Pain | Severity | Current Workaround |
|---|---|---|
| [pain] | extreme/high/moderate | [workaround] |

| Gain | Desirability | Evidence |
|---|---|---|
| [gain] | required/expected/desired/unexpected | [source] |

**Value Map:**
| Pain Reliever | Addresses Pain | Relief Level |
|---|---|---|
| [[Company] feature] | [pain] | full/partial/minimal |

| Gain Creator | Addresses Gain | Creation Level |
|---|---|---|
| [[Company] feature] | [gain] | full/partial/minimal |

**Fit Analysis:**
- Strong fits (pain+reliever matched)
- Gaps (unaddressed pains/gains)
- Over-delivery (features without matching needs)
- Fit score: X/10

**Strategic Implications:**
- What to double down on
- What to build next
- What to stop/reduce
