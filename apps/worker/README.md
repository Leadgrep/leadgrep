# @leadgrep/worker

Independently deployable background worker. Will run BullMQ processors for
monitor scheduling, provider search, normalization, AI scoring and enrichment.

```bash
pnpm --filter @leadgrep/worker dev     # watch mode (tsx)
pnpm --filter @leadgrep/worker build   # bundle to dist/
pnpm --filter @leadgrep/worker start   # run dist/index.js
```
