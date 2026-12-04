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
