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
- Processes `monitor-scheduling` (`schedule-due-monitors`, `dispatch-monitor-run`), `provider-search`
  (the discovery pipeline: fetch → filter → skip known → AI scoring → store) and `maintenance`
  (`fail-stale-runs`). Invalid payloads fail permanently, without retries. Transient provider/AI errors
  retry with backoff (3 attempts); permanent ones fail the run with a readable message.
- `GET /health` on `WORKER_HEALTH_PORT` (default 3001): 200 when PostgreSQL and Redis answer, 503 otherwise.
- Graceful shutdown on SIGINT/SIGTERM: active jobs finish, then connections close (forced after 30s).

Providers: Hacker News (no key), and LinkedIn, X, Reddit, Threads, Bluesky, Quora and Stack Overflow
with a SocialCrawl key (`SOCIALCRAWL_API_TOKEN`, or a workspace's own key); X and Reddit can also use
TwexAPI or redditapis.com (`TWITTER_API_PROVIDER`, `REDDIT_API_PROVIDER`). The labelled mock is
added with `ENABLE_MOCK_PROVIDER=true` (development only, refused in production). AI scoring uses
the workspace's AI key, else the server's `AI_PROVIDER` key; without either, matching posts are
stored unscored.
