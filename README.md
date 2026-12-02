# LeadGrep

**Open-source social intent lead discovery.** LeadGrep monitors public conversations
(Hacker News, Reddit, X, LinkedIn via compatible providers, and the open web) for people
describing problems your product solves, scores their buying intent with AI, and
collects qualified opportunities in a single lead inbox.

> **Status: early development.** The monorepo foundation is in place; the discovery
> pipeline, providers, AI scoring and dashboard are being implemented. See
> [`docs/implementation-status.md`](docs/implementation-status.md).

## Self-hosted vs. managed cloud

|                                             | Self-hosted (this repository)  | Managed cloud (future, separate) |
| ------------------------------------------- | ------------------------------ | -------------------------------- |
| License                                     | AGPL-3.0                       | Commercial                       |
| Infrastructure                              | You deploy it (Docker Compose) | Hosted by LeadGrep               |
| API credentials                             | Bring your own keys            | Managed                          |
| Core discovery, AI scoring, lead inbox      | ✅                             | ✅                               |
| Billing, team seats, CRM/Slack integrations | —                              | ✅                               |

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

## Local development

Requirements: Node.js 24+ (see `.nvmrc`), pnpm 10 (`corepack enable`), Docker (for PostgreSQL and Redis).

```bash
cp .env.example .env          # then set AUTH_SECRET and ENCRYPTION_KEY
docker compose -f docker-compose.dev.yml up -d
pnpm install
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
