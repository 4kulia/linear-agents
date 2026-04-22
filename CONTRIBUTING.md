# Contributing

Happy to accept contributions. A few notes to make PRs smooth:

## Before you start

- **Open an issue first** for anything beyond typo fixes or small bug fixes. It's faster than getting a "not going to merge this" comment a week later.
- **Keep PRs narrow.** One change per PR. Mixing a server refactor with a new agent template slows review for both.

## What we merge

- ✅ Bug fixes to `server/` and `scripts/`
- ✅ New generic agent templates (include one example skill and use-case)
- ✅ New shared-context templates under `agents/shared/templates/`
- ✅ Documentation improvements (corrections, clarifications, new guides)
- ✅ Compatibility fixes for new Linear API / webhook changes

## What we won't merge

- ❌ Agent templates tied to a specific closed-source platform without a clear use-case for indie devs
- ❌ Hosted / paid add-ons disguised as free code
- ❌ Features that require cloud infrastructure outside the user's control (we're self-host-first)
- ❌ Refactors without a stated problem they solve

## Code style

- Server: plain JavaScript (no TypeScript build step) to keep deploy-on-VM simple
- 2-space indent, single quotes, semicolons
- No new dependencies without justification in the PR description

## Testing

Tests are minimal right now. For PRs to `server/`:
- Spin up the server locally with a test `.env`
- Use the Linear webhook simulator (or a real OAuth app pointed at ngrok) to verify end-to-end
- Describe what you tested in the PR

For agent templates: no automated tests. Describe how you verified behavior in the PR.

## Release cadence

No fixed cadence. Backwards-incompatible server changes will be flagged in the changelog and tagged `v2.0.0`-style.

## Questions

Open a discussion issue. Tag @4kulia.
