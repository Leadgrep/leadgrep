# @leadgrep/validation

Zod 4 schemas for every external input: projects, monitors, lead updates and inbox queries, provider connections, workspaces and user settings.

Create schemas apply defaults; update schemas are partial and never inject defaults, so a PATCH cannot reset fields it did not send. Lists are trimmed and de-duplicated, project websites must be http(s) (bare domains get `https://`), provider ids are slug-validated.

## Usage

```ts
import { createMonitorSchema, leadListQuerySchema } from "@leadgrep/validation";

const input = createMonitorSchema.parse(body);
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
