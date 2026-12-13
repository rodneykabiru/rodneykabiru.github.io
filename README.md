# FIELD NOTES // [REDACTED]

A **Hugo + Ananke** GitHub Pages blog platform tailored for publishing engineering articles, postmortems, and field notes with **non-reversible FOIA-style data redaction** and an automated **pre-publish leak checker**.

## Features

- **Ananke Foundation + Classified Dossier Layer**: Built cleanly on `gohugo-theme-ananke` via `layouts/` overrides and `assets/ananke/css/dossier.css`.
- **Dark-First Classified Theme + Light Mode Toggle**: Persisted in `localStorage` with zero-flash initial paint.
- **Zero-Leak Redaction Syntax**:
  - Inline Markdown: `[REDACTED]` or `[REDACTED: CLIENT_ORG]` (automatically rendered as FOIA black bars in prose and code blocks).
  - Shortcodes:
    - `{{< redact label="INTERNAL_IP" width="12ch" >}}`
    - `{{< redact-block title="AUDIT LOG EXCERPT" tag="CREDENTIALS" lines="4" reason="Contains secrets" >}}`
    - `{{< redacted-note title="SANITIZATION NOTICE" >}}...{{< /redacted-note >}}`
- **Pre-Publish Safety Gate**: `scripts/check-redactions.mjs` scans `content/` for leaked emails, non-documentation IPs, secret keys, and custom terms in `redaction.rules.json`. Runs in CI before deployment and via `.githooks/pre-commit`.
- **GitHub Pages CI/CD**: `.github/workflows/hugo.yml` automatically checks redactions, builds with Hugo Extended, and deploys to GitHub Pages.

## Quick Start

1. **Enable the pre-commit redaction hook**:
   ```bash
   npm run hooks:install
   ```
2. **Preview locally**:
   ```bash
   hugo server -D
   ```
3. **Create a new dossier**:
   ```bash
   hugo new content posts/003-my-investigation.md
   ```
4. **Add sensitive terms to block** in `redaction.rules.json` (`blockedTerms`).
5. **Run the redaction safety check manually**:
   ```bash
   npm run check:redactions
   ```

## Deploying to GitHub Pages (Two-Repo Workflow)

- **Private drafts vault:** `rodneykabiru/redacted-blog-drafts` (`../redacted-blog-drafts`) — keep unredacted notes and raw logs here.
- **Public blog repo:** `rodneykabiru/rodneykabiru.github.io` — only push sanitized posts to `content/posts/`.

1. Draft privately in `../redacted-blog-drafts/raw-notes/`.
2. Scrub sensitive identifiers into `[REDACTED: REASON]` or `{{< redact label="LABEL" width="12ch" >}}`, add sensitive keywords to `redaction.rules.json`, and copy the sanitized post into `content/posts/`.
3. Commit and push to `main`:
   ```bash
   git add .
   git commit -m "Publish sanitized dossier"
   git push origin main
   ```
   Both `.githooks/pre-commit` and `.github/workflows/hugo.yml` run `scripts/check-redactions.mjs` automatically before deploying to `https://rodneykabiru.github.io/`.
