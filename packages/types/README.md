# @leadgrep/types

Shared domain types and enumerations: projects, monitors, leads, providers (including the `SocialProvider` contract and `NormalizedPost`), AI intent results and workspaces.

Enumeration constants (`LEAD_STATUSES`, `INTENT_CATEGORIES`, `WORKSPACE_ROLES`, …) are the single source of truth: the database enums and Zod schemas are generated from them.

## Usage

```ts
import { LEAD_STATUSES, type Lead, type SocialProvider } from "@leadgrep/types";
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
