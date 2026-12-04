# @leadgrep/core

Framework-agnostic business logic. Currently provides the ports every other layer implements (repositories, provider lookup, credential resolution, intent scoring, reply generation, discovery queue, clock, logger), domain errors, and domain events with a fault-isolating composite publisher.

Use cases (projects, monitors, discovery, lead inbox) are built on these ports in Phase 3.

## Usage

```ts
import { NotFoundError, type LeadRepository, type EventPublisher } from "@leadgrep/core";
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
