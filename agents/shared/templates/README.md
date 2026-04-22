# Shared context templates

These files are **templates**, not the actual shared context. To use them:

1. Copy each `<name>.md` from this directory up one level to `agents/shared/<name>.md`
2. Fill in the bracketed `<placeholder>` values with your product's specifics
3. Agents will read the non-template versions via the paths in each agent's `CLAUDE.md`

The templates cover the minimum context any multi-agent setup needs. You can add more files as needed (brand guidelines, tone-of-voice, glossary, integration catalog, etc.) and reference them from individual agent prompts.

## Why templates, not defaults

If agents shipped with a default `product-overview.md`, it would either describe nothing (unhelpful) or describe some example product (confusing). Making it a blank template forces you to do the 20 minutes of onboarding work that pays off across every agent task.

## Minimum you need filled in for agents to be useful

- `product-overview.md` — all agents read this
- `data-sources.md` — analyst-type agents read this
- `pricing-and-plans.md` — product-owner, analyst, and marketer agents reference this

The rest is optional.
