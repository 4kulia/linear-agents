# Stripe Audit Checklist

**One command. Current MRR, subscription count, failed payments, and at-risk revenue.**

Free skill for Claude Code, Claude Desktop, and any OpenClaw-compatible agent.

---

## What This Does

Installs a Stripe account health check on your agent. Run it any time you want a snapshot of your Stripe account:

- Active subscription count
- Current MRR (calculated from active subscriptions × their prices)
- Past-due invoices and the revenue at risk
- Failed payment rate

One procedure, minimal output, actionable results.

---

## Install

Add `SKILL.md` to your project's `.claude/` directory, or paste the contents into your Claude system prompt.

```bash
curl -O https://raw.githubusercontent.com/themeridianlab/stripe-audit-checklist/main/SKILL.md
```

---

## Prerequisites

A Stripe **restricted key** with read-only access to:
- Subscriptions
- Invoices
- Customers

Never use your full secret key. The skill enforces restricted-key usage and will warn you if you attempt to use `sk_live_` directly.

---

## Usage

Once installed, tell your agent:

> "Run the Stripe audit"

The agent will call the Stripe API (with full pagination and rate limit handling), then output:

```
Stripe Account Health — [date]
Active subscriptions: 47
MRR: $2,318.00
Past-due invoices: 3 ($147.00 at risk)
Failed payment rate: 6.4%
```

---

## License

MIT. Free to use, fork, and extend.
