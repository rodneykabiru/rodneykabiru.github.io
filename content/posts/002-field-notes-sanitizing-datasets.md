---
title: "Field Notes: Keeping Secrets Out of Published Logs and Notes"
description: "A lightweight, automated workflow for catching secrets and internal identifiers before they reach a public repo."
date: 2026-12-12T16:00:00Z
draft: false
tags: ["tooling", "privacy", "workflows", "ci"]
categories: ["Methodology"]
---

Publishing real engineering work without leaking client data is mostly a plumbing problem. The trick is to make the safe path the easy path: a check that runs before every commit, not a manual review you promise yourself you'll do.

## Two Rules I Follow

1. **Never hide real text with CSS.** If a secret is in the Markdown or the HTML DOM, someone can copy-paste it or read it in `git log`. A black bar over live text is security theater.
2. **Prefer obviously fake values.** Use reserved documentation ranges (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`), `example.com` addresses, and generic names. They read cleanly and can't be mistaken for production.

## The Pipeline

The check is a small Node script wired into a pre-commit hook. It scans content for a few classes of leaks:

- IP addresses outside the documentation ranges
- Email addresses outside an allowlist (`example.com`, `example.org`, `example.net`, `users.noreply.github.com`)
- Common secret shapes (keys, tokens, private key blocks)
- A list of blocked terms specific to the engagement

A rough shape of the config:

```json
{
  "allowed_ip_prefixes": ["192.0.2.", "198.51.100.", "203.0.113.", "127.0.0.1", "0.0.0.0"],
  "allowed_email_domains": ["example.com", "example.org", "example.net", "users.noreply.github.com"],
  "blocked_terms": ["internal-only-hostname", "customer-codename"]
}
```

The script exits non-zero on any hit, so the commit never lands. CI runs the same command, which means a local bypass still gets caught before deploy:

```bash
node scripts/check-redactions.mjs
```

## Why a Build Gate Beats Review

Manual review catches the obvious. It reliably misses the internal host name buried in a code block, the personal email in a YAML snippet, or the staging hostname tucked into a table. A deterministic check doesn't get tired, and it makes the rule objective: either the content is clean or the build fails.

The one thing it can't do is decide *what* is sensitive in the first place. That still needs a human. But once you've made that call, let the machine enforce it.

## A Small Habit That Helps

When I write up an incident, I start from the real thing in a private notes vault, then port it into the public draft with fake identifiers already in place. Working public-first is how secrets slip in; working private-first makes the clean public version the default.
