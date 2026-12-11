# Changelog

All notable changes to LeadGrep are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/). Before 1.0, a minor version may include breaking
changes; they are called out under **Changed**. How releases are made:
[`docs/releasing.md`](docs/releasing.md).

## [Unreleased]

### Added

- **Leads by run and by monitor.** Each lead records the monitor run that found it. On a monitor's
  page, the "New leads" count of a run opens exactly those leads. The inbox has a Monitor filter,
  shows which monitor found each lead, and the API accepts `runId` on `GET …/leads`. A lead's page
  links to its monitor and to the other leads from the same run. Existing leads are linked to their
  runs by the migration.
- **New look.** A redesigned landing page (hero with a product illustration, sources, how it
  works, feature walkthroughs, comparison, self-hosting, FAQ) and a dark theme across the site and
  app: near-black surfaces, a mint green primary, Newsreader serif headings with Geist text, a new
  sidebar and sign-in pages.
- **Inbox preview pane.** Leads are a compact list with a source tile and the short source name
  (no "via SocialCrawl"). Clicking one opens a preview on the right with the score, the reasons,
  the post, the reply draft (draft, redraft, copy) and the status; "Open" goes to the full page. On
  small screens the preview replaces the list.
- **Highest intent first by default.** The inbox and `GET …/leads` now sort by intent score unless
  `sort` is given (it used to be newest discovered).
- **Dashboard charts.** Leads discovered per day over the last 14 days (high intent vs other), leads
  by source, intent scores and pipeline. The statistics now include `leadsByDay`.
- **Separate marketing host (optional).** Set `MARKETING_URL` (e.g. `https://example.com`) next to
  `APP_URL` (e.g. `https://app.example.com`): the landing page stays on the main domain, app paths
  there redirect to `APP_URL`, and `/` on `APP_URL` opens the app. Without it nothing changes.

## [0.1.0] - 2026-12-08

The first release: a complete self-hosted LeadGrep.

### Added

- **Sources.** Hacker News (official search API, no key), plus LinkedIn, X, Reddit, Threads,
  Bluesky, Quora and Stack Overflow through one [SocialCrawl](https://www.socialcrawl.dev) key. X can
  run on a TwexAPI key and Reddit on a redditapis.com key instead.
- **Monitors.** Keywords, match keywords and exclusions per project, polling every 15 minutes to
  once a day, "Run now", backfill runs of up to 30 days, pause and resume, and a run history per
  source. A source that fails does not stop the others.
- **AI intent scoring.** Each new post is scored 1–10 for buying intent, with the problem, the
  reason it fits and key phrases. Gemini or OpenAI, with a server-wide key or each workspace's own.
  Without a key, posts are stored unscored.
- **Reply drafts.** AI-drafted replies to copy and post yourself. LeadGrep never posts for you.
- **Lead inbox.** Filters (source, status, score, project, search), sorting, statuses (new,
  contacted, replied, qualified, won, dismissed) and a history per lead, starting with its
  discovery. Duplicate posts are stored once.
- **Dashboard.** Lead counts, intent score distribution, pipeline by status and recent runs.
- **Workspaces.** Email and password accounts, onboarding, several workspaces per user, and owner,
  admin and member roles.
- **Provider credentials.** Saved per workspace, encrypted with AES-256-GCM, checked against the
  provider before saving and never sent to the browser. Server-wide keys from the environment work
  for every workspace.
- **REST API** under `/api/v1` for workspaces, projects, monitors, runs, leads, providers, AI
  settings and stats, with the same permission checks as the app.
- **Self-hosting.** `docker-compose.yml` with the web app, worker, PostgreSQL and Redis; migrations
  run on start. Images for linux/amd64 and linux/arm64 are published to
  `ghcr.io/leadgrep/leadgrep-web` and `ghcr.io/leadgrep/leadgrep-worker`.

### Known limitations

- Paid sources and AI scoring need your own SocialCrawl and Gemini or OpenAI keys; each search and
  each scored post costs credits with those providers.
- No notifications, CRM or team billing features; those are planned for the managed cloud version.

[Unreleased]: https://github.com/Leadgrep/leadgrep/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Leadgrep/leadgrep/releases/tag/v0.1.0
