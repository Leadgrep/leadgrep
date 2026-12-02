# Implementation status

_Last updated: 2026-12-02_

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

| Command                                                 | Result                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| `pnpm install`                                          | ✅ no peer-dependency warnings                                        |
| `pnpm format`                                           | ✅                                                                    |
| `pnpm lint`                                             | ✅ 22/22 tasks                                                        |
| `pnpm typecheck`                                        | ✅ 22/22 tasks                                                        |
| `pnpm test`                                             | ✅ 11 test files, 11 tests                                            |
| `pnpm build`                                            | ✅ 12/12 tasks (all `dist/index.js` + `.d.ts`; Next standalone build) |
| Worker `node dist/index.js`                             | ✅ starts; SIGTERM handler exits 0                                    |
| `next start` → `/`, `/api/health`                       | ✅ 200, `{"status":"ok"}`                                             |
| `next dev` (Turbopack) → `/api/health`                  | ✅                                                                    |
| Dist import check (`import("@leadgrep/*")` from worker) | ✅                                                                    |
| `docker compose -f docker-compose.dev.yml config`       | ⚠️ not run: Docker is not installed on the dev machine                |

### Known notes

- **Turborepo cache never hits until the first git commit.** With no `HEAD`, turbo's git hashing fails and
  every task is a cache miss. Resolves itself after the initial commit.
- TypeScript is pinned to 6.0 (typescript-eslint requires `<6.1`); ESLint is pinned to 9 (`eslint-config-next`
  plugins do not support 10, and pnpm reports ESLint 9 as deprecated). Revisit both when the ecosystem catches up.
- `next/font/google` downloads Geist at build time, so Docker builds need network access (or switch to a local font later).
- `apps/web/AGENTS.md` is generated and re-created by `next dev`; keep it committed.
- tsdown `.d.ts` generation takes ~4–5 s per package; enabling `isolatedDeclarations` later would speed it up.

## Next step: Phase 2 (shared foundations)

1. `@leadgrep/types`: domain types (project, monitor, lead, provider, AI).
2. `@leadgrep/validation`: Zod schemas for project / monitor / lead inputs.
3. `@leadgrep/env`: separate server / worker / client env validation.
4. `@leadgrep/security`: AES-256-GCM credential encryption (fail-safe without `ENCRYPTION_KEY`), sanitization, rate limits.
5. `@leadgrep/database`: Drizzle schema for all spec tables, relations, indexes, first migration, seed script.
6. `@leadgrep/auth` (Better Auth + workspace authorization) and `@leadgrep/core` interfaces.
