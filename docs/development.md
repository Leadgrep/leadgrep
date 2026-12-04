# Development

## Prerequisites

- Node.js 24+ (`.nvmrc` pins the recommended version)
- pnpm 10 — `corepack enable` picks up the version from `package.json#packageManager`
- Docker — for PostgreSQL and Redis during development

## First run

```bash
cp .env.example .env
# set AUTH_SECRET and ENCRYPTION_KEY, each generated with:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

docker compose -f docker-compose.dev.yml up -d   # PostgreSQL 17 + Redis 7
pnpm install
pnpm build          # shared packages must be built once before db:migrate / db:seed
pnpm db:migrate
pnpm db:seed        # optional: development login, workspace, example project
pnpm dev
```

If PostgreSQL is already installed locally and using port 5432, set `POSTGRES_PORT` in `.env` to a
free port (e.g. `5434`) and use the same port in `DATABASE_URL`. `REDIS_PORT` works the same way.
Check health with `docker compose -f docker-compose.dev.yml ps`.

`pnpm dev` first builds every shared package (`^build`), then runs `next dev` (Turbopack)
for `apps/web`, `tsx watch` for `apps/worker`, and `tsdown --watch` for each package.

## Turborepo vs. Turbopack

- **Turborepo** (`turbo.json`) orchestrates tasks across the monorepo: build order, caching, `dev`, `lint`, `test`.
- **Turbopack** is the Next.js bundler used by `next dev` / `next build` inside `apps/web` (the default in Next.js 16).

## Tooling notes

- **TypeScript 6.0** is used rather than 7.x because typescript-eslint and the Next.js ESLint plugins do not yet support TS 7.
- **ESLint 9** is used because `eslint-config-next`'s plugins (react, import, jsx-a11y) do not yet support ESLint 10.
- Shared tool versions live in the `catalog:` section of `pnpm-workspace.yaml`; packages reference them as `"catalog:"`.
- Shared packages are bundled with **tsdown** to `dist/` (ESM + `.d.ts`).

## Database

```bash
pnpm db:generate   # generate SQL migrations from the Drizzle schema
pnpm db:migrate    # apply migrations
pnpm db:studio     # Drizzle Studio
```

`packages/database/drizzle.config.ts` reads `DATABASE_URL` from the environment or the root `.env`.

### Development seed

`pnpm db:seed` (`apps/web/scripts/seed.ts`) creates, idempotently:

- a login: `dev@example.com` / `leadgrep-dev-password` (override with `SEED_USER_EMAIL` / `SEED_USER_PASSWORD`),
- a **Development** workspace owned by that user,
- an **Example project (seed data)** and a **paused** example monitor.

It never creates leads (leads only come from real discovery) and refuses to run when `NODE_ENV=production`.
Re-running it reuses existing records and never changes an existing user's password.

## Worker

```bash
pnpm --filter @leadgrep/worker dev     # tsx watch, reads the root .env
curl http://127.0.0.1:3001/health      # 200 {"status":"ok","checks":{"database":"ok","redis":"ok"}}
```

The worker registers two BullMQ job schedulers on start (idempotent): a monitor-scheduling tick every 60s
and an hourly stale-run cleanup. It processes the `monitor-scheduling` and `maintenance` queues.
No provider adapters are registered yet, so each due monitor's runs are recorded as failed with
"not available in this installation". Provider adapters and the provider-search, normalization and AI
scoring processors are added in later phases.

## Tests

```bash
pnpm test               # unit tests (no services needed)
pnpm test:integration   # needs Docker PostgreSQL + Redis and the root .env
```

Integration tests create a temporary database per test file (`leadgrep_test_*`, dropped afterwards) and
use random BullMQ prefixes (`leadgrep-test-*`, obliterated afterwards), so they never touch dev data.
