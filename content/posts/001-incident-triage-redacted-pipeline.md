---
title: "Postmortem: Tracing a p99 Latency Spike to Downstream Lock Contention"
description: "How a retry storm from a partner webhook took our ingestion gateway from 42 ms to 1.8 s — and the two changes that fixed it."
date: 2026-12-10T09:30:00Z
draft: false
tags: ["postmortem", "observability", "distributed-systems", "latency"]
categories: ["Field Reports"]
---

During a routine traffic ramp, tail latency (`p99`) on our ingestion gateway jumped from `42 ms` to `1,840 ms` across the `us-east-1` ↔ `us-west-2` pair. CPU and memory on the edge proxies looked fine the whole time, which is usually a hint that the problem is *waiting*, not *working*.

## Initial Triage

The edge metrics showed healthy headroom on the proxy tier, so we followed the request path inward. A quick worker probe exposed the queue depth climbing in lockstep with latency:

```bash
# Every worker: queue depth and p99 over the last five minutes
curl -sS https://ingest.example.com/healthz \
  -H "Authorization: Bearer $OPS_TOKEN" \
  | jq '.workers[] | {id, queue_depth, p99_ms}'
```

Every worker reported the same shape: `queue_depth` rising, `p99_ms` in the four digits, and almost no CPU burn. That points at a lock, not a loop.

A thread dump confirmed it. Most workers were parked on the same tenant shard, all waiting on the same publish path:

```text
"worker-42" ... waiting on lock <TenantShard id=7>
    at QueueBroker.PublishAsync(...)
    at IngestionPipeline.FlushAsync(...)
    ... waiting 8,412 ms
```

## Root Cause & Fix

1. A partner webhook service started retrying aggressively during the ramp. Their retries all landed on the same tenant shard, and our shared connection pool had no fairness between tenants.
2. Each slow publish held the shard lock longer, which queued more retries, which held the lock longer. A classic positive feedback loop.

We added jittered exponential backoff on the outbound retries and isolated tenant queues so one noisy partner couldn't starve the rest. `p99` fell back under `50 ms` within 12 minutes of rollout and stayed there through the next ramp.

## What I'd Do Differently

- Alert on the **slope** of `queue_depth`, not just the absolute number. Depth looked "fine" right up until it very much didn't.
- Put a per-tenant concurrency cap on the publish path before the next big launch.
- Keep the thread-dump command in the runbook. It answered the question in about thirty seconds.
