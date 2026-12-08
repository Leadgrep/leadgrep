# Contributing to LeadGrep

Thanks for your interest in LeadGrep!

> The project is in early development and is not yet accepting external pull requests.
> A Contributor License Agreement (CLA) will be required before external contributions
> can be merged, because LeadGrep is dual-distributed (AGPL self-hosted + commercial cloud).
> Issues and discussion are welcome.

## Development setup

See [`docs/development.md`](docs/development.md).

## Ground rules

- TypeScript strict mode everywhere; validate external input with Zod.
- Business logic belongs in `packages/core`, not in route handlers or React components.
- Shared `@leadgrep/*` packages must not import Next.js, React or anything in `apps/`.
- Never commit secrets, real API keys, or fake data presented as real.
- Add tests alongside features; run `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`
  (and `pnpm test:integration` when touching the database, queues or API) before opening a PR. CI runs
  the same checks plus the Docker images; see [`docs/development.md`](docs/development.md#continuous-integration).
- Note user-facing changes under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md). Releases are
  made by maintainers as described in [`docs/releasing.md`](docs/releasing.md).
