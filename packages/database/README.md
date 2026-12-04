# @leadgrep/database

PostgreSQL schema (Drizzle ORM), relations, connection factory, migrations and a temporary-database helper for integration tests (`@leadgrep/database/testing`).

See `docs/database.md` for tables and design decisions. Repositories are added in Phase 3.

## Usage

```ts
import { createDatabase, leads, eq } from "@leadgrep/database";

const { db } = createDatabase(env.DATABASE_URL);
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
