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

| Command                                                       | Result                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint` / `pnpm typecheck`                                | ✅ 22/22 each                                                                                                                         |
| `pnpm test`                                                   | ✅ 180 unit tests (core 67, providers 21, validation 19, ai 15, security 14, env 11, worker 11, auth 7, types 6, database 5, queue 4) |
| `pnpm test:integration`                                       | ✅ 34 tests; 2 live tests skipped by default                                                                                          |
| `LEADGREP_LIVE_TESTS=1` Hacker News                           | ✅ real API, normalized posts                                                                                                         |
| `LEADGREP_LIVE_TESTS=1` AI scoring (`gemini-3.8-flash`)       | ✅ buyer ≥ 7, unrelated ≤ 2                                                                                                           |
| Worker end to end (test DB + Redis, test provider and scorer) | ✅ tick → dispatch → search → score → 1 lead stored, low-intent post dropped, cursor saved                                            |
| Worker on dev `.env`, live Hacker News + Gemini               | ✅ 40 fetched, 27 dropped as low intent, 13 scored leads, run `succeeded` in 33s (~11k tokens)                                        |
| `pnpm build`                                                  | ✅ 12/12                                                                                                                              |
| Leftover test databases / Redis test prefixes                 | ✅ none                                                                                                                               |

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

## Phase 4: Discovery pipeline (4A complete)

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
  - `abandonRun`: marks a run failed when its job ended without finishing it (worker killed mid-search,
    stalled job); otherwise it stayed `running` until the 6h stale-run cleanup.
- `@leadgrep/providers`: Hacker News adapter (Algolia HN Search, phrase search, no typo tolerance,
  HTML → text, safe URLs, Zod-validated responses), labelled mock provider, `createBuiltinProviderRegistry`.
- `@leadgrep/ai`: Gemini (`generateContent`, `responseJsonSchema`) and OpenAI (Responses API, strict
  schema, `store: false`) clients over plain `fetch`, `AIError`, scoring prompt with prompt-injection
  defences, Zod-validated assessments, `createIntentScorerFromEnv`, `describeAIConfiguration`.
  Gemini 3+ is asked for `thinkingLevel: "low"`; thinking tokens count as output tokens.
- `apps/worker`: `provider-search` processor (final-attempt aware), failure handler that abandons runs
  whose job failed for good (BullMQ `finishedOn` set), built-in providers, AI scorer from env,
  `ENABLE_MOCK_PROVIDER` (refused in production), AI/mock status logged at startup.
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

- **Gemini verified live** with `gemini-3.8-flash`; `gemini-flash-latest` (the default) resolves to it.
  `gemini-2.5-*` models are no longer available to new API users. OpenAI (`gpt-5.4-mini` default) has
  not been run against the live API.
- **Gemini thinking:** with the default (high) thinking level, one 10-post batch used 7.5k thinking tokens
  and took 64s, past the 60s timeout, so the run failed on every attempt. With `thinkingLevel: "low"`,
  batches take 7–11s with no thinking tokens and scores stay sensible.
- Live scoring on the seed monitor ("alternative to", no product description): the one post asking
  whether a tool is a good alternative scored 7; self-promotion, retrospectives and pricing curiosity
  scored 3–5 and were kept (threshold: score < 3 or `irrelevant` is dropped). The inbox can filter by score.
- A failed attempt discards the batches already scored in that attempt; a retry re-scores them.
- Without an AI key, keyword-matching posts are stored unscored (`intent_score` null). Generic keywords
  (like the seed's "alternative to") then produce many low-value leads; AI scoring filters these.
- The dev database was reset to the seeded state after the live runs (0 leads, monitor paused).
- At most 100 posts per provider run; if more arrive between runs, older ones are skipped (the cursor
  moves to the newest post). Shorter polling intervals reduce this.
- `post-normalization`, `intent-scoring` and `lead-enrichment` queues exist but are unused: the pipeline
  runs in one `provider-search` job so nothing is stored until scoring finishes. Re-scoring unscored
  leads (e.g. after adding a key) is a candidate for `intent-scoring`.
- Rejected posts are not stored; the cursor prevents re-fetching them, except within the 15-minute overlap.

## Next step

1. Phase 4B: web app (auth pages, workspace context, REST API on the core services, dashboard, projects,
   monitors, lead inbox, provider settings).
2. Remaining providers: Reddit, X, LinkedIn (Apify), Firecrawl.
