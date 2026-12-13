---
title: "{{ replace .File.ContentBaseName "-" " " | title }}"
date: {{ .Date }}
draft: true
case_id: "CASE-{{ .Date | time.Format "2006" }}-XXX"
clearance: "TLP:CLEAR"
redaction_level: "PARTIAL"
scope: "Sanitized Field Report"
tags: []
categories: []
---

{{</* redacted-note title="SANITIZATION NOTICE" */>}}
Identify what was scrubbed before release (client names, internal hosts, tokens, etc.).
{{</* /redacted-note */>}}

Write your article here. Use `[REDACTED: REASON]` inline or `{{</* redact label="CLIENT_NAME" width="12ch" */>}}` for FOIA bars.
