# @leadgrep/database

PostgreSQL schema (Drizzle ORM), relations, connection factory, migrations, the repositories implementing
the `@leadgrep/core` ports, and a temporary-database helper for integration tests
(`@leadgrep/database/testing`).

See `docs/database.md` for tables and design decisions.

## Usage

```ts
import { createDatabase, createRepositories, createUnitOfWork } from "@leadgrep/database";

const { db, close } = createDatabase(env.DATABASE_URL);
const repositories = createRepositories(db); // all core ports
const unitOfWork = createUnitOfWork(db); // db.transaction, repositories bound to the transaction
```

## Repository rules

- Every query on workspace data filters by `workspace_id`; a valid id from another workspace behaves as
  "not found" (covered by integration tests).
- Lead inserts use `ON CONFLICT DO NOTHING` on `(project_id, provider, external_id)`.
- Inbox search uses `ILIKE` with `%`, `_` and `\` escaped, so user input matches literally.
- Provider credentials are stored as ciphertext only; encryption happens in `@leadgrep/core`.
- Drizzle helpers (`eq`, `and`, `sql`, …) are re-exported so every package shares one drizzle-orm copy.

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
