# @leadgrep/queue

BullMQ queue definitions, job payload schemas, de-duplication and job schedulers. It implements the
`DiscoveryQueue` port from `@leadgrep/core`. Processors live in `apps/worker`.

## Queues

All keys use the `leadgrep` prefix. In use: `monitor-scheduling`, `provider-search` (the whole
discovery pipeline, scoring included) and `maintenance`. `post-normalization`, `intent-scoring` and
`lead-enrichment` are defined for later splitting of the pipeline; nothing uses them yet.

Defaults for every job: 3 attempts, exponential backoff from 5s, completed jobs kept 1 day (max 1,000),
failed jobs 7 days (max 5,000).

## Usage

```ts
import {
  createDiscoveryQueue,
  createQueues,
  createRedisConnection,
  registerJobSchedulers,
} from "@leadgrep/queue";

const redis = createRedisConnection(env.REDIS_URL, { role: "producer" }); // web: fail fast
const queues = createQueues(redis);
const discovery = createDiscoveryQueue(queues);
await discovery.enqueueMonitorRun({ workspaceId, monitorId, trigger: "manual" });
```

- **De-duplication:** at most one pending `dispatch-monitor-run` per monitor (`monitor-run-<id>`), until
  that job completes or fails. `enqueueMonitorRun` reports `deduplicated: true` with the existing job id.
- **Idempotent provider searches:** job id `provider-search-<runId>`.
- **Payloads** are validated with Zod on enqueue and again in the worker (`parseJobPayload`).
- **Schedulers:** `registerJobSchedulers` upserts a 60s monitor tick and an hourly stale-run cleanup;
  safe to call on every worker start.
- Ids never contain `:` (BullMQ's key separator).

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
