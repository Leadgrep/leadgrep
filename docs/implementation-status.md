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

## Phase 3: Backend infrastructure (done)

### Completed

- `@leadgrep/providers`: `LeadGrepProvider` contract (+ UI metadata), `ProviderRegistry`, typed
  `ProviderError`s (`retryable`, `retryAfterMs`), `fetchJson` (timeouts, abort, status mapping, no body echo).
- `@leadgrep/core`:
  - Domain rules: monitor schedule (due now on create/resume, `nextRunAt = null` when paused, interval
    changes anchored to the last run), lead status changes (any → any, same status is a no-op),
    time-zone aware start of day.
  - Services: workspaces, projects, monitors (create/update/delete/pause/resume/run now/run history),
    lead inbox + history + status change (transaction + `lead_events` + domain event), dashboard statistics,
    provider credentials (encrypt with AAD, validate, disconnect, secret-free summaries), credential
    resolver, scheduling (enqueue due monitors, dispatch one provider-search job per platform, fail stale runs).
  - `@leadgrep/core/testing`: in-memory repositories, unit of work and recording queue.
  - `@leadgrep/validation` now exports `*Input` (Zod input, defaults optional) and `*Data` (parsed) types.
- `@leadgrep/database`: PostgreSQL repositories for every core port, `createRepositories(db)`,
  `createUnitOfWork(db)`. Workspace-scoped queries, batched dedup inserts, literal ILIKE search,
  `NULLS LAST` score sorting, aggregated statistics, credential upsert that resets validation.
- `@leadgrep/queue`: ioredis connection (worker/producer roles), 6 queues under the `leadgrep` prefix,
  default retry/retention options, Zod payload schemas (validated on enqueue and in the worker),
  `createDiscoveryQueue` (per-monitor de-duplication, idempotent provider-search ids),
  `registerJobSchedulers` (60s tick, hourly stale-run cleanup), `createQueueWorker`.
- `apps/worker`: env validation, PostgreSQL + Redis + queues + scheduling service wiring, processors for
  `monitor-scheduling` and `maintenance` (invalid payloads are unrecoverable), `/health` endpoint, graceful
  shutdown with a 30s limit.
- Seed: `pnpm db:seed` (`apps/web/scripts/seed.ts`): dev login, Development workspace, labelled example
  project, paused monitor; no leads; idempotent; refuses `NODE_ENV=production`.
- Docs: `docs/development.md` (seed, worker, tests), package READMEs (core, database, queue, providers, worker).

### Validation results (2026-12-04)

| Command                                          | Result                                                                                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format`                                    | ✅                                                                                                                                  |
| `pnpm lint`                                      | ✅ 22/22                                                                                                                            |
| `pnpm typecheck`                                 | ✅ 22/22                                                                                                                            |
| `pnpm test`                                      | ✅ 126 unit tests (core 41, validation 19, security 14, providers 13, env 10, auth 7, types 6, worker 6, database 5, queue 4, ai 1) |
| `pnpm test:integration`                          | ✅ 34 tests (database 18, auth 6, queue 5, worker 3, security 2)                                                                    |
| `pnpm build`                                     | ✅ 12/12                                                                                                                            |
| Worker `node dist/index.js` with dev `.env`      | ✅ ready; `/health` → 200 `{"status":"ok",…}`                                                                                       |
| Worker with invalid env                          | ✅ exits, names invalid variables only                                                                                              |
| `pnpm db:seed` twice; with `NODE_ENV=production` | ✅ idempotent (1 user/workspace/project/monitor, 0 leads); refused in production                                                    |
| Leftover test databases / Redis test prefixes    | ✅ none                                                                                                                             |

### Notes

- No provider adapters are registered yet: the worker records each dispatched provider run as failed
  ("not available in this installation"). The seed's monitor is paused for this reason.
- `provider-search` jobs have no processor until the discovery pipeline phase. Stale `queued`/`running`
  runs are failed by the hourly maintenance job after 6 hours.
- Env-based provider credentials (`REDDIT_CLIENT_ID`, …) are not yet mapped into `createCredentialResolver`'s
  `fallback`; add the mapping together with each adapter.
- `credentialAad` (core) and `credentialContext` (security) produce the same string; keep them in sync.
- Monitor de-duplication lasts until the pending dispatch job completes or fails (no TTL).
- `failStale` and `findDue` are deliberately system-wide (maintenance/scheduler only).

## Phase 4: Discovery pipeline (in progress — validation below)

### Completed

- `@leadgrep/core`:
  - Boolean query language for monitors (`AND`/`OR`/`NOT`/`-`, quoted phrases, parentheses, implicit AND),
    validated on monitor create/update; providers receive its positive terms.
  - Post filter: tidy/truncate, in-batch duplicates, excluded keywords (monitor + project), boolean query
    or (without one) a literal keyword phrase match.
  - `createDiscoveryService.runProviderSearch`: fetch since the cursor (72h lookback on the first run,
    15 min overlap after) → filter → skip leads already stored → AI scoring in batches of 10 → drop
    score < 3 / `irrelevant` → store leads + advance cursor + complete the run in one transaction →
    `leads.discovered` / `monitor_run.finished` events. Transient errors retry; permanent errors and the
    last attempt fail the run with a safe message. Run metadata records rejection counts and AI token usage.
- `@leadgrep/providers`: Hacker News adapter (Algolia HN Search, phrase search, no typo tolerance,
  HTML → text, safe URLs, Zod-validated responses), labelled mock provider, `createBuiltinProviderRegistry`.
- `@leadgrep/ai`: Gemini (`generateContent`, `responseJsonSchema`) and OpenAI (Responses API, strict
  schema, `store: false`) clients over plain `fetch`, `AIError`, scoring prompt with prompt-injection
  defences, Zod-validated assessments, `createIntentScorerFromEnv`, `describeAIConfiguration`.
- `apps/worker`: `provider-search` processor (final-attempt aware), built-in providers, AI scorer from
  env, `ENABLE_MOCK_PROVIDER` (refused in production), AI/mock status logged at startup.
- `@leadgrep/env`: `ENABLE_MOCK_PROVIDER` (worker), `booleanFlag` helper.
- Docs: `docs/security.md` (AI scoring and prompt injection), `docs/development.md`, READMEs (ai, providers, worker).

### Validation results (2026-12-04)

| Command                                                       | Result                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint` / `pnpm typecheck`                                | ✅ 22/22 each                                                                                                                         |
| `pnpm test`                                                   | ✅ 177 unit tests (core 66, providers 21, validation 19, ai 14, security 14, env 11, worker 10, auth 7, types 6, database 5, queue 4) |
| `pnpm test:integration`                                       | ✅ 34 tests; 2 live tests skipped by default                                                                                          |
| `LEADGREP_LIVE_TESTS=1` Hacker News                           | ✅ real API, normalized posts                                                                                                         |
| `LEADGREP_LIVE_TESTS=1` AI scoring                            | ⏸ skipped: no `GEMINI_API_KEY` / `OPENAI_API_KEY` set                                                                                 |
| Worker end to end (test DB + Redis, test provider and scorer) | ✅ tick → dispatch → search → score → 1 lead stored, low-intent post dropped, cursor saved                                            |
| Worker on dev `.env` with live Hacker News                    | ✅ 43 fetched, 42 leads (unscored), run `succeeded`                                                                                   |
| `pnpm build`                                                  | ✅ 12/12                                                                                                                              |
| Leftover test databases / Redis test prefixes                 | ✅ none                                                                                                                               |

### Notes

- **AI scoring has not been run against a real model yet** (no key in the local `.env`). Request and
  response shapes are covered by mocked tests; `LEADGREP_LIVE_TESTS=1 pnpm test:integration` runs the
  live check once `GEMINI_API_KEY` or `OPENAI_API_KEY` is set. Default model ids could not be verified
  against provider docs: if a default is rejected, set `AI_MODEL`.
- Without an AI key, keyword-matching posts are stored unscored (`intent_score` null). Generic keywords
  (like the seed's "alternative to") then produce many low-value leads; AI scoring filters these.
- Live check on the dev database with real Hacker News: scheduler → dispatch → provider search stored 42
  leads (43 fetched, 1 rejected) for the seed monitor. The dev database was reset to the seeded state afterwards.
- At most 100 posts per provider run; if more arrive between runs, older ones are skipped (the cursor
  moves to the newest post). Shorter polling intervals reduce this.
- `post-normalization`, `intent-scoring` and `lead-enrichment` queues exist but are unused: the pipeline
  runs in one `provider-search` job so nothing is stored until scoring finishes. Re-scoring unscored
  leads (e.g. after adding a key) is a candidate for `intent-scoring`.
- Rejected posts are not stored; the cursor prevents re-fetching them, except within the 15-minute overlap.

## Next step

1. Add an AI key and run `LEADGREP_LIVE_TESTS=1 pnpm test:integration` to verify live scoring.
2. Phase 4B: web app (auth pages, workspace context, REST API on the core services, dashboard, projects,
   monitors, lead inbox, provider settings).
3. Remaining providers: Reddit, X, LinkedIn (Apify), Firecrawl.
