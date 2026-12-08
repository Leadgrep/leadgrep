# @leadgrep/web

Next.js 16 (App Router, Turbopack, Cache Components) application: sign-in/up, onboarding, the
workspace app (overview, lead inbox and detail, projects, monitors, provider and workspace
settings) and the REST API. Business logic lives in `@leadgrep/core`; pages and route handlers
stay thin.

```bash
pnpm --filter @leadgrep/web dev                # http://localhost:3000
pnpm --filter @leadgrep/web build              # standalone production build
pnpm --filter @leadgrep/web test               # unit tests
pnpm --filter @leadgrep/web test:integration   # API tests (Docker PostgreSQL + Redis)
```

## Layout

| Path                      | What                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `src/server/container.ts` | Composition root: repositories, core services, providers, AI status.                  |
| `src/server/runtime.ts`   | Builds the container once from the environment (database, Redis queue, rate limiter). |
| `src/server/session.ts`   | Data access for pages: `requireUser`, `requireWorkspace(slug)`.                       |
| `src/server/api/`         | Route-handler helpers (`userRoute`, `workspaceRoute`) and the error format.           |
| `src/app/api/v1/`         | REST API. `src/app/api/auth/` is Better Auth.                                         |
| `src/app/w/[slug]/`       | Workspace pages.                                                                      |
| `src/proxy.ts`            | Redirects visitors without a session cookie to sign-in.                               |

Reads happen in server components through `session.ts`; every change goes through the REST API
(`src/lib/api-client.ts`, `src/hooks/use-api-action.ts`), so the browser and API clients share one
set of checks.

## REST API

All endpoints are under `/api/v1` and need a session cookie. Responses are `{ "data": ... }`
(lists add `"pagination"`); errors are `{ "error": { "code", "message", "fields"? } }`.

| Endpoint                                                 | Methods                                         |
| -------------------------------------------------------- | ----------------------------------------------- |
| `/me`, `/system`                                         | GET                                             |
| `/workspaces`                                            | GET, POST                                       |
| `/workspaces/:id`                                        | GET, PATCH                                      |
| `/workspaces/:id/stats?timezone=`                        | GET                                             |
| `/workspaces/:id/projects[/:projectId]`                  | GET, POST / GET, PATCH, DELETE                  |
| `/workspaces/:id/monitors[/:monitorId]`                  | GET, POST / GET, PATCH, DELETE                  |
| `/workspaces/:id/monitors/:monitorId/{pause,resume,run}` | POST (`run`: optional `{"backfillDays": 1–30}`) |
| `/workspaces/:id/monitors/:monitorId/runs`               | GET                                             |
| `/workspaces/:id/leads[/:leadId]`                        | GET / GET, PATCH (status)                       |
| `/workspaces/:id/leads/:leadId/events`                   | GET                                             |
| `/workspaces/:id/leads/:leadId/generate-reply`           | POST (AI reply draft)                           |
| `/workspaces/:id/ai`                                     | GET, PUT, DELETE (AI key)                       |
| `/workspaces/:id/providers`                              | GET                                             |
| `/workspaces/:id/providers/:providerId/credentials`      | PUT, DELETE                                     |
| `/workspaces/:id/providers/:providerId/validate`         | POST                                            |

`:providerId` is a provider id or the shared account id `socialcrawl` (one key for every
SocialCrawl source). Writes must come from `APP_URL`'s origin and are rate limited per user; see `docs/security.md`.
