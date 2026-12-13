---
title: "Redaction Policy & Publishing Protocol"
description: "How sensitive data is scrubbed, verified, and rendered before anything reaches GitHub Pages."
case_id: "POLICY-001"
clearance: "TLP:CLEAR"
redaction_level: "POLICY"
scope: "Publication Governance"
---

{{< redacted-note title="ZERO-LEAK GUARANTEE" >}}
Redactions on this site are **non-reversible**. Nothing hidden behind a FOIA black bar exists in the HTML source, Markdown repository, or Git history.
{{< /redacted-note >}}

## What Gets Redacted

Before an article is committed or deployed, the following classes of operational data are replaced with labeled placeholders:

- **Entity & Client Identifiers** — replaced with `{{</* redact label="CLIENT_ORG" width="12ch" */>}}` or `[REDACTED: CLIENT_ORG]`.
- **Network & Host Artifacts** — internal hostnames, RFC 1918 addresses, and routing tables are scrubbed.
- **Credentials & Tokens** — API keys, private keys, and session tokens are stripped and verified by the pre-publish scanner.
- **Log Excerpts** — multi-line sensitive payloads are omitted using `redact-block` containers with a stated reason.

## Automated Pre-Publish Guard

Every commit (via `.githooks/pre-commit`) and every GitHub Actions build runs `scripts/check-redactions.mjs` against `content/` to block accidental leaks of:

1. Private or non-documentation IPv4 addresses
2. Non-allowlisted email addresses
3. Common API token and private key patterns
4. Custom sensitive terms defined in `redaction.rules.json`
