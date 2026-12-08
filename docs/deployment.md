# Deployment (Docker Compose)

`docker-compose.yml` runs a complete LeadGrep instance:

| Service    | Image                               | Role                                                     |
| ---------- | ----------------------------------- | -------------------------------------------------------- |
| `web`      | built from `apps/web/Dockerfile`    | Next.js app and REST API, published on `WEB_PORT` (3000) |
| `worker`   | built from `apps/worker/Dockerfile` | Scheduling, provider searches, AI scoring                |
| `migrate`  | same image as `worker`              | Applies database migrations, then exits                  |
| `postgres` | `postgres:17-alpine`                | Database (not published on the host)                     |
| `redis`    | `redis:7-alpine`                    | Job queue (not published on the host)                    |

Start order: PostgreSQL → `migrate` → `web` and `worker` (once Redis is healthy). Migrations are
recorded in the database, so running them on every start is safe.

## First start

```bash
cp .env.example .env
```

Set in `.env`:

| Variable                                           | Notes                                                                                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                                | Required. Letters and digits only (it is part of a connection URL).                                                                                                                   |
| `AUTH_SECRET`                                      | Required. At least 32 characters.                                                                                                                                                     |
| `ENCRYPTION_KEY`                                   | Required. 32 random bytes, base64. Encrypts provider credentials; keep a copy, see below.                                                                                             |
| `APP_URL`                                          | The address users open, e.g. `https://leads.example.com`. Defaults to `http://localhost:3000`.                                                                                        |
| `AI_PROVIDER`, `GEMINI_API_KEY` / `OPENAI_API_KEY` | Optional server-wide key. Workspaces can also add their own in Settings; without either, posts are stored unscored.                                                                   |
| `SOCIALCRAWL_API_TOKEN`                            | Optional server-wide key for every paid source (LinkedIn, X, Reddit, Threads, Bluesky, Quora, Stack Overflow). Workspaces can save their own under Providers. Hacker News needs none. |
| `TWEX_API_KEY`, `REDDIT_API_KEY`                   | Optional standalone keys for X and Reddit. Used when `TWITTER_API_PROVIDER=twexapi` / `REDDIT_API_PROVIDER=redditapis`, or when there is no SocialCrawl key.                          |
| `WEB_PORT`                                         | Optional host port for the web app (default 3000).                                                                                                                                    |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"    # POSTGRES_PASSWORD
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" # AUTH_SECRET, ENCRYPTION_KEY
```

Compose refuses to start while a required value is missing. It sets `NODE_ENV=production`,
`DATABASE_URL` and `REDIS_URL` for the containers itself, so the development values of those in
`.env` do not apply.

```bash
docker compose up -d --build
docker compose ps                  # all services healthy, migrate "Exited (0)"
docker compose logs -f web worker
```

Open `APP_URL` and create an account; the onboarding flow creates the first workspace.

## HTTPS and `APP_URL`

The web app accepts API writes only from `APP_URL`'s origin, so it must be exactly the address in
the browser (scheme, host and port). For anything beyond localhost, put a TLS reverse proxy (Caddy,
nginx, Traefik) in front of `WEB_PORT` and set `APP_URL` to the `https://` address; session cookies
are then marked `Secure` automatically. The proxy must pass the original `Host` header.

`WEB_PORT` is published on all interfaces. When the reverse proxy runs on the same machine, bind it
to localhost only by changing the port mapping to `"127.0.0.1:${WEB_PORT:-3000}:3000"`.

## Upgrading

```bash
git pull
docker compose up -d --build
```

The images are rebuilt, `migrate` applies new migrations, then `web` and `worker` restart. The
worker gets 60 seconds to finish running jobs. A job cut off by the restart is picked up again by
the new worker; if that happens repeatedly, its run is marked failed in the monitor's run history.

## Backups

All state lives in two volumes: `postgres-data` (everything that matters) and `redis-data` (the job
queue, which can be rebuilt). Back up PostgreSQL with:

```bash
docker compose exec -T postgres pg_dump -U leadgrep leadgrep > leadgrep-$(date +%F).sql
```

Keep `ENCRYPTION_KEY` with the backup: stored provider credentials cannot be decrypted without it.
Changing it means re-entering those credentials.

## Health checks

Both images define Docker health checks:

- web: `GET /api/health` on port 3000
- worker: `GET /health` on port 3001 (inside the container), which also checks PostgreSQL and Redis

## Images

- Multi-stage builds from the repository root with `turbo prune`, so each image contains only its
  app and the workspace packages it uses. No secrets are needed or stored at build time.
- Both run as the unprivileged `node` user on `node:26-alpine`.
- The web image is the Next.js standalone server; the worker image holds production dependencies
  only (`pnpm deploy --prod`).

Build an image on its own with `docker build -f apps/web/Dockerfile -t leadgrep-web .` (or
`apps/worker/Dockerfile`).

## Stopping and removing

```bash
docker compose down        # stop; data is kept in the volumes
docker compose down -v     # stop and delete all data
```
