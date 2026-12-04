# Implementation status

_Last updated: 2026-12-04_

## Step 1: Repository & monorepo foundation (done)

### Completed

- Git repository initialized (`main` branch; **no commits yet**).
- pnpm workspace (`apps/*`, `packages/*`) with a shared version `catalog:` in `pnpm-workspace.yaml`.
- Turborepo pipeline (`turbo.json`): `build`, `dev`, `lint`, `typecheck`, `test`, `clean`, all dependency-ordered.
- `@leadgrep/config`: shared tsconfig presets (`base`, `library`, `node`, `nextjs`) and ESLint flat configs
  (`base`, `library` with a no-Next/React/apps import guard, `next`).
- Ten shared packages scaffolded with the publishable contract (ESM, tsdown → `dist/`, `exports`, own tsconfig,
  ESLint, Vitest smoke test, README): `types`, `validation`, `env`, `security`, `database`, `auth`, `core`,
  `providers`, `ai`, `queue`. Each currently exports only `PACKAGE_NAME`.
- Third-party deps installed where packages own them: zod (validation, env), drizzle-orm + postgres + drizzle-kit
  (database), better-auth (auth), bullmq + ioredis (queue).
- `packages/database/drizzle.config.ts` plus `db:generate` / `db:migrate` / `db:studio` scripts (no schema yet).
- `apps/worker`: pino logger with secret redaction, startup log, graceful SIGINT/SIGTERM shutdown; tsx dev, tsdown build.
- `apps/web`: Next.js 16.4.6 (App Router, `src/`, Turbopack, Tailwind v4 via `@tailwindcss/turbopack`,
  `output: "standalone"`, Cache Components), shadcn/ui initialized (radix-nova, neutral, Lucide, Geist),
  TanStack Query, React Hook Form, `GET /api/health` (dynamic).
- `.env.example` (all spec variables, required/optional annotated), local `.env` with generated secrets (gitignored).
- `docker-compose.dev.yml` (PostgreSQL 17 + Redis 7 with `noeviction`, healthchecks, volumes).
- `.gitignore`, `.gitattributes` (LF), `.dockerignore`, `.editorconfig`, Prettier, `.nvmrc` (26), `LICENSE` (AGPL-3.0, official text).
- Docs: `README.md`, `CONTRIBUTING.md`, `docs/architecture.md`, `docs/package-architecture.md`, `docs/development.md`.

### Validation results (2026-12-02, Windows 11, Node 26.13.1, pnpm 10.34.9)

| Command                                                              | Result                                                                  |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm install`                                                       | ✅ no peer-dependency warnings                                          |
| `pnpm format`                                                        | ✅                                                                      |
| `pnpm lint`                                                          | ✅ 22/22 tasks                                                          |
| `pnpm typecheck`                                                     | ✅ 22/22 tasks                                                          |
| `pnpm test`                                                          | ✅ 11 test files, 11 tests                                              |
| `pnpm build`                                                         | ✅ 12/12 tasks (all `dist/index.js` + `.d.ts`; Next standalone build)   |
| Worker `node dist/index.js`                                          | ✅ starts; SIGTERM handler exits 0                                      |
| `next start` → `/`, `/api/health`                                    | ✅ 200, `{"status":"ok"}`                                               |
| `next dev` (Turbopack) → `/api/health`                               | ✅                                                                      |
| Dist import check (`import("@leadgrep/*")` from worker)              | ✅                                                                      |
| `docker compose -f docker-compose.dev.yml up -d --wait` (2026-12-04) | ✅ Postgres 17.12 + Redis healthy; host connections via `.env` verified |

### Known notes

- **Turborepo cache never hits until the first git commit.** With no `HEAD`, turbo's git hashing fails and
  every task is a cache miss. Resolves itself after the initial commit.
- TypeScript is pinned to 6.0 (typescript-eslint requires `<6.1`); ESLint is pinned to 9 (`eslint-config-next`
  plugins do not support 10, and pnpm reports ESLint 9 as deprecated). Revisit both when the ecosystem catches up.
- `next/font/google` downloads Geist at build time, so Docker builds need network access (or switch to a local font later).
- `apps/web/AGENTS.md` is generated and re-created by `next dev`; keep it committed.
- tsdown `.d.ts` generation takes ~4–5 s per package; enabling `isolatedDeclarations` later would speed it up.

## Phase 2: Shared foundations (done)

### Completed

- `@leadgrep/types`: domain types and enumeration constants (single source of truth for DB enums and Zod),
  including the `SocialProvider` contract, `NormalizedPost`, intent assessment and pagination types.
- `@leadgrep/validation`: Zod 4 schemas for projects, monitors, lead updates, inbox queries, provider
  connections, workspaces and user settings. Update schemas never inject defaults.
- `@leadgrep/env`: separate server / worker / client validation; values never appear in errors; secrets in
  `NEXT_PUBLIC_*` are rejected. New optional vars: `WORKER_CONCURRENCY`, `WORKER_HEALTH_PORT`.
- `@leadgrep/security`: AES-256-GCM credential cipher (random nonce, context-bound AAD, no plaintext
  fallback), HTML-to-text and untrusted-text sanitization, safe external URLs, secret redaction,
  memory and Redis (atomic Lua) rate limiters.
- `@leadgrep/database`: Drizzle schema for all 14 tables (spec tables + Better Auth session/account/
  verification), relations, composite workspace foreign keys, lead dedup unique index, check constraints,
  inbox indexes, `0000_init` migration, `runMigrations()`, `dist/migrate-cli.js`,
  `@leadgrep/database/testing` (temporary migrated databases). Query helpers re-exported.
- `@leadgrep/auth`: Better Auth (email/password, scrypt, UUID ids, `leadgrep.` cookies, endpoint rate
  limits, telemetry off), `SessionProvider` port, role permissions (owner/admin/member),
  `requireWorkspacePermission()` (404 for non-members, 403 for missing permission).
- `@leadgrep/core`: repository / provider / credential / AI / queue / clock / logger ports, domain errors,
  domain events with a fault-isolating composite publisher.
- Shared Vitest preset (`@leadgrep/config/vitest`): `unit` and `integration` projects; integration tests
  load the root `.env`. Root script `pnpm test:integration`.
- Package exports now use the `default` condition (works for both `import` and `require`).
- Docs: `docs/database.md`, `docs/security.md`, package READMEs.

### Validation results (2026-12-04)

| Command                                                 | Result                                                                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                             | ✅ 22/22                                                                                                   |
| `pnpm typecheck`                                        | ✅ 22/22                                                                                                   |
| `pnpm test`                                             | ✅ 67 unit tests (types 6, validation 19, env 10, security 14, database 5, auth 7, core 3, placeholders 3) |
| `pnpm test:integration`                                 | ✅ 17 tests against Docker PostgreSQL 17 / Redis (database 9, auth 6, security 2)                          |
| `pnpm build`                                            | ✅ 12/12                                                                                                   |
| `pnpm db:migrate` on dev database                       | ✅ 14 tables, 1 migration                                                                                  |
| Real `.env` through `parseServerEnv` / `parseWorkerEnv` | ✅                                                                                                         |

### Notes

- **Seed script deferred to Phase 3.** A useful seed (dev user, workspace, example project) needs the
  repositories and auth wiring. It will create clearly labelled development data only, never sample leads.
- `leads.monitor_id` cannot use a composite workspace FK (it must become NULL on monitor deletion);
  core use cases must set it only from a monitor in the same workspace.
- Inbox text search will use `ILIKE` initially; add a full-text (GIN) index if volume requires it.
- Better Auth rate limits use in-memory storage (per web instance).
- Re-scoring of previously _filtered_ posts is only prevented by discovery cursors for now; decide in
  Phase 6 whether to track processed-but-rejected posts.

## Next step: Phase 3 (backend infrastructure)

1. Drizzle repository implementations of the `@leadgrep/core` ports, with workspace-isolation integration tests.
2. Core use cases: projects, monitors (create/update/pause/resume/run), lead inbox, status changes, statistics.
3. Seed script for local development.
4. `@leadgrep/queue`: Redis connection, BullMQ queue definitions, job payload schemas, scheduler.
5. Worker bootstrap: env validation, health endpoint, queue processors wiring, graceful shutdown.
6. `@leadgrep/providers`: contracts re-export, `ProviderRegistry`, error types.
