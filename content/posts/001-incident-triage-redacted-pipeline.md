---
title: "Postmortem: Tracing Latency Spikes Inside [REDACTED: VENDOR_CLUSTER]"
description: "How we isolated a p99 ingestion spike caused by downstream lock contention, with client and host details redacted."
date: 2026-12-10T09:30:00Z
draft: false
case_id: "CASE-2026-014"
clearance: "TLP:CLEAR"
redaction_level: "MODERATE"
scope: "Distributed Systems / Incident Triage"
tags: ["postmortem", "observability", "redacted-logs"]
categories: ["Field Reports"]
---

{{< redacted-note title="SANITIZATION NOTICE" >}}
Customer identifiers, internal service names, and raw trace IDs from [REDACTED: ENGAGEMENT_CODE] were scrubbed. Latency figures and architectural findings remain intact.
{{< /redacted-note >}}

During a routine traffic ramp for [REDACTED: CLIENT_ORG], tail latency (`p99`) on the ingestion gateway jumped from `42 ms` to `1,840 ms` across `[REDACTED: REGION_PAIR]`.

## Initial Triage

Querying the edge metrics pipeline showed healthy CPU and memory headroom on [REDACTED: EDGE_PROXY], which pointed immediately to downstream lock contention inside {{< redact label="QUEUE_BROKER" width="14ch" >}}.

```bash
# Sanitized diagnostic probe run during triage
curl -sS https://[REDACTED:INTERNAL_GATEWAY]/healthz \
  -H "Authorization: Bearer [REDACTED:OPS_TOKEN]" | jq '.workers[] | {id, queue_depth, p99_ms}'
```

{{< redact-block title="EXCERPT FROM WORKER THREAD DUMP" tag="INTERNAL_STACK_TRACE" lines="4" reason="Contains internal package paths, tenant shard IDs, and partner webhook endpoints." >}}

## Root Cause & Fix

1. A retry storm from [REDACTED: PARTNER_SERVICE] exhausted connection pooling on shard `[REDACTED: SHARD_ID]`.
2. Adding jittered exponential backoff and isolating tenant queues dropped `p99` back under `50 ms` within 12 minutes of rollout.
