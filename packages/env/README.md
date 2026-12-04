# @leadgrep/env

Validated environment configuration with separate schemas for the web server (`parseServerEnv`), the worker (`parseWorkerEnv`) and the browser (`parseClientEnv`).

Empty `KEY=` values count as unset. Errors list every invalid variable without printing values. Startup fails if a secret is exposed through `NEXT_PUBLIC_`.

## Usage

```ts
import { getServerEnv } from "@leadgrep/env";

const env = getServerEnv(); // parsed once from process.env
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
