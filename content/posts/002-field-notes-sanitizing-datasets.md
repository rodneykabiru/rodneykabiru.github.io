---
title: "Field Notes: Building a Reproducible Redaction Pipeline for Engineering Logs"
date: 2026-12-12T16:00:00Z
draft: false
case_id: "CASE-2026-019"
clearance: "TLP:CLEAR"
redaction_level: "MINIMAL"
scope: "Data Hygiene / Tooling"
tags: ["tooling", "privacy", "workflows"]
categories: ["Methodology"]
---

Publishing what you actually work on without leaking client secrets requires treating redaction as a **build gate**, not an afterthought.

## Two Rules I Follow

1. **Never hide real text with CSS.** If a secret is in the Markdown or HTML DOM, someone can copy-paste it or read it in `git log`.
2. **Label what was removed.** Writing `[REDACTED: PARTNER_API_HOST]` or using {{< redact label="TENANT_UUID" width="12ch" >}} keeps technical context clear without exposing real targets.

```json
{
  "target": "[REDACTED: TENANT_HOST]",
  "relay": "192.0.2.44",
  "status": "sanitized"
}
```

## Pre-Commit Verification

Before pushing to GitHub Pages, the automated check verifies that no real emails, internal IPs, or `redaction.rules.json` blocked terms slipped into `content/`.
