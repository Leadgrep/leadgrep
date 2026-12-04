# @leadgrep/worker

Independently deployable background worker (BullMQ).

```bash
pnpm --filter @leadgrep/worker dev     # watch mode (tsx), reads the root .env
pnpm --filter @leadgrep/worker build   # bundle to dist/
pnpm --filter @leadgrep/worker start   # run dist/index.js
```

## What it does today

- Validates its environment (`DATABASE_URL`, `REDIS_URL`, `ENCRYPTION_KEY`, optional
  `WORKER_CONCURRENCY`, `WORKER_HEALTH_PORT`) and exits with variable names only, never values.
- Registers job schedulers: monitor-scheduling tick (60s) and stale-run cleanup (hourly).
- Processes `monitor-scheduling` (`schedule-due-monitors`, `dispatch-monitor-run`) and `maintenance`
  (`fail-stale-runs`). Invalid payloads fail permanently, without retries.
- `GET /health` on `WORKER_HEALTH_PORT` (default 3001): 200 when PostgreSQL and Redis answer, 503 otherwise.
- Graceful shutdown on SIGINT/SIGTERM: active jobs finish, then connections close (forced after 30s).

The provider registry is empty until provider adapters land, so dispatched runs are recorded as
failed with "not available in this installation". Provider search, normalization, scoring and
enrichment processors come in later phases.
