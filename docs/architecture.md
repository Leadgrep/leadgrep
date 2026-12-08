# Architecture

```text
          ┌─────────────┐        ┌──────────────┐
Browser ─▶│  apps/web   │──────▶ │  PostgreSQL  │
          │  (Next.js)  │        └──────────────┘
          └──────┬──────┘               ▲
                 │ enqueue jobs         │
                 ▼                      │
          ┌─────────────┐        ┌──────┴───────┐      ┌────────────────────┐
          │    Redis    │◀──────▶│ apps/worker  │─────▶│ Source providers   │
          │  (BullMQ)   │        │  (BullMQ)    │      │ Hacker News,       │
          └─────────────┘        └──────┬───────┘      │ SocialCrawl (7)    │
                                        │              └────────────────────┘
                                        ▼
                                 AI provider (Gemini / OpenAI, BYOK)
```

- **Scheduling.** The worker checks for due monitors every 60 seconds and queues one
  `provider-search` job per platform of each due monitor ("Run now" and backfills queue the same
  jobs from the web app). Each job is one row in `monitor_runs`.
- **Discovery pipeline** (`createDiscoveryService` in `@leadgrep/core`, one job per monitor run and
  provider): resolve the key → search the provider since the last cursor → tidy and filter
  (excluded keywords, keyword or match-keyword rule, duplicates in the batch) → skip posts already
  stored → AI intent scoring in batches → store leads, advance the cursor and complete the run in one
  transaction. Posts scored below 3 or `irrelevant` are dropped; without an AI key, matching posts are
  stored unscored.
- **Keys.** A search uses the provider's own saved key, else the workspace's shared SocialCrawl key,
  else the server's environment keys. Keys are decrypted only on the server.
- **Reply drafts** run in the web app (`POST …/leads/:id/generate-reply`) with the same AI key rules;
  the draft is stored on the lead for the user to copy, edit and post themselves.

See [package-architecture.md](package-architecture.md) for package boundaries.
