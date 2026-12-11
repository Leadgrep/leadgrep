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

## Web app

Open http://localhost:3000 (or the port `next dev` prints if 3000 is taken; then set `APP_URL` to
match, because API writes must come from that origin). To try the app on its own subdomain, set
`APP_URL=http://app.localhost:3000` (and `NEXT_PUBLIC_APP_URL`) with
`MARKETING_URL=http://localhost:3000` and restart `pnpm dev`: the app is then at
http://app.localhost:3000 and http://localhost:3000 shows the landing page (see
[deployment](deployment.md#marketing-pages-on-their-own-host-optional)). With the seed you can sign in as
`dev@example.com` / `leadgrep-dev-password`; otherwise sign up and the onboarding flow creates a
workspace, project and monitor.

"Run now" on a monitor queues a job, so the worker must be running (`pnpm dev` starts both). Pages
showing a queued or running run refresh themselves until it finishes. Next to it, "Backfill 7/14/30
days" runs once over that window instead of from the last run (API: `POST …/monitors/{id}/run` with
`{"backfillDays": 30}`); the incremental cursor keeps moving forward. Paid sources charge for the
extra pages.

A monitor's **keywords** are searched on each source, and a post must contain one of them exactly.
Optional **match keywords** replace that second rule: posts are kept if they mention any of them.
Use them for sources that match loosely (LinkedIn): search "crm recommendations", match "crm".

The web server reads the repository's root `.env` (merged in `apps/web/next.config.ts`); real
environment variables win.

If pages keep reloading on their own (the browser console repeats `[Fast Refresh] rebuilding` and
the terminal repeats `Compiled in 1ms`), something inside `apps/web` keeps changing. A common cause
is redirecting the dev server's output to a log file inside `apps/web`: every log line triggers a
rebuild and a reload, which writes another log line. Write logs outside the app folder. If nothing
there is changing, stop `next dev`, delete `apps/web/.next/dev` and start it again.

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
and an hourly stale-run cleanup. It processes three queues: `monitor-scheduling` (tick + dispatch),
`provider-search` (the discovery pipeline) and `maintenance`. Built-in providers: **Hacker News** (no key needed) and, with one
**SocialCrawl** key (`SOCIALCRAWL_API_TOKEN`, or saved once under Providers), **LinkedIn**, **X**,
**Reddit**, **Threads**, **Bluesky**, **Quora** and **Stack Overflow**. X can also use TwexAPI and
Reddit redditapis.com as standalone alternatives: SocialCrawl stays
the default, and `TWITTER_API_PROVIDER` / `REDDIT_API_PROVIDER` pick another service.

AI scoring uses `AI_PROVIDER` (`gemini` or `openai`) with `GEMINI_API_KEY` / `OPENAI_API_KEY` and an
optional `AI_MODEL` (defaults: `gemini-flash-latest`, `gpt-5.4-mini`). Without a key, posts that match
a monitor's keywords are stored as **unscored** leads and the worker logs a warning.

`ENABLE_MOCK_PROVIDER=true` registers the `mock` provider, which generates fake posts labelled
`[MOCK DATA]` for offline development. The worker refuses to start with it when `NODE_ENV=production`.

Live tests against the real services are opt-in. Hacker News needs no key; the AI, SocialCrawl,
TwexAPI and redditapis.com tests run only for the keys set in `.env`, and the paid ones spend a few
credits (SocialCrawl: about 25 for all of its tests):

```bash
LEADGREP_LIVE_TESTS=1 pnpm test:integration
```

## Tests

```bash
pnpm test               # unit tests (no services needed)
pnpm test:integration   # needs Docker PostgreSQL + Redis and the root .env
```

The web API integration tests (`apps/web/src/server/api/api.integration.test.ts`) call the route
handlers directly with a real database and Better Auth sessions; the queue is a recording fake.

Integration tests create a temporary database per test file (`leadgrep_test_*`, dropped afterwards) and
use random BullMQ prefixes (`leadgrep-test-*`, obliterated afterwards), so they never touch dev data.

Integration tests skip themselves when `DATABASE_URL`, `REDIS_URL` or `ENCRYPTION_KEY` is missing.
`LEADGREP_REQUIRE_SERVICES=1` turns that into a startup error instead (CI sets it).

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main` and on every pull request:

| Job           | What it runs                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`       | `pnpm format:check`, then `build`, `lint`, `typecheck` and unit tests, on Node 26 (`.nvmrc`) and Node 24 (the oldest `engines` allows)                                            |
| `integration` | `pnpm test:integration` against PostgreSQL 17 and Redis 7 service containers, with per-run secrets and `LEADGREP_REQUIRE_SERVICES=1`                                              |
| `docker`      | Builds both images (layer cache in GitHub Actions), then `infra/scripts/docker-smoke-test.sh` starts `docker-compose.yml` and checks health, pages, the `/w` redirect and sign-up |

No repository secrets are used, so CI runs the same for pull requests from forks. The live tests
(`LEADGREP_LIVE_TESTS=1`, real Hacker News, AI and paid provider APIs) are not part of CI. Third-party actions are
pinned to commit SHAs; Dependabot (`.github/dependabot.yml`) proposes updates weekly.

Run the smoke test locally after building the images:

```bash
docker build -f apps/web/Dockerfile -t ghcr.io/leadgrep/leadgrep-web:ci .
docker build -f apps/worker/Dockerfile -t ghcr.io/leadgrep/leadgrep-worker:ci .
LEADGREP_VERSION=ci bash infra/scripts/docker-smoke-test.sh   # "leadgrep-smoke" project, port 3080, ignores .env
```

Releases are built and published by `.github/workflows/release.yml`; see
[`releasing.md`](releasing.md).
