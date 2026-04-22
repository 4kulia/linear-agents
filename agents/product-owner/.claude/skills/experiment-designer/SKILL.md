---
name: experiment-designer
description: 'Design product experiments — pricing, features, operations, pilots. Use when: experiment design, pricing experiment, feature beta, pilot program, A/B test.'
---

# Experiment Designer

Design product experiments beyond simple A/B tests — pricing changes, feature rollouts, pilots.

## Context

Read shared knowledge base:
- `../../shared/product-overview.md` — current features, metrics
- `../../shared/pricing-and-plans.md` — current pricing structure
- `../../shared/integrations.md` — integration capabilities

## Process

1. Read task description for experiment question
2. Read shared context for product state
3. Define clear learning goal (not just "will it work?")
4. Select experiment type:
   - **A/B test** — randomized split, measurable metric
   - **Beta program** — invite group, qualitative + quantitative
   - **Cohort rollout** — phased release by segment
   - **Pilot** — single customer or small group, high-touch
   - **Fake door** — measure interest before building
5. Design experiment: participants, treatment, control, duration
6. Define metrics: primary, secondary, guardrails
7. Create decision framework: what to do for each outcome
8. Post experiment plan as Linear comment

## Output Format

**Learning Goal:** [One clear question]

**Experiment Type:** [A/B / Beta / Cohort / Pilot / Fake door]

**Design:**
| Element | Details |
|---|---|
| Participants | [who, how many, how selected] |
| Treatment | [what changes] |
| Control | [baseline] |
| Duration | [how long, why] |
| Sample size | [if applicable, power analysis] |

**Metrics:**
| Type | Metric | Baseline | Target | Source |
|---|---|---|---|---|
| Primary | [metric] | [current] | [target] | [billing DB/GA4/etc] |
| Secondary | [metric] | | | |
| Guardrail | [metric] | [floor] | | |

**Decision Framework:**
| Outcome | Action |
|---|---|
| Primary metric improves significantly | Ship to all |
| No significant change | Dig deeper / extend |
| Guardrail metric degrades | Stop immediately |

**Risks & Mitigations:**
- [risk] → [mitigation]

**Timeline:**
- Week 1: [setup]
- Week 2-N: [run]
- Week N+1: [analyze and decide]
