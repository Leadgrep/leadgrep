# syntax=docker/dockerfile:1
#
# LeadGrep web app (Next.js standalone server). Build from the repository root:
#   docker build -f apps/web/Dockerfile -t leadgrep-web .
# Usually built through docker-compose.yml. Configuration comes from the environment at runtime;
# no secrets are needed (or baked in) at build time.

ARG NODE_VERSION=26
ARG PNPM_VERSION=10.34.9
ARG TURBO_VERSION=2.11.13

FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION
ENV TURBO_TELEMETRY_DISABLED=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-fund --no-audit pnpm@${PNPM_VERSION}
WORKDIR /app

# 1. Keep only the web app and the workspace packages it depends on.
FROM base AS prune
ARG TURBO_VERSION
RUN npm install --global --no-fund --no-audit turbo@${TURBO_VERSION}
COPY . .
RUN turbo prune @leadgrep/web --docker

# 2. Install dependencies (cached until a package.json or the lockfile changes), then build.
FROM base AS build
COPY --from=prune /app/out/json/ ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /app/out/full/ ./
RUN pnpm turbo run build --filter=@leadgrep/web

# 3. Runtime: the standalone server plus static assets, as a non-root user.
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
CMD ["node", "apps/web/server.js"]
