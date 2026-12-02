# Architecture

> Overview only; expanded as each layer is implemented.

```text
          ┌─────────────┐        ┌──────────────┐
Browser ─▶│  apps/web   │──────▶ │  PostgreSQL  │
          │  (Next.js)  │        └──────────────┘
          └──────┬──────┘               ▲
                 │ enqueue jobs         │
                 ▼                      │
          ┌─────────────┐        ┌──────┴───────┐      ┌───────────────────┐
          │    Redis    │◀──────▶│ apps/worker  │─────▶│ Source providers  │
          │  (BullMQ)   │        │  (BullMQ)    │      │ HN, Reddit, X, …  │
          └─────────────┘        └──────┬───────┘      └───────────────────┘
                                        ▼
                                 AI provider (Gemini / OpenAI, BYOK)
```

Discovery pipeline (worker): schedule monitor → provider search → normalize → deduplicate →
pre-filter → AI intent scoring → save qualified leads → optional enrichment → record monitor run.

See [package-architecture.md](package-architecture.md) for package boundaries.
