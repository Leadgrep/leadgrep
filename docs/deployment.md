# Deployment (Docker Compose)

`docker-compose.yml` runs a complete LeadGrep instance:

| Service    | Image                              | Role                                                     |
| ---------- | ---------------------------------- | -------------------------------------------------------- |
| `web`      | `ghcr.io/leadgrep/leadgrep-web`    | Next.js app and REST API, published on `WEB_PORT` (3000) |
| `worker`   | `ghcr.io/leadgrep/leadgrep-worker` | Scheduling, provider searches, AI scoring                |
| `migrate`  | same image as `worker`             | Applies database migrations, then exits                  |
| `postgres` | `postgres:17-alpine`               | Database (not published on the host)                     |
| `redis`    | `redis:7-alpine`                   | Job queue (not published on the host)                    |

Start order: PostgreSQL → `migrate` → `web` and `worker` (once Redis is healthy). Migrations are
recorded in the database, so running them on every start is safe.

The web and worker images are published for linux/amd64 and linux/arm64 with every
[release](https://github.com/Leadgrep/leadgrep/releases). `LEADGREP_VERSION` picks the release; it
defaults to the one the compose file belongs to. With `--build`, Compose builds them from a clone
instead (`apps/web/Dockerfile`, `apps/worker/Dockerfile`).

## First start

From a release, only two files are needed:

```bash
mkdir leadgrep && cd leadgrep
curl -fsSLO https://github.com/Leadgrep/leadgrep/releases/download/v0.1.0/docker-compose.yml
curl -fsSL -o .env https://github.com/Leadgrep/leadgrep/releases/download/v0.1.0/env.example
```

From a clone, `cp .env.example .env` instead.

Set in `.env`:

| Variable                                           | Notes                                                                                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                                | Required. Letters and digits only (it is part of a connection URL).                                                                                                                   |
| `AUTH_SECRET`                                      | Required. At least 32 characters.                                                                                                                                                     |
| `ENCRYPTION_KEY`                                   | Required. 32 random bytes, base64. Encrypts provider credentials; keep a copy, see below.                                                                                             |
| `APP_URL`                                          | The address users open, e.g. `https://leads.example.com`. Defaults to `http://localhost:3000`.                                                                                        |
| `MARKETING_URL`                                    | Optional. A separate host for the landing page, e.g. `https://example.com` with `APP_URL=https://app.example.com`. See [below](#marketing-pages-on-their-own-host-optional).          |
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
docker compose up -d               # from a clone: docker compose up -d --build
docker compose ps                  # all services healthy, migrate "Exited (0)"
docker compose logs -f web worker
```

When building unreleased code from a clone, set `LEADGREP_VERSION=dev` in `.env`, so the local
images do not take the name of a published release.

Open `APP_URL` and create an account; the onboarding flow creates the first workspace.

## HTTPS and `APP_URL`

The web app accepts API writes only from `APP_URL`'s origin, so it must be exactly the address in
the browser (scheme, host and port). For anything beyond localhost, put a TLS reverse proxy (Caddy,
nginx, Traefik) in front of `WEB_PORT` and set `APP_URL` to the `https://` address; session cookies
are then marked `Secure` automatically. The proxy must pass the original `Host` header.

`WEB_PORT` is published on all interfaces. When the reverse proxy runs on the same machine, bind it
to localhost only by changing the port mapping to `"127.0.0.1:${WEB_PORT:-3000}:3000"`.

A minimal [Caddy](https://caddyserver.com) setup, which also gets and renews the certificate:

```text
# /etc/caddy/Caddyfile
leads.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

with `APP_URL=https://leads.example.com` in `.env`. Browsers copy text to the clipboard
automatically only on HTTPS (or localhost). Over plain HTTP, "Copy reply" selects the draft for
Ctrl+C instead.

## Marketing pages on their own host (optional)

By default `APP_URL` serves everything: the landing page at `/` and the app. To run the app on a
subdomain and keep the main domain for the marketing pages, set both URLs:

```bash
APP_URL=https://app.example.com
MARKETING_URL=https://example.com
```

and point both names at the web app (for Caddy, list both site addresses or add a second block with
the same `reverse_proxy`). Then:

- on `MARKETING_URL`, the landing page is served; `/sign-in`, `/sign-up`, `/onboarding`, `/w/…` and
  `/api/…` redirect to the same path on `APP_URL`;
- on `APP_URL`, `/` opens the app (your first workspace, onboarding or sign-in);
- sign-in, session cookies and API writes stay on `APP_URL` only;
- `/api/health` answers on any host, and requests on other names (an IP address, a container name)
  are not redirected.

Locally, `*.localhost` names resolve to your machine, so `APP_URL=http://app.localhost:3000` with
`MARKETING_URL=http://localhost:3000` works without editing the hosts file.

## Upgrading

Read the release's entry in [`CHANGELOG.md`](../CHANGELOG.md) and take a backup first (see below):
migrations only go forward, so going back to an older release means restoring that backup.

From a release, set `LEADGREP_VERSION` in `.env` to the new version (or download the new release's
`docker-compose.yml`), then:

```bash
docker compose pull
docker compose up -d
```

From a clone:

```bash
git pull
docker compose up -d --build
```

`migrate` applies new migrations, then `web` and `worker` restart. The
worker gets 60 seconds to finish running jobs. A job cut off by the restart is picked up again by
the new worker; if that happens repeatedly, its run is marked failed in the monitor's run history.

## Backups

All state lives in two volumes: `postgres-data` (everything that matters) and `redis-data` (the job
queue, which can be rebuilt). Back up PostgreSQL with:

```bash
docker compose exec -T postgres pg_dump --clean --if-exists -U leadgrep leadgrep > leadgrep-$(date +%F).sql
```

Restore one (it replaces the current data, also on a new server after a first start):

```bash
docker compose stop web worker
docker compose exec -T postgres psql -U leadgrep -d leadgrep -q -v ON_ERROR_STOP=1 --single-transaction < leadgrep-2026-12-08.sql > /dev/null
docker compose up -d
```

The restore runs in one transaction: if it fails, nothing changes. Restore into the same release
the backup came from or a newer one; `migrate` then brings it up to date.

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

- Published images carry OCI labels (source, version, revision, license). They are built by
  `.github/workflows/release.yml` from the tagged commit; see [`releasing.md`](releasing.md).

Build an image on its own with `docker build -f apps/web/Dockerfile -t ghcr.io/leadgrep/leadgrep-web:dev .`
(or `apps/worker/Dockerfile`).

## Stopping and removing

```bash
docker compose down        # stop; data is kept in the volumes
docker compose down -v     # stop and delete all data
```
