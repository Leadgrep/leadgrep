# Implementation status

_Last updated: 2026-12-08_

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

## Phase 4B: Web application (done)

Covers spec **Phase 7** (web application), brought forward as a vertical slice after the discovery
pipeline (spec Phases 4–6, Hacker News only). **Not included from spec Phase 7: AI reply generation**
(added later, see "Spec Phase 7: AI reply drafts" below).
Also not included: remaining providers (spec Phase 4), Docker (spec Phase 8), CI (spec Phase 9).

### Completed

- `@leadgrep/auth`: browser entry `@leadgrep/auth/client` (sign-up/in/out) and `@leadgrep/auth/cookies`
  (optimistic session-cookie check for the proxy).
- `@leadgrep/env`: `ENABLE_MOCK_PROVIDER` on the web server too (refused in production).
- `@leadgrep/database`: migration code moved to the `@leadgrep/database/migrate` subpath, so apps that
  only query the database don't bundle it (it made Turbopack trace the whole repository).
- `apps/web` server: composition root (`src/server/container.ts`, `runtime.ts`), JSON logger, data access
  for pages (`src/server/session.ts`), API helpers (`src/server/api/handler.ts`: session, workspace
  permission, same-origin check for writes, per-user write rate limit, JSON body limit, UUID path ids;
  `errors.ts`: one error format `{ error: { code, message, fields } }`).
- REST API under `/api/v1` (Better Auth at `/api/auth`): me, system (AI status), workspaces, stats,
  projects, monitors (+ pause/resume/run/runs), leads (+ status, events), providers (+ credentials, validate).
  Listed in `apps/web/README.md`.
- Pages: landing, sign-in/up (safe `?next=` redirects), onboarding (workspace → project → monitor),
  workspace shell (sidebar, workspace switcher, sign-out, collapsible menu on small screens), overview
  (getting-started checklist, stats, score distribution, pipeline, recent runs), lead inbox (filters,
  sort, pagination), lead detail (status changes, history, plain-text content), projects
  (list/create/edit/delete), monitors (list/create/edit/pause/resume/run now/delete, run history that
  refreshes while a run is active), provider settings (write-only encrypted credentials, validation),
  workspace settings (name, AI status).
- `src/proxy.ts`: redirects visitors without a session cookie to sign-in (not an authorization check).
- Docs: `apps/web/README.md`, `docs/security.md` (API CSRF/origin, rate limit, error handling),
  `docs/development.md` (web app, tests).
- Removed unused dependencies from `apps/web`: `@tanstack/react-query`, `react-hook-form`,
  `@hookform/resolvers`.

### Validation results (2026-12-05)

| Check                                              | Result                                                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check` | ✅ clean                                                                                                                                                                        |
| `pnpm test`                                        | ✅ 188 unit tests (web 7, auth 8, others unchanged)                                                                                                                             |
| `pnpm test:integration`                            | ✅ 51 (web API 17); live AI/provider tests skipped without `LEADGREP_LIVE_TESTS`                                                                                                |
| `pnpm build`                                       | ✅ no warnings; 23 routes, proxy                                                                                                                                                |
| Dev server, signed in as the seed user             | ✅ all workspace pages 200; non-member workspace 404; signed-out redirect to sign-in                                                                                            |
| End to end through the API + worker                | ✅ new workspace → project → monitor → run now: 40 posts fetched, 4 leads scored by Gemini in 27 s; inbox, lead detail, monitor history and settings pages show the stored data |

The end-to-end checks used temporary workspaces, deleted afterwards.

Browser walkthrough in Chrome (2026-12-05): sign-in redirect and sign-in, workspace switcher → onboarding
(workspace → project → monitor), server-side field error for an invalid boolean query, Run now with the
run history refreshing itself to "Succeeded" (40 fetched, 2 leads), lead inbox, lead detail with a status
change recorded in the history, provider and workspace settings, sign-out and the signed-out redirect,
and the small-screen menu (in a 400 px frame). No console errors. Two bugs found and fixed:

- Duplicate element ids: Next.js keeps recently visited pages mounted (hidden), so two forms with fixed
  ids such as `name` were in the document at once and labels could point at the hidden one. Form fields
  now get per-instance ids from `useFieldIds()` (`src/hooks/use-field-ids.ts`, built on `useId`).
- The small-screen menu stayed open after following a link; it now closes.

### Notes

- Next.js 16 Cache Components: pages that read the session or database sit behind `loading.tsx` (every
  workspace segment) or `<Suspense>`, so navigations stay instant. API handlers call `connection()` so
  they are never prerendered at build time (the API integration tests stub it).
- `next dev` uses port 3000; if it is taken, set `APP_URL` to the port Next picks, otherwise API writes
  are refused as cross-origin.

## Phase 8: Deployment (done)

Spec **Phase 8**: Dockerfiles and production compose.

### Completed

- `apps/web/Dockerfile`: multi-stage (`turbo prune` → pnpm install with a cache mount → `next build`
  standalone), runs `node apps/web/server.js` as `node` on `node:26-alpine`, health check on `/api/health`.
- `apps/worker/Dockerfile`: same pruning, then `pnpm deploy --prod --legacy` for a production-only
  folder; health check on `/health`. The image also runs migrations (`migrate-cli.js`).
- `docker-compose.yml`: `postgres`, `redis` (not published on the host), one-off `migrate`, then `web`
  and `worker`. Required secrets (`POSTGRES_PASSWORD`, `AUTH_SECRET`, `ENCRYPTION_KEY`) fail fast when
  missing; `pull_policy: build` so the app images are never pulled from a registry by name.
- `.env.example`: `POSTGRES_PASSWORD`, `WEB_PORT`. `.dockerignore` extended.
- Docs: `docs/deployment.md` (configuration, HTTPS/`APP_URL`, upgrades, backups, health checks); README
  self-hosting section, status and local setup steps corrected.
- `pnpm dev` fixes found on the way: Turborepo `concurrency` 20 (12 persistent dev tasks), package
  watchers use `tsdown --watch --no-clean` so they don't delete `dist` while the apps load it.

### Bugs found by the Docker build

- `/onboarding` failed to prerender without environment variables: `getSession` read the server
  environment before `headers()`. Local builds only passed because the root `.env` was present.
- `/w` redirected to `http://0.0.0.0:3000/...` (the container's bind address): it now sends a relative
  `Location`.

### Validation results (2026-12-05)

| Check                                                               | Result                                                                                           |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Image builds without `.env` or secrets                              | ✅ web 323 MB, worker 309 MB (no dev dependencies in the worker image)                           |
| `docker compose up` (fresh volumes)                                 | ✅ migrate exits 0 (218 ms), web and worker healthy, worker health reports database and Redis ok |
| End to end in containers                                            | ✅ sign up → workspace → project → monitor → run now: 36 posts fetched, 3 leads scored by Gemini |
| Re-running `up`                                                     | ✅ migrations are a no-op (43 ms)                                                                |
| `docker compose stop worker`                                        | ✅ graceful ("waiting for active jobs" → stopped)                                                |
| Missing `POSTGRES_PASSWORD`                                         | ✅ compose refuses to start with a clear message                                                 |
| lint, typecheck, format, unit tests, web + worker integration tests | ✅                                                                                               |

The test stack ran as a separate compose project and was removed with its volumes afterwards.

## Phase 9, part 1: Continuous integration (done)

The CI part of spec **Phase 9** ("Quality and documentation"), done before spec Phases 4 (remaining
providers) and 7 (reply generation) so that those are built with CI in place. The rest of spec Phase
9 (README, architecture, self-hosting and provider documentation review) is still open.

### Completed

- `.github/workflows/ci.yml`, three jobs on pushes to `main` and pull requests:
  - `check`: format check, build, lint, typecheck, unit tests; Node 26 and Node 24.
  - `integration`: `pnpm test:integration` with PostgreSQL 17 and Redis 7 service containers and
    secrets generated per run (masked).
  - `docker`: builds both images with the GitHub Actions layer cache, then runs the Compose smoke test.
- `infra/scripts/docker-smoke-test.sh`: starts `docker-compose.yml` from the built images as a
  separate project with generated secrets, checks `migrate` exit code, web and worker health, `/`,
  `/sign-in`, `/sign-up`, the relative `/w` redirect, and sign-up → `/api/v1/me`; prints logs on
  failure and always removes containers and volumes.
- `LEADGREP_REQUIRE_SERVICES=1` (shared Vitest config): a missing `DATABASE_URL`, `REDIS_URL` or
  `ENCRYPTION_KEY` fails the integration run instead of silently skipping every test. Added to the
  `test:integration` env in `turbo.json` (strict env mode would otherwise filter it out).
- Least-privilege workflow (`contents: read`, no repository secrets, `persist-credentials: false`),
  actions pinned to commit SHAs, `.github/dependabot.yml` for weekly action updates, concurrency
  cancels superseded runs.
- Docs: CI section in `docs/development.md`, README badge, CONTRIBUTING checklist.

### Validation results (2026-12-06, local; GitHub Actions not yet run)

| Check                                                                     | Result                                                               |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `check` job commands without `.env`                                       | ✅ format check; 48 turbo tasks (build, lint, typecheck, unit tests) |
| `integration` job commands without `.env`, env vars only                  | ✅ 22 tasks, 51 tests passed; only the 2 opt-in live tests skipped   |
| `LEADGREP_REQUIRE_SERVICES=1` with `REDIS_URL` empty                      | ✅ fails with a clear startup error                                  |
| Smoke test against the Phase 8 images                                     | ✅ passed in 21 s; containers and volumes removed afterwards         |
| Smoke test with the web image missing                                     | ✅ exits 1, prints service logs, cleans up                           |
| Workflow YAML parses; pinned SHAs resolved from the actions' release tags | ✅                                                                   |

### Notes

- Not verifiable locally: the Node 24 leg, the GitHub Actions cache, and the runners themselves. The
  first run on GitHub is the real check.
- The live tests need API keys and the network; they stay manual (`LEADGREP_LIVE_TESTS=1`).

## Spec Phase 7: AI reply drafts (done)

The last missing part of spec Phase 7 ("AI reply generation", "copy generated reply"; acceptance
criterion 23).

### Completed

- `@leadgrep/ai`: `createReplyGenerator` / `createReplyGeneratorFromEnv`, prompt in
  `src/replies/prompt.ts` (help first, at most one product mention with a first-person disclosure,
  only facts from the project, at most one link, the post's language, per-platform style), Zod
  validation (`parseReply`: non-empty, ≤ 2,000 characters, normalized whitespace). The shared client
  gained an optional `temperature` (Gemini: 0.7 for replies so redrafts differ; scoring stays 0.2).
- `@leadgrep/core`: `ReplyGenerator` port now takes `ReplyContext` (provider, title or thread title,
  content, problem and fit summaries) and returns `{ reply, model, usage }`;
  `LeadService.generateReply` stores the draft and a `reply_generated` event (with the model) in one
  transaction, logs token usage and publishes `lead.reply_generated`. `canGenerateReplies` tells the UI
  whether a key is configured.
- `apps/web`: `POST /api/v1/workspaces/:id/leads/:leadId/generate-reply` (`leads:write`, 503
  `ai_not_configured` without a key, separate limit of 10 drafts per minute per user, 45 s AI
  timeout). `AIError` now maps to `ai_<kind>` responses (502/503/429 with `retry-after`) instead of a
  generic 500.
- UI: "Suggested reply" card on the lead page (draft, redraft, copy; spinner and screen-reader status;
  if the clipboard is unavailable or does not answer within 3 s, the reply is selected and the user is
  told to press Ctrl+C). History shows "Reply drafted". The inbox marks leads with a draft. The intent
  card now also shows the problem and "why it fits" summaries.
- Docs: `docs/security.md` (reply drafts, AI rate limit), `packages/ai/README.md`,
  `apps/web/README.md` API table, README status.

### Validation results (2026-12-06)

| Check                                             | Result                                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint (0 warnings), typecheck, build       | ✅                                                                                                                                     |
| Unit tests                                        | ✅ 201 (new: prompt, parsing, generator, Gemini temperature, core use case, AI error mapping)                                          |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ 55 (new web API tests: 503 without a key, stored draft and history event, AI error mapping, per-user limit, other workspace 404)    |
| Live test against Gemini (`gemini-3.8-flash`)     | ✅ ~2.3 s; helpful answer first, "Full disclosure: I work on Pipeline CRM", one link; an instruction injected in the post was ignored  |
| Browser, dev server, seed user                    | ✅ Draft reply → spinner → draft shown, "Reply drafted" in history and in the inbox; copy fallback selects the text and shows the hint |

### Notes

- The successful clipboard path ("Copied") could not be observed: in the automated Chrome,
  `navigator.clipboard.writeText` never settles. That is why the 3 s timeout and fallback exist.
- With the generic seed project, the model correctly answered without mentioning the product, since
  it did not fit the post.
- Dev server: a dev server killed earlier left `apps/web/.next/dev` in a state that made pages reload
  in a loop (`[Fast Refresh] rebuilding`). Deleting `apps/web/.next/dev` fixed it.
- AI keys were deployment-wide only at this point; per-workspace keys followed (next section).

## Per-workspace AI keys (done)

Spec section 5, "Allow users to provide their own AI API keys", and acceptance criterion 8 ("Configure
their AI API key"). Part of spec Phase 7 (web application: settings).

### Completed

- Database: table `workspace_ai_settings` (one row per workspace: provider, optional model, encrypted
  key, `verified_at`), migration `0001_workspace_ai_settings`, repository with find/upsert/delete.
- `@leadgrep/core`: ports `AIServiceFactory` (build services for a key, verify a key, default model)
  and `AIResolver` (which AI a workspace uses). `createWorkspaceAIService`: `saveKey` validates
  (Zod), verifies with the provider, encrypts (AES-256-GCM, AAD bound to the workspace) and stores;
  `removeKey`; `getSummary` (never the key); `resolver` uses the workspace's key, else the server's.
  An undecryptable key fails clearly instead of silently using the server's key. Discovery and reply
  drafting now take the resolver; run metadata and `reply_generated` events record `keySource`
  (`workspace` / `server`). Verification errors on an unknown model (HTTP 404) are shown on the model
  field, others on the key field.
- `@leadgrep/ai`: `createAIServiceFactory` (`create`, `verify` with one minimal structured request,
  `defaultModel`) and `createServerAIServices(env, factory)`. The authentication error text no longer
  says to check the worker environment.
- Worker: builds the resolver from the database and the optional server key; new `aiFactory` option
  for tests; startup log says when there is no server key (only workspaces with their own key get
  scores).
- Web: `GET/PUT/DELETE /api/v1/workspaces/:id/ai` (read: `workspace:read`; change:
  `providers:manage`; verification shares the AI rate limit). Settings "AI" card: active key (this
  workspace's or the server's), provider, model, last check; form for owners and admins (provider,
  write-only key, optional model with the default as placeholder; replace and remove). Lead page and
  overview checklist use the workspace's status; the "no AI" hint links to Settings.
- Bug fix (existing, found in the browser): Next.js loads `@leadgrep/*` separately for pages and route
  handlers, and the shared server container can come from either, so `instanceof` checks on errors
  failed and domain, auth and AI errors could become 500s in the running app (tests have one module
  graph and passed). `DomainError`, `AIError`, `AuthenticationError` and `AuthorizationError` now
  carry a `Symbol.for` brand, and `isDomainError` / `isAIError` / `isAuthenticationError` /
  `isAuthorizationError` check it. Regression test loads a second copy of the packages.
- Docs: `docs/security.md` (workspace AI keys), `docs/database.md`, `docs/deployment.md`,
  `.env.example` (server key now optional), `apps/web/README.md`, `packages/ai/README.md`,
  `docs/development.md` (reload loop caused by a log file inside `apps/web`).

### Validation results (2026-12-06)

| Check                                             | Result                                                                                                                                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint (0 warnings), typecheck, build       | ✅                                                                                                                                                                                                    |
| Unit tests                                        | ✅ 215 (new: workspace AI service, AI factory, validation schema, errors from a second package copy)                                                                                                  |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ 59 (new: repository; worker scores leads with a workspace key decrypted from PostgreSQL and no server key; API save/verify/draft/remove, rejected key not stored, member 403, other workspace 404) |
| Live tests against Gemini                         | ✅ real key verifies; a made-up key and an unknown model are rejected with clear messages                                                                                                             |
| Migration on the dev database                     | ✅ `pnpm db:migrate`                                                                                                                                                                                  |
| Browser, dev server, seed user                    | ✅ Settings shows "Server key" (Gemini, `gemini-3.8-flash`); a made-up key shows Gemini's message under the API key field (422), is not stored and is not in the logs                                 |

### Notes

- Saving a real key through the browser was not tried (it would mean typing a real key into the
  form); the success path is covered by the API integration test and the live `verify` test.
- `createIntentScorerFromEnv` and `createReplyGeneratorFromEnv` stay exported (used by the live tests).

## Spec Phase 4: X provider via twitterapi.io (done)

### Completed

- `@leadgrep/providers`: `createXProvider` (id `x`, availability `experimental`), built only on
  endpoints from the official docs: `GET /twitter/tweet/advanced_search` and `GET /oapi/my/info` (key
  check), `x-api-key` header. Keywords are combined into `OR` queries with exclusions and
  `since_time`, split at 512 characters; query syntax is stripped from user input. Up to 5 pages per
  query and run. Retweets skipped, `t.co` links expanded, X's date format parsed, safe `x.com` links
  built from validated handles. 503s (frequent, not charged) and 429s (free tier: one request per 5 s)
  are retried 4 times, 5.5 s apart; 401/403, 402 (out of credits) and 400 get clear messages.
- `createServerProviderCredentials(env)`: `TWITTER_API_KEY` from `.env` is used by every workspace
  without its own key (worker `fallback`). The providers API reports `serverConfigured` (never the
  key); the Providers page shows "Server key", and the monitor form lets X be selected.
- Web: sources are shown by display name ("X (Twitter)") instead of ids in the inbox, lead page and
  run tables; landing page and README list X as live.
- Build fix: `apps/web/turbo.json` makes the web build wait for its typecheck. `next build` and
  `next typegen` both write `.next/types`, and running them in parallel (as `turbo run build
typecheck` does, including in CI) failed at random with "Cannot find module './routes.js'".

### Validation results (2026-12-06)

| Check                                             | Result                                                                                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint (0 warnings), typecheck, build       | ✅                                                                                                                                                                                    |
| Unit tests                                        | ✅ 228 (new: query building, normalization, paging, retries, error mapping, key check, server key, `serverConfigured`)                                                                |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ 59 (providers API lists X and reports a server key without returning it)                                                                                                           |
| Live tests (`LEADGREP_LIVE_TESTS=1`, real key)    | ✅ key accepted, made-up key rejected, a real search returns normalized posts                                                                                                         |
| End to end, demo account (`dev@example.com`)      | ✅ Project "LeadGrep" + monitor "X: people looking for customers" (X only, every 6 h): 18 tweets fetched, 8 filtered, 10 leads scored by Gemini (3–6); reply drafted for the top lead |

### Notes

- twitterapi.io's search returned 503 for roughly half of the probe requests. The first demo run
  failed after 4 attempts; the queue's retry succeeded. If this stays common, raise the attempt count.
- The account used has bonus credits only (never topped up), so it is on the one-request-per-5-seconds
  tier.
- Model output for X asked for at most 260 characters; one draft was 266 (fits X's 280 limit, where a
  link counts as 23).
- (Superseded by the next section: SocialData and TwexAPI are now implemented.)

## Spec Phase 4: X through twitterapi.io, SocialData or TwexAPI (done)

### Completed

- `packages/providers/src/adapters/x/`: one `x` provider with pluggable search services
  (`XSearchService`): `twitterapi.ts`, `socialdata.ts`, `twexapi.ts`, each built only on endpoints from
  the service's own docs (TwexAPI: its OpenAPI spec) and checked with live probes. `provider.ts` picks
  the service from `configuration.service` (default `twitterapi`, so existing keys keep working),
  retries 429/5xx with a per-service delay, pages, de-duplicates and maps statuses to clear messages.
  The old `x-twitterapi.ts` is gone.
- `ProviderConfigField` gained `options` and `defaultValue`; the provider form shows options as a
  dropdown placed before the key field. X's "Service" field lists the three services.
- Env: `TWITTER_API_PROVIDER` (`twitterapi | socialdata | twexapi`, no longer defaulted),
  `TWITTER_API_KEY`, `SOCIALDATA_API_KEY`, `TWEX_API_KEY`; `docker-compose.yml` and `.env.example`
  pass/document them. `serverXService(env)` picks the chosen or first configured service and never
  sends a key to another service.
- `ProviderConnectionSummary.serverConfiguration`: the Providers page says which service the server
  key is for. Leads record `metadata.via`; the inbox and lead page show "X (Twitter) via SocialData".
- Key inputs use `autocomplete="new-password"` (Chrome was filling the X key field with the saved
  login password).

### Validation results (2026-12-07)

| Check                                             | Result                                                                                                                                                                           |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint, typecheck, build                    | ✅                                                                                                                                                                               |
| Unit tests                                        | ✅ 241 (new: each service's tweet format, endpoints/headers, paging incl. TwexAPI's empty last page, retries, per-service errors, key checks, service choice, server key choice) |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ 59                                                                                                                                                                            |
| Live tests (`LEADGREP_LIVE_TESTS=1`, real keys)   | ✅ 7: for each of twitterapi.io, SocialData and TwexAPI the key is accepted, a made-up key rejected and a real search returns normalized posts                                   |
| End to end, demo account, SocialData              | ✅ "Test connection" → Working; monitor "X via SocialData: CRM shoppers": 14 tweets, 11 filtered, 3 leads scored by Gemini, shown as "X (Twitter) via SocialData"                |
| End to end, demo account, TwexAPI                 | ✅ "Test connection" → Working; monitor "X via TwexAPI: email outreach tools": 30 tweets, 27 filtered, 3 leads, shown as "X (Twitter) via TwexAPI"                               |

### Notes

- SocialData's first key check in the demo failed: four HTTP 500s in a row ("Failed to fetch data
  from Twitter", on their side); a retry a minute later passed. Their 500s are retried like 503s.
- The demo workspace now stores its own TwexAPI key; "Remove" on the Providers page returns it to the
  server key (twitterapi.io, the first key in `.env`).
- Leads found before this change have no `metadata.via` and show plain "X (Twitter)".

## Spec Phase 4: Reddit through redditapis.com (done)

**Deviation from the spec:** the spec planned Reddit's official OAuth API (`REDDIT_CLIENT_ID`,
`REDDIT_CLIENT_SECRET`, `REDDIT_USER_AGENT`). That API is closed to most new apps, so at the user's
request Reddit goes through the third-party redditapis.com. The three official variables were never
used and are removed from the env schema, `.env.example` and `docker-compose.yml`; `REDDIT_API_KEY`
replaces them.

### Completed

- `packages/providers/src/adapters/reddit/`: `reddit` provider (availability `experimental`) with a
  pluggable `RedditSearchService`, like X; `redditapis.ts` uses only endpoints from the service's
  OpenAPI spec (`GET /api/reddit/search`, free `GET /account/me`), checked with live probes. One
  exact-phrase search per keyword over the narrowest time window covering `since`, date-filtered
  locally (the service serves `sort=new` as relevance within the window); up to 10 keywords and 2
  pages of 100 per run. Posts record `via`, subreddit, score, comments, flair.
- `http/service-http.ts`: the retry/error-explaining wrapper is shared by the X and Reddit providers.
- `REDDIT_API_KEY` server key (`createServerProviderCredentials`); the Providers page shows
  "This installation has a key for Reddit (Service: redditapis.com)".
- Landing page and README list Reddit as available. Removed a duplicated `TWEX_API_KEY` /
  `SOCIALDATA_API_KEY` pair from `.env.example`.

### Validation results (2026-12-07)

| Check                                             | Result                                                                                                                                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint, typecheck, build                    | ✅                                                                                                                                                                                                            |
| Unit tests                                        | ✅ (new: query building, time windows, post mapping incl. unsafe links/permalinks, paging, date filter, caps, retries, error messages, key check, server key)                                                 |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ (providers API lists Reddit; X and Reddit server keys reported with their service, never returned)                                                                                                         |
| Live tests (`LEADGREP_LIVE_TESTS=1`, real key)    | ✅ key accepted, made-up key rejected, a real search returns normalized posts                                                                                                                                 |
| End to end, demo account                          | ✅ Monitor "Reddit: founders looking for customers" (server key, 30-day backfill): 31 posts, 18 filtered, 13 leads scored 3–8 by Gemini, shown as "Reddit via redditapis.com"; reply drafted for the top lead |

### Notes

- Reddit search ignored `"phrase" OR "phrase"` (0 results) while single quoted phrases worked, hence
  one call per keyword.
- The first demo run's AI scoring timed out (Gemini); the queue's retry succeeded but repeated the
  Reddit calls. Scoring after a successful search could be made a separate retry step later.
- The 30-day backfill was done by setting the monitor's discovery cursor in the database; there is
  no setting for a first-run lookback yet (default 72 hours).

## Spec Phase 4: LinkedIn through SocialCrawl (done)

**Deviation from the spec:** the spec planned LinkedIn through an Apify Actor (`APIFY_API_TOKEN`,
`APIFY_LINKEDIN_ACTOR_ID`). At the user's request LinkedIn goes through SocialCrawl
(`SOCIALCRAWL_API_TOKEN`) instead; the two Apify variables were never used and are removed from the
env schema, `.env.example` and `docker-compose.yml`. Bright Data was tried first and dropped: its
LinkedIn posts scraper cannot search by keyword (only by post, profile or company URL), and the
documented workaround (Google `site:linkedin.com/posts` through its SERP API) returned mostly Google
redirect links (`/goto?url=…`) instead of post URLs. No Bright Data code was written.

### Completed

- `packages/providers/src/adapters/linkedin/`: `linkedin` provider (availability `experimental`) with
  a pluggable `LinkedInSearchService`, like X and Reddit; `socialcrawl.ts` uses only endpoints from
  SocialCrawl's docs and OpenAPI spec (`GET /v1/linkedin/search/posts`, free
  `GET /v1/credits/balance`), checked with live probes. One date-sorted search per keyword limited
  by LinkedIn's date filter and `since`; at most 5 keywords and 2 pages (≈10 posts, 5 credits each)
  per run, stopping at a page `since` cut short. Posts record `via`, author headline and type,
  likes, comments and shares; post and profile links are validated.
- `SOCIALCRAWL_API_TOKEN` server key (`createServerProviderCredentials`); the Providers page shows
  "This installation has a key for LinkedIn (Service: SocialCrawl)".
- Landing page and README list LinkedIn as available.

### Validation results (2026-12-08)

| Check                                             | Result                                                                                                                                                                                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| format, lint, typecheck, build                    | ✅                                                                                                                                                                                                                                                                       |
| Unit tests                                        | ✅ (new: query building, date filter, post mapping incl. deleted rows and unsafe links, paging and caps, a page emptied by `since`, retries, error messages, key check, server key)                                                                                      |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ (providers API lists LinkedIn; its server key is reported with its service, never returned)                                                                                                                                                                           |
| Live tests (`LEADGREP_LIVE_TESTS=1`, real key)    | ✅ key accepted, made-up key rejected, a real search returns normalized posts (10 credits)                                                                                                                                                                               |
| End to end, demo account                          | ✅ Monitor "LinkedIn: AI SRE & RL environments" (Agent infra project, server key, 72-hour first run, paused): 56 posts, 12 without a keyword, 17 low intent, 27 leads scored by Gemini, shown as "LinkedIn via SocialCrawl"; reply drafted for the top lead. 30 credits. |

### Notes

- **Bug found in the demo:** a page emptied by `since` comes back with `pagination.page_size: 0`,
  which the first schema rejected. The worker retried the whole job three times and each attempt
  paid for its pages again (about 60 credits). Fixed (tolerant pagination, regression test), and an
  unexpected SocialCrawl response is no longer retried. The same risk exists for every paid
  provider: a failure late in a run (or in AI scoring) repeats all of the run's paid searches. Worth
  fixing in core: keep fetched posts across retries, or retry only the failed step.
- LinkedIn's search matches loosely: quotes do not force a phrase. LeadGrep's keyword filter then
  drops posts without the exact keyword, so multi-word phrases rarely match ("need a crm": 19
  posts, 0 matches). Short keywords work best.
- A CRM-shopper monitor in the LeadGrep project produced no leads: Gemini rightly scored CRM posts
  as low intent for a lead-discovery product. It is left paused in the demo workspace.

## Backfill runs and match keywords (done)

Not in the spec: added after the LinkedIn work, at the user's request, to search a month of LinkedIn
for buyers of a product within a small credit budget.

### Completed

- **Backfill runs**: `POST /monitors/{id}/run` takes an optional `{"backfillDays": 1-30}`
  (`runMonitorSchema`). It travels through the queue payloads (`dispatch-monitor-run`,
  `search-provider`) to discovery, which searches from `now - days` with `mode: "backfill"` and
  records `backfillDays` on the run. The incremental cursor keeps its newest-seen time and is
  never replaced by a backfill's paging cursor. The monitor page has a "Since last run / Backfill
  7, 14, 30 days" choice next to "Run now".
- `ProviderSearchRequest.mode` (`incremental` | `backfill`). LinkedIn (SocialCrawl) backfills by
  relevance (`sort_by=relevance`) within the window, up to 3 pages per keyword; other providers
  keep searching newest first from `since`.
- **Match keywords**: new monitor field `matchKeywords` (column `match_keywords`, migration
  `0002_monitor_match_keywords`). When set (and there is no boolean query), posts are kept if they
  mention any of them instead of one of the searched keywords; they are not sent to providers.
  Shown as "Match keywords (optional)" in the monitor form.
- LinkedIn paging also stops once a run holds `limit` posts, so no paid post is discarded.

### Validation results (2026-12-08)

| Check                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| format, lint, typecheck, build                    | ✅                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Unit tests                                        | ✅ (new: backfill validation and queueing, dispatch forwarding, discovery backfill window/mode/cursor, match keywords filtering and storage, payload limits, LinkedIn relevance paging and `limit` stop)                                                                                                                                                                                                           |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ web API: match keywords stored, backfill run queued with `backfillDays`, 90 days rejected with a field error; database and worker suites pass with the new column                                                                                                                                                                                                                                               |
| End to end, demo account                          | ✅ Project "AI CRM (demo)", monitor "LinkedIn: CRM buyers (30-day backfill test)" (search `crm recommendations`, `which crm should`, `switching crm`; match `crm`, `hubspot`, `salesforce`, `pipedrive`), one 30-day backfill: 37 posts from Nov 10 to Dec 7, none dropped for wording, 18 low intent, 19 leads, 3 scored 7-8 (people asking for CRM recommendations); reply drafted for the top lead. 40 credits. |

### Notes

- Relevance search returned fewer posts than the 3-page cap allowed (37 of up to 90): SocialCrawl
  ends some relevance walks early. Most posts were vendors and consultants, as expected on
  LinkedIn; Gemini's scoring separated the few real buyers.

## Spec Phase 4: the open web through Firecrawl (removed 2026-12-08)

> Replaced by the SocialCrawl sources below at the user's request: the Firecrawl code, the
> `FIRECRAWL_API_KEY` variable and the monitor "Websites" field are gone (migration
> `0004_drop_monitor_domains`). Kept here as history.

Spec Phase 4 section E: web search, result normalization, selected URL scraping, page enrichment,
configurable queries and domains, respecting access restrictions. This completes spec Phase 4.

### Completed

- `firecrawl` provider ("Open web", beta) in `packages/providers/src/adapters/firecrawl/`:
  - search: one exact-phrase Firecrawl search per keyword (up to 5, 10 results each) over the past
    day/week/month, or a backfill's date range;
  - selection: URL cleanup, de-duplication, the monitor's websites or the default exclusions
    (social networks with their own source, YouTube), pages seen by earlier runs skipped (cursor);
  - scraping: up to 10 new pages per run, 2 at a time, only where robots.txt allows, basic proxy;
    snippet fallback with the reason in metadata; "snippets only" connection setting;
  - enrichment: page text, publish date, author, site name and language from meta tags;
  - Google redirect links resolved for free while Google answers with a redirect, never past its
    bot check;
  - errors: a failed search skips its keyword; bad key or no credits fail at once; unexpected
    responses are not retried.
- Monitor field `domains` ("Websites", migration `0003_monitor_domains`), validated to bare
  hostnames (`https://www.Example.com/x` → `example.com`, at most 20) and passed to providers as
  `ProviderSearchRequest.domains`.
- Backfills now receive the monitor's cursor and store a new one when the provider returns it (no
  built-in provider pages with it), so a backfill and later runs share the pages already read.
- Server key `FIRECRAWL_API_KEY` (env, compose, worker); lead source shown as "Open web
  (site) via Firecrawl"; home page lists the open web as available.
- Fix: `POST …/run` accepts an empty body sent with a JSON content type (it returned 400 since the
  backfill option was added; the web UI was not affected).

### Validation results (2026-12-08)

| Check                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint, typecheck, build                    | ✅                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Unit tests                                        | ✅ 25 new for Firecrawl (query, time filter, URLs, redirect links and bot check, robots.txt, page mapping, selection, seen pages, websites, snippets mode, page cap, stale pages, backfill, partial and total failures, key check, server key); core: websites passed, backfill cursor; validation of websites                                                                                                                                                                        |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ web API: websites normalized, Open web listed, server key reported but never returned, empty run body accepted; database and worker suites pass with the new column                                                                                                                                                                                                                                                                                                                |
| Live (`LEADGREP_LIVE_TESTS=1`)                    | ✅ key accepted, made-up key rejected; search returns normalized pages (no Google, Reddit or LinkedIn links); one result page read                                                                                                                                                                                                                                                                                                                                                    |
| End to end, demo account                          | ✅ (before the popular-sites change below) Project "AI CRM (demo)". "Open web: CRM buyers" (whole web): first run, 30-day backfill and a monitoring run read 12 new pages, 4 leads (score 3) and 8 low intent; the monitoring run skipped every page already seen. "Open web: CRM questions in communities" (6 websites): 4 Quora questions (robots.txt disallows reading: snippets), top score 7; reply drafted. About 58 credits in all, tests and probes included (1,400 → 1,342). |

### Change: popular sites only, never the whole web (2026-12-08)

At the user's request the source no longer searches the whole web. Without websites on the monitor
it searches `FIRECRAWL_DEFAULT_SITES` (quora.com, bsky.app, medium.com, substack.com, dev.to,
hashnode.dev, indiehackers.com, producthunt.com, stackexchange.com, mastodon.social).

- Live tests showed one search over several sites returns 1-2 results where one site returns 10,
  and quoted phrases return nothing on these sites. So each keyword is searched, unquoted, on each
  site; a run makes up to 10 searches (backfill 20) and the next run continues where it stopped
  (position in the cursor, format `seen2:`; `seen1:` still read). Results the keyword filter
  rejects cost no page reads beyond the 10 most relevant.
- Demo: "Popular forums: CRM buyers" (no websites listed), 30-day backfill: 100 results, 51 without
  a CRM mention, 23 low intent, 22 leads (Medium 8, dev.to 6, Substack 5, Hashnode 2, Quora 1;
  top score 4: articles by vendors and consultants); 43 credits. A regular run then continued the
  rotation (searches 18-28), found 5 new pages, none qualifying; 11 credits. Bluesky and Mastodon
  returned nothing: search engines index few of their posts. Credits left: 1,267.

### Notes

- In the last 30 days the open web outside social networks holds few fresh buyer posts: whole-web
  results for buying phrases were mostly vendor articles and other listening tools quoting them.
  The source is most useful limited to forums and communities, or for longer windows.
- Google's date filter keeps only pages it can date, so a 30-day search of community sites returns
  few results.
- Google answered its redirect links with a bot check after a few requests in a row; those results
  were dropped, as designed.
- Both demo monitors are paused. "Run now" or "Backfill N days" on their pages runs them again.

## Spec Phase 4 rework: one SocialCrawl key for every paid source (done)

**Spec deviation (user decision, 2026-12-08):** spec Phase 4 section E (the open web through
Firecrawl, with configurable domains) is dropped. Forums and social sites are searched through
SocialCrawl's own platform APIs instead, and SocialCrawl becomes the default paid service for the
whole platform, so one key replaces a key per platform. Hacker News keeps its free official API.
X and Reddit keep TwexAPI and redditapis.com as optional standalone alternatives (twitterapi.io and
SocialData were removed afterwards, see "Follow-up" below).

### Completed

- **Firecrawl removed.** The adapter, its exports, `FIRECRAWL_API_KEY` (env, compose, worker,
  `.env.example`), the monitor `domains` field (types, validation, form, schema) and
  `ProviderSearchRequest.domains` are gone; migration `0004_drop_monitor_domains`. Kept from that
  work: backfills receive and store the provider cursor, and `POST …/run` accepts an empty JSON body.
- **Shared SocialCrawl code** (`packages/providers/src/socialcrawl/`): client (`x-api-key`, free
  balance check, documented statuses), the unified post format, and
  `createSocialCrawlSourceProvider`, the search loop for SocialCrawl-only platforms. LinkedIn now
  uses the shared client and format, with no behaviour change.
- **New sources:**

  | Source         | What it finds         | Cost per run                                                               |
  | -------------- | --------------------- | -------------------------------------------------------------------------- |
  | Threads        | posts and replies     | 1 credit per page, ≤ 2 pages per keyword (3)                               |
  | Bluesky        | posts                 | 1 credit per call, ≤ 2 per keyword (3); no cursor, walks back with `until` |
  | Quora          | questions             | 5 credits per keyword, 1 call                                              |
  | Stack Overflow | questions and excerpt | 1 credit per keyword, 1 call                                               |

  Each source checks or rebuilds links, keeps up to 5 keywords and has its own reply guidance
  (Bluesky ≤ 300 characters; Quora a standalone answer; Stack Overflow technical, no promotion).

- **X and Reddit through SocialCrawl.** New `socialcrawl` services, now the default choice. Keys
  saved before the service choice existed stay on twitterapi.io or redditapis.com. X's
  `since_time:` becomes SocialCrawl's `since`.
- **One key, the "credential account":**
  - `SocialProvider.credentialAccount` and the `CredentialAccount` type; the registry gains
    `registerAccount`, `findAccount` and `listAccounts`.
  - Core stores the key like a provider credential under the id `socialcrawl`, encrypted. It can be
    saved, validated and removed through the existing
    `/providers/socialcrawl/credentials|validate` routes, so no new routes were needed (a change
    from the plan's `/provider-accounts`).
  - The resolver tries the provider's own key, then the workspace's SocialCrawl key, then the
    server's. `SOCIALCRAWL_API_TOKEN` serves every SocialCrawl source, X and Reddit included.
    Standalone X and Reddit keys are used only when `TWITTER_API_PROVIDER` / `REDDIT_API_PROVIDER`
    (new) picks them, or without a SocialCrawl key.
  - Connection summaries gain `account` and `accountConnected`.
- **UI:**
  - the Providers page opens with a SocialCrawl card: one key form, status, and the sources it
    unlocks;
  - source cards say when they use that key;
  - the monitor form counts sources served by the shared key as ready;
  - the home page lists Threads, Bluesky, Quora and Stack Overflow.

### Validation results (2026-12-08)

| Check                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| format, lint, typecheck, build (48 turbo tasks)   | ✅                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Unit tests                                        | ✅ providers 85 (new `socialcrawl.test.ts`: unified format, Threads cursor paging, `since` cut-off, Bluesky `until` walk, Quora time filter and Spaces filter, Stack Overflow mapping, retries and 401/402, unexpected responses not retried, X and Reddit mapping and parameters, legacy keys, account key check, server keys); core: shared key saved, listed, resolved in order and removed; Firecrawl and websites tests removed                                   |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`) | ✅ database 19, worker 3, web 25. The web suite covers the new sources listed, one SocialCrawl key making every SocialCrawl source ready without being returned, and server keys reported but never returned.                                                                                                                                                                                                                                                          |
| Migration                                         | ✅ `0004_drop_monitor_domains` applied to the dev database; `monitors.domains` gone                                                                                                                                                                                                                                                                                                                                                                                    |
| Live (`LEADGREP_LIVE_TESTS=1`, SocialCrawl only)  | ✅ 11 tests: key accepted and a made-up key rejected; Threads, Bluesky, Quora and Stack Overflow, X and Reddit via SocialCrawl, and LinkedIn return normalized posts with valid links                                                                                                                                                                                                                                                                                  |
| End to end, demo account                          | ✅ Monitor "Forums & social: CRM buyers (SocialCrawl)" (project "AI CRM (demo)", paused), 7-day backfill: Threads 72 posts → 21 leads, Bluesky 37 → 18, Quora 2 → 2, Stack Overflow 0. Top leads: a Threads post asking for a CRM for several business units (score 8), a Quora question on CRMs for plumbing and HVAC firms (7). Reply drafted for the top lead. Providers page and inbox checked in the browser; no key in any page or API response; no reload loop. |

SocialCrawl credits (new key, 100): probes 12, live tests 23, demo backfill 19; 46 left.

### Notes

- Quora's search is slow and sometimes times out upstream (refunded); retries handle it.
- Stack Overflow had no CRM questions in the last 7 days; it suits developer-tool products best.
- The demo workspace's saved X key was removed by the user; X now runs on SocialCrawl there too.
- The "Open web: CRM questions in communities" demo monitor and all 30 Firecrawl leads in the demo
  workspace were deleted at the user's request.

### Follow-up: SocialCrawl first everywhere, one standalone service each (2026-12-08)

- **Server precedence.** With `SOCIALCRAWL_API_TOKEN` set, X and Reddit use SocialCrawl even when
  `TWEX_API_KEY` or `REDDIT_API_KEY` is set. A standalone key is used when `TWITTER_API_PROVIDER` /
  `REDDIT_API_PROVIDER` (new) picks it, or when there is no SocialCrawl key.
- **twitterapi.io and SocialData removed** (user decision): their service files, tests,
  `TWITTER_API_KEY` and `SOCIALDATA_API_KEY` are gone; `TWITTER_API_PROVIDER` accepts `socialcrawl`
  or `twexapi`. Keys still saved for them fail with "… is no longer supported for X" instead of being
  sent elsewhere. X credentials without a service now mean SocialCrawl.
- **Providers page.** Cards of sources on the SocialCrawl key show only that and their cost. The
  standalone service (TwexAPI for X, redditapis.com for Reddit) and its key form sit in a collapsed
  "Use a standalone service instead" section (LinkedIn and the other sources: "Use a different
  SocialCrawl key"), open when the workspace has saved its own key. Providers describe it in the new
  optional `metadata.standaloneSetup`.
- Validation: format; build, typecheck, lint and test; integration for web, database and worker.
  No live calls, no credits used.

## Spec Phase 9, part 2: documentation review (done)

The rest of spec **Phase 9** ("Quality and documentation"); part 1 (CI) is above. Every document
outside this status log was checked against the code: package manifests, routes, schema, env schema,
compose file, scheduler intervals, auth settings and provider adapters.

### Completed

- **`README.md`:** new "Sources" table (Hacker News free; seven sources on one SocialCrawl key;
  TwexAPI and redditapis.com as standalone options); `SOCIALCRAWL_API_TOKEN` in the Docker quick
  start; accurate layout (`infra/` holds only the smoke test, the Dockerfiles are in `apps/*`).
- **`docs/architecture.md`:** "overview only" note removed. The pipeline is now described as it
  runs; the old one listed an enrichment step that does not exist. Added scheduling, key resolution
  and reply drafts.
- **`docs/package-architecture.md`:** the dependency graph was wrong (e.g. `core` does not depend
  on `security` or `database`, `auth` does not use `security`, `web` uses `ai` and `providers`).
  Replaced with the dependencies from each `package.json`.
- **`docs/deployment.md`:** provider keys added to the `.env` table (`SOCIALCRAWL_API_TOKEN`, the
  standalone X and Reddit keys).
- **`docs/development.md`:** a duplicated, contradictory sentence about the worker's queues
  removed; live tests now say which keys they use and that the paid ones spend credits.
- **`docs/security.md`:** corrected "only the worker decrypts" the SocialCrawl key (the web server
  also decrypts keys for "Test connection"); the "implemented so far" note removed.
- **`docs/database.md`:** `monitors` and `provider_credentials` descriptions match the schema.
- **App READMEs:** the worker's provider list was still "Hacker News"; the web API table documents
  `backfillDays` (1–30) and the `socialcrawl` account id.
- **Package READMEs:**
  - `core`: adds the discovery and workspace AI services, reply drafts and shared accounts.
  - `queue`: marks `post-normalization`, `intent-scoring` and `lead-enrichment` as defined but
    unused.
  - `providers`: adds a Hacker News section and a "Building blocks" heading for the registry and
    contracts list, which had ended up inside the X section.
  - `validation`: says which "websites" it means.

### Validation

| Check                                                                | Result                                      |
| -------------------------------------------------------------------- | ------------------------------------------- |
| `prettier --check .`                                                 | ✅                                          |
| No Firecrawl / twitterapi.io / SocialData references outside history | ✅ (one dated note in the providers README) |
| REST API table vs. `apps/web/src/app/api/v1/**/route.ts`             | ✅ 21 route files, all listed               |
| Dependency graph vs. `package.json` files                            | ✅                                          |

Docs only: no code changed, so no build or tests were needed.

### Notes

- Three queues (`post-normalization`, `intent-scoring`, `lead-enrichment`) are defined but unused.
  They are harmless, but could be removed if the pipeline is never split.
- `infra/docker` and `infra/monitoring` are empty placeholder folders (`.gitkeep`).

## Spec Phase 10: final validation (done)

Run on 2026-12-08 against commit `6ee2d31` (clean working tree).

### Spec Phase 10 commands

| Command                                                         | Result                                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm install --frozen-lockfile`                                | ✅                                                                                         |
| `pnpm format:check`                                             | ✅                                                                                         |
| `pnpm lint` (`--force`, no Turborepo cache)                     | ✅ 22 tasks                                                                                |
| `pnpm typecheck` (`--force`)                                    | ✅ 22 tasks                                                                                |
| `pnpm test` (`--force`)                                         | ✅ 22 tasks, 283 unit tests                                                                |
| `pnpm build` (`--force`)                                        | ✅ 13 tasks                                                                                |
| `LEADGREP_REQUIRE_SERVICES=1 pnpm test:integration` (`--force`) | ✅ 60 passed; 20 opt-in live tests skipped                                                 |
| `docker compose config --quiet`                                 | ✅ with a complete `.env`; refuses (by design) without `POSTGRES_PASSWORD` / `AUTH_SECRET` |
| `docker compose -f docker-compose.dev.yml config --quiet`       | ✅                                                                                         |
| Build both images (from a fresh `git clone`)                    | ✅ worker 310 MB (50 s), web 329 MB (60 s)                                                 |
| `infra/scripts/docker-smoke-test.sh`                            | ✅                                                                                         |

### Acceptance journey (spec section "Acceptance criteria")

A fresh clone of the commit, `.env` made from `.env.example` with newly generated secrets plus the
Gemini and SocialCrawl keys, run as its own Compose project (`leadgrep-e2e`, port 3090). Steps 5–24
were driven through the REST API (the browser extension was not connected) and the server-rendered
pages, by a script that never prints secrets.

| #     | Step                                      | Result                                                                                           |
| ----- | ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1–4   | Clone, configure, start services/app      | ✅ `docker compose up -d`: migrate exited 0, all services healthy                                |
| 5     | Register                                  | ✅ sign-up and session                                                                           |
| 6     | Create a workspace                        | ✅                                                                                               |
| 7     | Create a product project                  | ✅                                                                                               |
| 8     | AI key                                    | ✅ server Gemini key reported (`source: server`), never returned                                 |
| 9     | Provider credentials                      | ✅ server SocialCrawl key: all 8 sources ready; key in no response                               |
| 10–11 | Monitor on Hacker News + Bluesky          | ✅                                                                                               |
| 12    | Run the monitor                           | ✅ queued                                                                                        |
| 13–16 | Retrieve, normalize/dedupe, filter, score | ✅ Bluesky 100 fetched → 37 leads; Hacker News 17 → 5; all 42 AI-scored                          |
| 17    | Leads in PostgreSQL                       | ✅ 42                                                                                            |
| 18–19 | Dashboard, lead inbox, lead page          | ✅ totals, score distribution, recent runs; inbox and lead page show the leads                   |
| 20    | Filter and sort                           | ✅ by provider, `minScore` (7: 0 leads, 4: 5 leads), sort by score and by published date         |
| 21    | Open the original source                  | ✅ `bsky.app/profile/…/post/…` answers 200                                                       |
| 22    | Update status                             | ✅ `contacted`, `status_changed` event                                                           |
| 23    | Generate a reply                          | ✅ 268 characters (Bluesky limit 300), affiliation disclosed, `reply_generated` event            |
| 24    | Restart without losing data               | ✅ `docker compose down` + `up -d`: same session, 42 leads, status and draft kept, sign-in works |

### "Additionally"

- **Every shared package builds on its own:** ✅ `pnpm --filter @leadgrep/<package> build` for all 10.
- **Whole monorepo through Turborepo:** ✅ (above).
- **Web and worker deploy separately:** ✅ separate Dockerfiles, images and health checks.
- **No dependency on private cloud services:** ✅ no `leadgrep-cloud` or LeadGrep-hosted URL anywhere
  in `apps/` or `packages/`.
- **Consumable by `leadgrep-cloud`:** ✅ `pnpm pack` of `@leadgrep/core` holds only `dist/`, README,
  LICENSE and `package.json`, with `workspace:*` rewritten to versions.

### Security checks

- SocialCrawl and Gemini keys appear in no API response and no rendered page (dashboard, inbox,
  providers, settings).
- No key or secret in the container logs. Only the logs after the restart were scanned; `down`
  removed the earlier ones.
- `.env` is not tracked by git.

SocialCrawl credits: 2 for this validation (43 → 41).

### Known limitations

- **Reserved queues.** Three queues are defined but unused, kept on purpose (see "Phase 10
  follow-ups").
- **Live provider tests stay manual.** They are opt-in and spend credits.

### Requires real provider credentials

- Paid sources need a SocialCrawl key (LinkedIn, X, Reddit, Threads, Bluesky, Quora, Stack
  Overflow) or a TwexAPI / redditapis.com key for X / Reddit. All of them were validated live in
  earlier phases.
- AI scoring and reply drafts need a Gemini or OpenAI key; without one, leads are stored unscored.

## Phase 10 follow-ups (done)

User decisions after Phase 10 (2026-12-08): pause the dev X monitors; record `created` lead events
(new leads only, no backfill); keep the unused queues as reserved; repeat the acceptance journey in
the browser on a fresh Docker install.

### Completed

- **Dev X monitors paused.** "X: people looking for customers", "X via SocialData: CRM shoppers"
  and "X via TwexAPI: email outreach tools" ran on SocialCrawl every hour or six hours. They were
  paused like the app's pause action does (`is_active = false`, `next_run_at = null`). No active
  monitor is left in the dev workspace.
- **`created` lead events.**
  - Discovery records one `created` event per newly stored lead, in the same transaction as the
    leads, the cursor and the run (`actorUserId: null`; metadata `monitorId`, `runId`, `provider`,
    `intentScore`, `backfillDays` for backfills). Known posts get none; a failed run writes nothing.
  - New `LeadEventRepository.recordMany` (one INSERT), with Drizzle and in-memory implementations.
  - The lead page already listed discovery as "Discovered" from the lead's date, so it is unchanged.
    Leads stored before this change have no `created` event (no backfill, by decision).
- **Reserved queues.** `post-normalization`, `intent-scoring` and `lead-enrichment` stay, marked as
  reserved in `packages/queue/src/definitions.ts`. `docs/database.md` now says `enriched` is
  reserved too.
- **Bug found by the browser run, fixed: inbox filters were ignored.**
  - The inbox form sends every field, so "Any" and "All projects" arrived as `minScore=` and
    `projectId=`. The query schema rejected those, and the page showed "Some filters in the address
    were invalid and were ignored" with no filter applied. The API answered 400.
  - `leadListQuerySchema` now ignores empty query values (`ignoringEmptyQueryValues` in
    `@leadgrep/validation`).
  - Tests: validation unit test, API integration test.

### Browser acceptance journey (Chrome, fresh Docker install, port 3090)

Built from the working tree with newly generated secrets; a throwaway test account.

| #     | Step                                 | Result                                                                                                                                     |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 5–7   | Sign up, workspace, project          | ✅ through onboarding                                                                                                                      |
| 8–9   | AI key, provider credentials         | ✅ Settings: "Server key"; Providers: SocialCrawl "Server key", every paid source "Uses your SocialCrawl key"; no key typed in the browser |
| 10–12 | Monitor (Hacker News + Bluesky), run | ✅ created paused, "Run now"; the page refreshed itself until the runs finished                                                            |
| 13–17 | Retrieve, filter, score, store       | ✅ Bluesky 100 fetched → 26 leads; Hacker News 17 → 7                                                                                      |
| 18–20 | Dashboard, inbox, filter and sort    | ✅ after the fix: score 5+ by intent (2 leads); search "hubspot", newest posts first                                                       |
| 21    | Open the original                    | ✅ opens the Hacker News item in a new tab                                                                                                 |
| 22    | Status                               | ✅ Contacted; history "Marked contacted"                                                                                                   |
| 23    | Draft and copy a reply               | ✅ drafted (630 characters). Copy with a real click succeeded; when the clipboard is blocked, the draft is selected with a Ctrl+C hint     |
| —     | `created` event                      | ✅ the lead's events: `created` (monitor, run, provider, score), `status_changed`, `reply_generated`                                       |
| 24    | Restart                              | ✅ `docker compose down` + `up -d`: still signed in; leads, status and draft kept                                                          |

- No secret in the container logs.
- A GIF of the journey was downloaded in the browser as `leadgrep-acceptance-journey.gif`.
- SocialCrawl credits: 2 (41 → 39).

### Validation

| Check                                                     | Result                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm format`; `pnpm turbo run build typecheck lint test` | ✅ 48 tasks                                                                           |
| Integration tests (`LEADGREP_REQUIRE_SERVICES=1`)         | ✅ all packages before the inbox fix; web 25, database 20 and worker 3 again after it |
| Browser acceptance journey (above)                        | ✅                                                                                    |

## Release v0.1.0 (prepared; tags pushed by the maintainer)

User decisions (2026-12-08): publish the images to GHCR on a tag; amd64 and arm64; `docker-compose.yml`
pins the release version; the `@leadgrep/*` packages are versioned but not published to npm yet.

### Completed

- **Version 0.1.0** in every `package.json` (root included).
  - `infra/scripts/set-version.mjs` sets a new version everywhere.
  - `infra/scripts/release-check.mjs` checks a tag against the packages, the compose default and
    `CHANGELOG.md`, and extracts the release notes. Shared code is in `release-lib.mjs`.
- **`CHANGELOG.md`** (Keep a Changelog) with the 0.1.0 entry.
- **`docker-compose.yml` pulls the release images**:
  - `ghcr.io/leadgrep/leadgrep-{web,worker}:${LEADGREP_VERSION:-0.1.0}`;
  - `pull_policy: build` removed, `build:` kept for `--build` from a clone;
  - `LEADGREP_VERSION` added to `.env.example`.
- **CI**: `ci.yml` is also callable by the release workflow. Its images are tagged
  `ghcr.io/leadgrep/leadgrep-*:ci`, and the smoke test takes `LEADGREP_VERSION`.
- **`.github/workflows/release.yml`** on `v*.*.*` tags: verify → CI → native amd64/arm64 builds
  pushed by digest → multi-platform images (`X.Y.Z`, `X.Y`, `latest` except prereleases, OCI
  labels and annotations) → GitHub release with the changelog notes, `docker-compose.yml` and
  `env.example`. New actions pinned to commit SHAs looked up with `git ls-remote`.
- **Docs**:
  - README and `docs/deployment.md`: install from a release, upgrades with `LEADGREP_VERSION`, a
    Caddy HTTPS example, a backup and restore procedure;
  - new `docs/releasing.md`;
  - `docs/development.md` and `CONTRIBUTING.md` updated.

### Validation

| Check                                                                                                                                      | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| `release-check.mjs`: `v0.1.0`, `v0.1.0-rc.1` pass; `v0.2.0`, `0.1.0`, `v0.1` and a mismatched `package.json` fail                          | ✅     |
| `actionlint` (both workflows, with shellcheck)                                                                                             | ✅     |
| Both images built with the `:ci` tags; smoke test with `LEADGREP_VERSION=ci`                                                               | ✅     |
| Compose file alone in an empty folder (no clone): `config`, `up -d --wait`, all healthy                                                    | ✅     |
| Backup and restore as documented: sign up → `pg_dump --clean --if-exists` → `down -v` → new instance (sign-in 401) → restore → sign-in 200 | ✅     |

### First run: `v0.1.0-rc.1` failed at "Publish" (2026-12-08)

- The tag first pointed to the commit before the release changes, so no Release workflow ran. It
  was re-created on the release commit.
- On the second run, verify, CI and all four platform builds passed. "Publish worker" then failed:
  the multi-platform step succeeded, but the tag `0.1.0-rc.1` was not found right after it
  ("Publish web" was cancelled with it).
- The step log was not readable without a GitHub sign-in. The likely cause: the tags were read
  from the `DOCKER_METADATA_OUTPUT_JSON` environment variable inside a process substitution, which
  hides a failure. With no tag, `imagetools create` pushes an untagged index and still succeeds.
- Fix:
  - the step reads the metadata step's `json` output, fails when there is no tag, and prints the
    tags and sources;
  - a new step checks every tag (with retries) and that it holds amd64 and arm64;
  - one image failing no longer cancels the other.
- Next candidate: `v0.1.0-rc.2` on the fixed commit. Nothing was published for rc.1 (packages
  private, no release).

### `v0.1.0-rc.2` passed (2026-12-08)

- The Release workflow passed. Both images are multi-platform indexes with linux/amd64 and
  linux/arm64 (plus build attestations), tagged `0.1.0-rc.2` only: no `latest` or `0.1` for a
  prerelease. The packages were made public.
- The GitHub prerelease has the changelog notes, `docker-compose.yml` and `env.example`.
- **Install from the release files only** (empty folder, port 3090, `LEADGREP_VERSION=0.1.0-rc.2`,
  no AI or provider key):
  - images pulled from GHCR; all services healthy, `migrate` exited 0;
  - sign up, workspace, project, Hacker News monitor;
  - "Run now": 22 posts → 22 leads (unscored, no AI key), listed in the inbox;
  - the lead has its `created` event, the status change works, the pages render;
  - no errors in the logs. Removed afterwards (`down -v`).
- Remaining: tag `v0.1.0` on the same commit.

## Leads by run and by monitor (after v0.1.0, unreleased)

A monitor's run history showed only counts, and the inbox mixed every monitor's leads together.

### Completed

- `leads.monitor_run_id` (nullable, FK to `monitor_runs`, `ON DELETE SET NULL`, indexed), migration
  `0005_lead_monitor_run`. Discovery stores the run on each new lead.
- The migration links existing leads in two steps:
  1. the run id stored on their `created` event;
  2. for older leads without one, the single run of the same monitor and source that created leads
     and whose window (`started_at` to `completed_at` + 5 s) covers `discovered_at`.

  Leads with no single match stay unlinked.

- Lead filter `runId` (validation, in-memory and Drizzle repositories, `GET …/leads?runId=`).
  `getMonitorRun` was added to the monitor service.
- Inbox:
  - a Monitor filter;
  - "Monitor: name" on each lead;
  - a banner when one run is shown (source, monitor, time, "All runs of this monitor", "Show all
    leads");
  - an empty-state text for runs whose leads were deleted.
- The monitor page links each run's "New leads" count to `?runId=` and links to every lead from the
  monitor.
- A lead's page says which monitor found it and links to the leads from the same run.

### Validation

- `pnpm turbo run typecheck lint test`: 46/46 tasks pass.
- Integration tests: database 21/21 (a new test covers the run filter and the leads keeping their
  data when the monitor and its runs are deleted), web 25/25.
- Dev database:
  - before the migration, no lead had a `created` event (they predate it), so the time-window step
    linked them;
  - after it, 373/373 leads are linked, and every run's linked count equals its `leads_created`;
  - the exceptions are three old `firecrawl` runs (26 leads), whose leads no longer exist.
- Browser:
  - the monitor page links its counts;
  - the Bluesky run shows its 18 leads with the banner;
  - a firecrawl run shows the "deleted" empty state;
  - a lead's page shows "found by …" and the run link.

## Separate marketing host (after v0.1.0, unreleased)

The user wants the app on `app.<domain>` and the main domain for marketing pages.

### Completed

- Optional `MARKETING_URL` (validated in `@leadgrep/env`, passed through `docker-compose.yml`,
  documented in `.env.example`). It only takes effect when its host differs from `APP_URL`'s, so
  single-host installs behave exactly as before.
- `apps/web/src/lib/site-hosts.ts` decides each request; `src/proxy.ts` now runs on every page and
  API path (not build assets or files with an extension):
  - on the marketing host, `/w`, `/onboarding`, `/sign-in`, `/sign-up` and `/api` paths redirect
    (307) to the same path and query on `APP_URL`;
  - on the app host, `/` redirects to `/w` (first workspace, onboarding or sign-in);
  - `/api/health` and requests on any other host (IP, container name) are never moved;
  - redirect targets are built by setting the path on `APP_URL`'s origin, so they cannot leave it;
  - the session-cookie check for `/w/…` and `/onboarding` is unchanged.
- The landing page keeps relative links; on the marketing host they redirect to the app.
- Docs: `deployment.md` (new section and env table row), `development.md`, `security.md`,
  CHANGELOG.

### Validation

- Unit tests: `site-hosts.test.ts` (8) and an env test for `MARKETING_URL`. Typecheck, lint, tests
  and Prettier all pass.
- Dev, with `APP_URL=http://app.localhost:3000` and `MARKETING_URL=http://localhost:3000`, checked
  with curl:

  | Request                            | Result                                        |
  | ---------------------------------- | --------------------------------------------- |
  | `localhost:3000/`                  | 200, the landing page                         |
  | `localhost:3000/sign-in?next=%2Fw` | 307 to `app.localhost:3000/sign-in?next=%2Fw` |
  | `localhost:3000/w/development`     | 307 to the same path on the app host          |
  | `localhost:3000/api/health`        | 200                                           |
  | `app.localhost:3000/`              | 307 to `/w`                                   |
  | `127.0.0.1:3000/sign-in`           | 200, not redirected                           |
  | favicon                            | not handled by the proxy                      |

- Chrome:
  - the landing page's "Sign in" link opened `app.localhost:3000/sign-in`;
  - signing in landed on `app.localhost:3000/w/development`;
  - an old `localhost:3000/w/development/leads` link moved to the app host.

## Redesign: landing page, app theme and dashboard (after v0.1.0, unreleased)

Built with the ui-ux-pro-max design skill (first a light theme, then moved to a dark theme with a
green primary at the user's request) and the dataviz skill for the charts. Content structure
drew on three competitor landing pages (traxy.ai, octolens.com, prospy.io); copy and visuals are
original.

### Completed

- **Theme** (`globals.css`, `app/layout.tsx`): dark only, after a dark green reference the user
  chose:
  - near-black background (#05070c), dark cards (#0b0f16) and slate borders;
  - mint green primary (#2ceda6), also the high-intent "hot" colour on score badges;
  - `<html class="dark">` with `color-scheme: dark`, so native selects and scrollbars are dark;
  - Newsreader serif (`font-display`) for display headings and page titles, Geist for text,
    and `.eyebrow` for small monospace section labels;
  - charts use green #18b07a (high intent) and blue #5b7fc2 (other), which pass the dataviz
    validator on the dark card surface;
  - light-only colour classes on the landing page, mockups and dashboard were replaced by theme
    tokens.
- **Landing page** (`app/page.tsx`, `components/marketing/*`), section by section:
  - a glass header with a mobile menu;
  - a hero with an inbox illustration, captioned as example posts;
  - a strip of the 8 sources (monogram tiles, no third-party logos);
  - keyword alerts versus LeadGrep;
  - how it works;
  - four feature walkthroughs with mockups, each labelled "Example";
  - a bento grid of trust features;
  - a comparison with tool categories (no named competitors);
  - self-hosting commands;
  - a FAQ built on `<details>`;
  - a closing call to action and footer.

  There are no customer logos, testimonials, user counts or pricing, because none exist.

- **App shell:**
  - a logo mark;
  - a white sidebar with a labelled workspace picker, tinted active items and an avatar;
  - a sticky mobile header;
  - content capped at `max-w-7xl`;
  - sign-in and sign-up on a grid and glow background.
- **Dashboard** (`components/dashboard/charts.tsx`), all server-rendered HTML:
  - stat tiles with icons and notes;
  - a 14-day stacked column chart (blue other, orange high intent; the pair passes the dataviz
    validator) with a legend, a label on the peak, hover and focus tooltips, and a table view;
  - columns for each intent score;
  - bars for leads by source and by pipeline status;
  - a restyled recent-runs table that links each run's leads.
- **Inbox:**
  - rows in one panel, with a source tile, the short source name, category, time, author,
    monitor, status and "Reply drafted";
  - `?lead=<id>` opens a preview pane (score, reasons, signals, reply draft, post, status) beside
    the list, with "Open" for the full page;
  - on small screens the preview replaces the list and "Back to list" closes it;
  - the source tiles moved to `lib/sources.ts` and `components/brand/source-mark.tsx`, shared
    with the landing page.
- **Highest intent first by default:** `leadListQuerySchema` defaults `sort` to `score` (was
  `newest`), so the inbox, run links and `GET …/leads` open highest intent first; the Sort menu
  still switches to newest discovered or newest posts.
- **Statistics:** `leadsByDay` (14 zero-filled UTC days with `count` and `highIntent`) runs through
  types, core, the in-memory and Drizzle repositories and `GET …/stats`.

### Validation

- `tsc --noEmit` (types, core, database, web), `eslint` (web) and Prettier are clean.
- Tests:
  - unit: web 17, core 85, including the new trend assertions;
  - integration: database 21 (the trend has 14 days and today counts 4, 2 of them high intent);
    web 25.
- Chrome at 1536 px wide: every landing section, the dashboard with real data, the inbox, monitors
  and sign-up. A horizontal overflow in the self-hosting code block was fixed. The landing page was
  not checked at phone width in the browser; it relies on its responsive classes.

## Next step

Every spec phase and the Phase 10 follow-ups are done. To publish v0.1.0 (`docs/releasing.md`):

1. Commit and push `main`, and wait for CI.
2. Push the tag `v0.1.0-rc.1`, and wait for the Release workflow.
3. Make the two GHCR packages public (first release only).
4. Install the candidate from its release assets and check both architectures.
5. Push the tag `v0.1.0`.
