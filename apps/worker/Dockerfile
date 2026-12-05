# syntax=docker/dockerfile:1
#
# LeadGrep worker (BullMQ). Build from the repository root:
#   docker build -f apps/worker/Dockerfile -t leadgrep-worker .
# The same image runs database migrations:
#   node node_modules/@leadgrep/database/dist/migrate-cli.js
# Usually built through docker-compose.yml. Configuration comes from the environment at runtime.

ARG NODE_VERSION=26
ARG PNPM_VERSION=10.34.9
ARG TURBO_VERSION=2.11.13

FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global --no-fund --no-audit pnpm@${PNPM_VERSION}
WORKDIR /app

# 1. Keep only the worker and the workspace packages it depends on.
FROM base AS prune
ARG TURBO_VERSION
RUN npm install --global --no-fund --no-audit turbo@${TURBO_VERSION}
COPY . .
RUN turbo prune @leadgrep/worker --docker

# 2. Install dependencies (cached until a package.json or the lockfile changes), build, then
#    collect the worker with production dependencies only (workspace packages copied in).
FROM base AS build
COPY --from=prune /app/out/json/ ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /app/out/full/ ./
RUN pnpm turbo run build --filter=@leadgrep/worker
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter=@leadgrep/worker deploy --prod --legacy --store-dir /pnpm/store /prod/worker

# 3. Runtime, as a non-root user.
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production \
    WORKER_HEALTH_PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /prod/worker ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO- "http://127.0.0.1:${WORKER_HEALTH_PORT}/health" >/dev/null || exit 1
CMD ["node", "dist/index.js"]
