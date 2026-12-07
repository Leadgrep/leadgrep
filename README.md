# LeadGrep

[![CI](https://github.com/Leadgrep/leadgrep/actions/workflows/ci.yml/badge.svg)](https://github.com/Leadgrep/leadgrep/actions/workflows/ci.yml)

**Open-source social intent lead discovery.** LeadGrep monitors public conversations for people
describing problems your product solves, scores their buying intent with AI, and collects
qualified opportunities in a single lead inbox.

> **Status: early development.** Hacker News, Reddit (via redditapis.com) and X (via twitterapi.io,
> SocialData or TwexAPI) discovery, AI scoring and reply drafts (Gemini or OpenAI), the web app and
> Docker deployment work today. LinkedIn (via compatible providers) and the open web are being added. See [`docs/implementation-status.md`](docs/implementation-status.md).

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
  web/          Next.js app — dashboard, lead inbox, REST API
  worker/       BullMQ background worker
packages/
  config/       shared tsconfig + ESLint presets
  types/        shared domain types
  validation/   Zod schemas
  env/          validated environment configuration
  security/     credential encryption, sanitization, rate limits
  database/     Drizzle schema, migrations, repositories
  auth/         authentication + workspace authorization
  core/         framework-agnostic business logic
  providers/    source provider contracts + adapters
  ai/           AI provider abstraction + intent scoring
  queue/        BullMQ queues and job definitions
infra/          Docker, scripts, monitoring
docs/           documentation
```

## Self-hosting with Docker

```bash
cp .env.example .env    # set POSTGRES_PASSWORD, AUTH_SECRET, ENCRYPTION_KEY, APP_URL and an AI key
docker compose up -d --build
```

Open `APP_URL` (default http://localhost:3000) and create an account. Migrations run automatically.
See [`docs/deployment.md`](docs/deployment.md) for configuration, HTTPS, upgrades and backups.

## Local development

Requirements: Node.js 24+ (see `.nvmrc`), pnpm 10, Docker (for PostgreSQL and Redis).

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
