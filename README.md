# LeadGrep

[![CI](https://github.com/Leadgrep/leadgrep/actions/workflows/ci.yml/badge.svg)](https://github.com/Leadgrep/leadgrep/actions/workflows/ci.yml)

**Open-source social intent lead discovery.** LeadGrep monitors public conversations for people
describing problems your product solves, scores their buying intent with AI, and collects
qualified opportunities in a single lead inbox.

> **Status: early development.** Discovery on eight sources, AI scoring and reply drafts (Gemini or
> OpenAI), the web app and Docker deployment work today. See
> [`docs/implementation-status.md`](docs/implementation-status.md).

## Sources

| Source                                                       | How                                                 | Key                                      |
| ------------------------------------------------------------ | --------------------------------------------------- | ---------------------------------------- |
| Hacker News                                                  | Official Algolia search API                         | None                                     |
| LinkedIn, X, Reddit, Threads, Bluesky, Quora, Stack Overflow | [SocialCrawl](https://www.socialcrawl.dev), one key | `SOCIALCRAWL_API_TOKEN` or per workspace |

SocialCrawl is paid per call (new accounts get 100 free credits). X can also run on a TwexAPI key and
Reddit on a redditapis.com key instead. Keys are stored encrypted and never sent to the browser.
LeadGrep never posts on your behalf: it drafts replies for you to edit and post yourself.

## Self-hosted vs. managed cloud

|                                             | Self-hosted (this repository)  | Managed cloud      |
| ------------------------------------------- | ------------------------------ | ------------------ |
| License                                     | AGPL-3.0                       | Commercial         |
| Infrastructure                              | You deploy it (Docker Compose) | Hosted by LeadGrep |
| API credentials                             | Bring your own keys            | Managed            |
| Core discovery, AI scoring, lead inbox      | ✅                             | ✅                 |
| Billing, team seats, CRM/Slack integrations | —                              | ✅                 |

The self-hosted product is fully functional on its own and never requires a LeadGrep subscription.

## Tech stack

pnpm workspaces · Turborepo · TypeScript · Next.js (App Router, Turbopack) · Tailwind CSS ·
shadcn/ui · PostgreSQL + Drizzle ORM · Redis + BullMQ · Better Auth · Zod · Vitest

## Repository layout

```text
apps/
  web/          Next.js app: dashboard, lead inbox, settings, REST API
  worker/       BullMQ background worker: scheduling, provider searches, AI scoring
packages/
  config/       shared tsconfig + ESLint presets
  types/        shared domain types
  validation/   Zod schemas
  env/          validated environment configuration
  security/     credential encryption, sanitization, rate limits
  database/     Drizzle schema, migrations, repositories
  auth/         authentication + workspace authorization
  core/         framework-agnostic business logic
  providers/    source provider contracts + adapters (Hacker News, SocialCrawl, …)
  ai/           AI provider abstraction, intent scoring, reply drafts
  queue/        BullMQ queues and job definitions
infra/          scripts (Docker smoke test); Dockerfiles live in apps/*
docs/           documentation
```

## Self-hosting with Docker

From a [release](https://github.com/Leadgrep/leadgrep/releases) (no clone or build; images for
amd64 and arm64):

```bash
mkdir leadgrep && cd leadgrep
curl -fsSLO https://github.com/Leadgrep/leadgrep/releases/download/v0.1.0/docker-compose.yml
curl -fsSL -o .env https://github.com/Leadgrep/leadgrep/releases/download/v0.1.0/env.example
# edit .env: set POSTGRES_PASSWORD, AUTH_SECRET, ENCRYPTION_KEY, APP_URL, an AI key
# and SOCIALCRAWL_API_TOKEN (or add both keys per workspace in the app)
docker compose up -d
```

From a clone, `cp .env.example .env`, then `docker compose up -d --build` builds the images from
source.

Open `APP_URL` (default http://localhost:3000) and create an account. Migrations run automatically.
See [`docs/deployment.md`](docs/deployment.md) for configuration, HTTPS, upgrades and backups, and
[`CHANGELOG.md`](CHANGELOG.md) for what each release contains.

## Local development

Requirements: Node.js 24+ (`.nvmrc` pins 26), pnpm 10, Docker (for PostgreSQL and Redis).

```bash
cp .env.example .env          # then set AUTH_SECRET and ENCRYPTION_KEY
docker compose -f docker-compose.dev.yml up -d
pnpm install
pnpm build                    # build the shared packages once
pnpm db:migrate
pnpm dev                      # web on http://localhost:3000 + worker
```

Common tasks:

```bash
pnpm build        # build every package and app (Turborepo, dependency-ordered)
pnpm typecheck
pnpm lint
pnpm test
pnpm format
```

See [`docs/development.md`](docs/development.md) for details.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GNU Affero General Public License v3.0](LICENSE).
