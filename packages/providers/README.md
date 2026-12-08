# @leadgrep/providers

Source provider contracts, registry, errors, HTTP helper and adapters.

| Provider        | Status       | Notes                                                                                             |
| --------------- | ------------ | ------------------------------------------------------------------------------------------------- |
| `hackernews`    | stable       | Public Algolia HN Search API, no key. Phrase search per keyword, no typo tolerance, URLs ignored. |
| `linkedin`      | experimental | LinkedIn posts through SocialCrawl (5 credits per page of about 10 posts).                        |
| `reddit`        | experimental | Reddit posts through SocialCrawl (default, 1 credit per 25 posts) or redditapis.com.              |
| `x`             | experimental | X (Twitter) through SocialCrawl (default), twitterapi.io, SocialData or TwexAPI.                  |
| `threads`       | experimental | Threads posts through SocialCrawl (1 credit per page of about 15 posts).                          |
| `bluesky`       | experimental | Bluesky posts through SocialCrawl (1 credit per call).                                            |
| `quora`         | experimental | Quora questions through SocialCrawl (5 credits per keyword and run, up to 10 questions).          |
| `stackoverflow` | experimental | Stack Overflow questions through SocialCrawl (1 credit per keyword and run, up to 30).            |
| `mock`          | dev          | Fake posts labelled `[MOCK DATA]`, example.com links. Only with `ENABLE_MOCK_PROVIDER=true`.      |

### SocialCrawl: one key for every paid source

[SocialCrawl](https://www.socialcrawl.dev) searches many platforms with one key, so a workspace
saves that key once and LinkedIn, X, Reddit, Threads, Bluesky, Quora and Stack Overflow all work.
Hacker News keeps its free official API.

- **Account.** `socialcrawl/account.ts` registers SocialCrawl as a credential account
  (`ProviderRegistry.registerAccount`). Its key is stored encrypted like a provider's, under the
  account id `socialcrawl` (`PUT /api/v1/workspaces/:id/providers/socialcrawl/credentials`, then
  `POST …/socialcrawl/validate`). Providers that can use it name it as their `credentialAccount`.
- **Which key a search uses** (core's `createCredentialResolver`):
  1. the provider's own saved key (e.g. an X key for twitterapi.io);
  2. the workspace's SocialCrawl key, passed with `configuration.service = "socialcrawl"`;
  3. the server's keys from the environment.
- **Server key.** `SOCIALCRAWL_API_TOKEN` is offered to every SocialCrawl source, X and Reddit
  included: SocialCrawl is the default. The standalone keys (`TWITTER_API_KEY`,
  `SOCIALDATA_API_KEY`, `TWEX_API_KEY`, `REDDIT_API_KEY`) are used only when
  `TWITTER_API_PROVIDER` / `REDDIT_API_PROVIDER` picks their service, or when no SocialCrawl key is
  set.
- **Shared code** (`socialcrawl/`):
  - `client.ts`: base URL, `x-api-key`, the free `GET /v1/credits/balance` key check and
    SocialCrawl's statuses;
  - `unified.ts`: the unified post format every platform returns (`data.items[].post` with `id`,
    `url`, `content.text`, `author`, `engagement`, `published_at`, `ext`; paging in `pagination`);
  - `source.ts`: `createSocialCrawlSourceProvider(source)`, the search loop for platforms that exist
    only through SocialCrawl. Adding one is a `SocialCrawlSource` file in
    `adapters/socialcrawl-sources/`.
- **Errors.** 429 and 5xx are retried up to 4 times (`Retry-After` honoured; failed calls are
  refunded). 401/403 (bad key), 402 (balance too low) and 400/422 fail at once. An unexpected
  response body is not retried, because a retry would pay again.
- **Endpoints**, from SocialCrawl's docs (`/llms-<platform>.txt`) and checked live on 2026-12-08:

| Source         | Endpoint                        | Parameters LeadGrep sends                        | Paging                               | Cap per run (backfill)           |
| -------------- | ------------------------------- | ------------------------------------------------ | ------------------------------------ | -------------------------------- |
| X              | `GET /v1/twitter/search/tweets` | `query` (X syntax), `sort=latest`, `since`       | `cursor`                             | 5 pages per query                |
| Reddit         | `GET /v1/reddit/search`         | `query` (quoted phrase), `sort=new`, `timeframe` | `cursor`                             | 10 keywords × 2 pages            |
| LinkedIn       | `GET /v1/linkedin/search/posts` | see below                                        | `cursor`                             | 5 keywords × 2 pages (3)         |
| Threads        | `GET /v1/threads/search`        | `query`, `start_date`                            | `cursor`                             | 5 keywords × 2 pages (3)         |
| Bluesky        | `GET /v1/bluesky/search`        | `query`, `sort=latest`, `since`, `until`         | none: `until` = the oldest post seen | 5 keywords × 2 calls (3)         |
| Quora          | `GET /v1/quora/search`          | `query`, `time` (day … all), `limit=10`          | none                                 | 5 keywords × 1 call (25 credits) |
| Stack Overflow | `GET /v1/stackoverflow/search`  | `query`, `sort=creation`, `since`, `limit=30`    | none                                 | 5 keywords × 1 call              |

- **Source notes.**
  - **Threads**: posts and replies. A post is kept only with a valid `threads.com/@user/post/<code>`
    link, since the numeric id cannot rebuild one.
  - **Bluesky**: search matches every word of a keyword, so short, specific keywords find the most.
    Links are rebuilt from the handle and post id.
  - **Quora**: questions only, with no author. Questions on other `*.quora.com` subdomains (Spaces,
    mostly spam) are dropped. The slowest source: a call can take a minute.
  - **Stack Overflow**: the title becomes the lead's title, and title plus excerpt its content.
    Metadata: `score`, `tags`, `answered`.
  - Every SocialCrawl post records `metadata.via = "SocialCrawl"`, shown as "Threads via SocialCrawl".
- **Tests.** Unit tests: `socialcrawl/socialcrawl.test.ts`. Live tests (opt-in, about 9 credits):
  `adapters/socialcrawl-sources/socialcrawl-sources.integration.test.ts`.

### LinkedIn through a third-party API

LinkedIn has no public search API, so the `linkedin` provider goes through a third-party service,
built the same way as X's and Reddit's: `adapters/linkedin/provider.ts` (service choice, paging,
date filter, post → lead) and one file per service implementing `LinkedInSearchService`.

- **SocialCrawl** (`socialcrawl`; the shared client above), endpoints from its docs (https://www.socialcrawl.dev/llms-linkedin.txt)
  and OpenAPI spec: `GET /v1/linkedin/search/posts` (`query`, `sort_by=date_posted`, `date_posted`,
  `since`, `cursor`, `judgments=off`; `sort_by=relevance` for backfills) and the free `GET /v1/credits/balance` for the key check. The
  key travels in `x-api-key`. A page of about 10 posts costs 5 credits; a page emptied by `since` is
  free and 5xx answers are refunded. New accounts get 100 free credits.
- One date-sorted search per keyword (lower-cased and quoted so it cannot form LinkedIn's `AND`/`OR`/
  `NOT` operators), limited by LinkedIn's narrowest date filter and `since`. LinkedIn matches loosely
  (quotes do not force an exact phrase); LeadGrep's own keyword filter decides what becomes a lead,
  so exact multi-word phrases match few LinkedIn posts. Search specific phrases and set the
  monitor's **match keywords** to the category (e.g. `crm`, `hubspot`) to keep every result that
  mentions it.
- Backfill runs (`mode: "backfill"`, from "Backfill N days") read the most relevant posts of the
  window instead of the newest: `sort_by=relevance` with `since`, up to 3 pages per keyword.
- Cost cap: 5 keywords and 2 pages per run (50 credits at most; backfill: 3 pages, 75 credits);
  paging stops at a page `since` cut short (date order only) and once the run holds `limit` posts,
  so no paid post is dropped. Keep LinkedIn monitors few and slow.
- Links are the post's `linkedin.com/feed/update/urn:li:activity:<id>` URL (validated, else rebuilt
  from the id); author profile links are kept only when they are `linkedin.com/in|company/…`.
  Metadata: `authorHeadline`, `authorType`, `likes`, `numComments`, `shares`, `via`.
- 429 and 5xx are retried up to 4 times (`Retry-After` honoured); 401/403 (bad key), 402 (no
  credits) and 400/422 fail at once. An unexpected response body is not retried: retrying would pay
  for the same pages again.
- Server key: `SOCIALCRAWL_API_TOKEN`, offered to every workspace without its own key; or the
  workspace's SocialCrawl key.

### Reddit through a third-party API

Reddit's official API is closed to most new applications, so the `reddit` provider goes through a
third-party service, built the same way as X's: `adapters/reddit/provider.ts` (service choice, paging,
date filter, post → lead) and one file per service implementing `RedditSearchService`:

- **SocialCrawl** (`socialcrawl`, the default; `reddit/socialcrawl.ts`): `GET /v1/reddit/search` with
  the same quoted phrase, `sort=new`, `timeframe` and `cursor`; 1 credit per page of 25 posts. Title
  (`ext.title`), body (`ext.selftext`), subreddit, flair and permalink come from the unified format.
  Keys saved before the service choice existed stay on redditapis.com.

- **redditapis.com** (`redditapis`), endpoints from its OpenAPI spec
  (https://docs.redditapis.com/openapi.json): `GET /api/reddit/search` (`q`, `sort=new`, `t`,
  `limit=100`, `after`, `include_bodies=true`) and the free `GET /account/me` as the key check;
  `Authorization: Bearer <key>`. $0.0015 per search call (or one read of a plan); 429, 402 and 5xx
  answers are not billed.
- Each keyword is one exact-phrase search (`"crm alternative"`; quotes, parentheses, colons and
  leading `-` are stripped from user input). Reddit ignored `"a" OR "b"` in testing, so keywords are
  not combined. Up to 10 keywords and 2 pages of 100 per run.
- The service serves `sort=new` as best matches inside the time window, so the provider uses the
  narrowest window covering `since` (`hour` … `year`, `all`) and drops older posts itself.
- Posts only (not comments). Title and body (markdown, entities decoded) become the lead; removed
  bodies fall back to the title. Links are `https://www.reddit.com/r/<sub>/comments/<id>/…` built from
  a validated permalink. Metadata: `subreddit`, `score`, `numComments`, `upvoteRatio`, `flair`,
  `linkedUrl` (link posts), `via`.
- 429 and 5xx are retried up to 4 times, 2 s apart or after `Retry-After`; 401/403 (bad key), 402
  (no credits) and 400 fail at once with a message.
- Server key: `SOCIALCRAWL_API_TOKEN` by default; `REDDIT_API_KEY` (redditapis.com) when
  `REDDIT_API_PROVIDER=redditapis` or when no SocialCrawl key is set.
- Shared with X: `createServiceHttp` (`http/service-http.ts`) sends a service's auth headers, retries
  429/5xx and turns its documented statuses into clear errors.

### X (Twitter): one provider, several search services

There is no affordable official API for searching X, so the `x` provider goes through a third-party
service. Each workspace picks one in its X settings (`configuration.service`, a dropdown next to the
key). SocialCrawl is the default and needs no X key when the workspace saved its SocialCrawl key;
keys saved before the choice existed are twitterapi.io keys.

| Service (`service`)          | Search endpoint                                                               | Auth                    | Key check                            | Price (their docs)                 |
| ---------------------------- | ----------------------------------------------------------------------------- | ----------------------- | ------------------------------------ | ---------------------------------- |
| SocialCrawl (`socialcrawl`)  | `GET /v1/twitter/search/tweets` (`query`, `sort=latest`, `since`, `cursor`)   | `x-api-key` header      | `GET /v1/credits/balance` (free)     | 1 credit per page of ~20 tweets    |
| twitterapi.io (`twitterapi`) | `GET /twitter/tweet/advanced_search` (`query`, `queryType=Latest`, `cursor`)  | `x-api-key` header      | `GET /oapi/my/info`                  | ~$0.15 per 1,000 tweets            |
| SocialData (`socialdata`)    | `GET /twitter/search` (`query`, `type=Latest`, `cursor`)                      | `Authorization: Bearer` | a search that matches nothing (free) | $0.20 per 1,000; empty/failed free |
| TwexAPI (`twexapi`)          | `POST /twitter/advanced_search/page` (`searchTerms`, `sortBy`, `next_cursor`) | `Authorization: Bearer` | `GET /balance`                       | ~$0.20 per 1,000; failed free      |

- Layout: `adapters/x/provider.ts` (the provider: service choice, retries, paging, error messages),
  `shared.ts` (query building, dates, tweet → post), and one file per service implementing
  `XSearchService` (`service.ts`): its auth header, a Zod schema for its tweet format, one search
  page, a cheap key check and the meaning of its HTTP statuses. Adding a service is one more such file
  plus an entry in `X_SEARCH_SERVICES` and `X_SERVICE_IDS`.
- All four accept X's search syntax (SocialCrawl receives `since_time:` as its `since` parameter). Keywords become one `(term OR term …)` query (multi-word
  keywords as exact phrases, query syntax stripped from user input), plus `-excluded` terms and
  `since_time:<unix>` for incremental sync, split into several queries if longer than 512 characters.
  Up to 5 pages of ~20 tweets per query and run. Tweet ids are the same on every service, so switching
  services does not duplicate leads.
- Retweets are skipped. `t.co` links are expanded where the service maps them (twitterapi.io,
  SocialData); TwexAPI only lists expanded URLs, which are kept in `metadata.links`. Each post records
  the service in `metadata.via`, shown as "X (Twitter) via SocialData".
- 429 and 5xx answers (twitterapi.io's frequent 503, SocialData's "Failed to fetch data from
  Twitter" 500, TwexAPI's 429) are retried up to 4 times, 5.5 s (twitterapi.io) or 3 s apart or
  after `Retry-After`; then the run fails as retryable and the queue retries it. Bad keys, missing
  credits and rejected queries fail at once with a message naming the service.
- Server keys: `SOCIALCRAWL_API_TOKEN` by default. `TWITTER_API_PROVIDER` picks a standalone
  service instead (`TWITTER_API_KEY` for twitterapi.io, `SOCIALDATA_API_KEY`, `TWEX_API_KEY`);
  without a SocialCrawl key, the first of those that is set.
  `createServerProviderCredentials(env)` offers it to every workspace without its own key.
  `createBuiltinProviderRegistry({ enableMock })` returns the registry the worker uses.

- `LeadGrepProvider`: the `SocialProvider` contract plus UI metadata (credential/config fields, setup steps).
- `ProviderRegistry`: `register` / `replace` / `get` / `find` / `list`, plus `registerAccount` /
  `findAccount` / `listAccounts` for shared keys; implements the core `ProviderLookup` port.
  Other distributions can register additional or replacement adapters.
- `ProviderError` + `providerErrors.*`: typed `authentication`, `rate_limited`, `unavailable`,
  `invalid_request`, `not_configured` and `not_found` errors with `retryable` / `retryAfterMs`.
- `fetchJson`: timeout, abort support and status mapping to `ProviderError` without echoing response bodies.

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
