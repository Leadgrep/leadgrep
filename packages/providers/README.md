# @leadgrep/providers

Source provider contracts, registry, errors, HTTP helper and adapters.

| Provider     | Status       | Notes                                                                                                                  |
| ------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `hackernews` | stable       | Public Algolia HN Search API, no key. Phrase search per keyword, no typo tolerance, URLs ignored.                      |
| `linkedin`   | experimental | LinkedIn posts through a third-party API: [SocialCrawl](https://www.socialcrawl.dev/docs/linkedin) (paid per page).    |
| `reddit`     | experimental | Reddit posts through a third-party API: [redditapis.com](https://docs.redditapis.com) (paid, $0.0015 per search call). |
| `x`          | experimental | X (Twitter) through a search service the user picks: twitterapi.io, SocialData or TwexAPI (paid).                      |
| `firecrawl`  | beta         | The open web: [Firecrawl](https://docs.firecrawl.dev) search, then new pages read in full (paid per credit).           |
| `mock`       | dev          | Fake posts labelled `[MOCK DATA]`, example.com links. Only with `ENABLE_MOCK_PROVIDER=true`.                           |

### The open web through Firecrawl

`adapters/firecrawl/`: `api.ts` (Firecrawl calls, query and time filter), `provider.ts` (search →
select → read → lead), `robots.ts` (robots.txt, RFC 9309) and `urls.ts` (URL cleanup, Google
redirect links).

- Endpoints from Firecrawl's docs (https://docs.firecrawl.dev/llms.txt): `POST /v2/search`
  (`sources: ["web"]`, `tbs`, `includeDomains`/`excludeDomains`; 2 credits per 10 results),
  `POST /v2/scrape` (`formats: ["markdown"]`, `onlyMainContent`, `proxy: "basic"`; 1 credit per
  page) and `GET /v2/team/credit-usage` for the key check. `Authorization: Bearer <key>`. The free
  plan has 1,000 credits a month.
- **Search**: one exact-phrase search per keyword (up to 5, 10 results each), minus up to 5
  excluded words: `"crm alternative" -jobs`. Monitoring runs search the past day, week or month
  (the narrowest reaching back to `since`, never under a day since search engines index late); a
  backfill searches its date range (`cdr:1,cd_min:…,cd_max:…`).
- **Websites**: a monitor's `domains` become `includeDomains`. Without them, social networks with
  their own source or that Firecrawl cannot read (Reddit, LinkedIn, X, Facebook, Instagram, TikTok)
  and YouTube are excluded.
- **Selected scraping**: results are cleaned (tracking parameters, fragments), de-duplicated and
  compared with the pages the monitor already saw (kept in its cursor, up to 400). Up to 10 new
  pages per run are read, 2 at a time, when the site's robots.txt allows; the rest keep their
  search snippet (`metadata.content: "snippet"`, `snippetReason`). Connection setting "Page
  content: snippets only" skips reading.
- **Enrichment**: page markdown becomes plain text (links keep their words; 6,000 characters),
  with the page's publish date (`article:published_time`, `publishedTime`, …), author, site name
  and language when its meta tags give them. Pages dated more than 3 days before the window are
  dropped (old pages search engines re-dated). Web pages rarely carry dates or authors.
- Firecrawl sometimes returns Google redirect links (`google.com/goto?url=…`). They are resolved by
  reading Google's redirect without following it, for free. When Google answers with its bot check
  instead, the run stops asking and drops those results: LeadGrep does not work around bot checks.
- Cost cap: 5 searches and 10 pages per run, 20 credits at most. A failed search skips its keyword
  (the run fails only when all do, or at once on a bad key or no credits), so a retried job does not
  pay again for the searches that worked. Failed page reads fall back to the snippet.
- The incremental watermark is the search time (pages have no reliable dates); the cursor of seen
  pages keeps later runs and backfills from paying for the same page twice.
- Server key: `FIRECRAWL_API_KEY`.

### LinkedIn through a third-party API

LinkedIn has no public search API, so the `linkedin` provider goes through a third-party service,
built the same way as X's and Reddit's: `adapters/linkedin/provider.ts` (service choice, paging,
date filter, post → lead) and one file per service implementing `LinkedInSearchService`.

- **SocialCrawl** (`socialcrawl`), endpoints from its docs (https://www.socialcrawl.dev/llms-linkedin.txt)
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
- Server key: `SOCIALCRAWL_API_TOKEN`, offered to every workspace without its own key.

### Reddit through a third-party API

Reddit's official API is closed to most new applications, so the `reddit` provider goes through a
third-party service, built the same way as X's: `adapters/reddit/provider.ts` (service choice, paging,
date filter, post → lead) and one file per service implementing `RedditSearchService`. One service
so far:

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
- Server key: `REDDIT_API_KEY`, offered to every workspace without its own key.
- Shared with X: `createServiceHttp` (`http/service-http.ts`) sends a service's auth headers, retries
  429/5xx and turns its documented statuses into clear errors.

### X (Twitter): one provider, several search services

There is no affordable official API for searching X, so the `x` provider goes through a third-party
service. Each workspace picks one in its X settings (`configuration.service`, a dropdown next to the
key); keys saved before the choice existed are twitterapi.io keys.

| Service (`service`)          | Search endpoint                                                               | Auth                    | Key check                            | Price (their docs)                 |
| ---------------------------- | ----------------------------------------------------------------------------- | ----------------------- | ------------------------------------ | ---------------------------------- |
| twitterapi.io (`twitterapi`) | `GET /twitter/tweet/advanced_search` (`query`, `queryType=Latest`, `cursor`)  | `x-api-key` header      | `GET /oapi/my/info`                  | ~$0.15 per 1,000 tweets            |
| SocialData (`socialdata`)    | `GET /twitter/search` (`query`, `type=Latest`, `cursor`)                      | `Authorization: Bearer` | a search that matches nothing (free) | $0.20 per 1,000; empty/failed free |
| TwexAPI (`twexapi`)          | `POST /twitter/advanced_search/page` (`searchTerms`, `sortBy`, `next_cursor`) | `Authorization: Bearer` | `GET /balance`                       | ~$0.20 per 1,000; failed free      |

- Layout: `adapters/x/provider.ts` (the provider: service choice, retries, paging, error messages),
  `shared.ts` (query building, dates, tweet → post), and one file per service implementing
  `XSearchService` (`service.ts`): its auth header, a Zod schema for its tweet format, one search
  page, a cheap key check and the meaning of its HTTP statuses. Adding a service is one more such file
  plus an entry in `X_SEARCH_SERVICES` and `X_SERVICE_IDS`.
- All three accept X's search syntax. Keywords become one `(term OR term …)` query (multi-word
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
- Server keys: `TWITTER_API_KEY` (twitterapi.io), `SOCIALDATA_API_KEY`, `TWEX_API_KEY`;
  `TWITTER_API_PROVIDER` picks one when several are set, else the first in that order.
  `createServerProviderCredentials(env)` offers it to every workspace without its own key.
  `createBuiltinProviderRegistry({ enableMock })` returns the registry the worker uses.

- `LeadGrepProvider`: the `SocialProvider` contract plus UI metadata (credential/config fields, setup steps).
- `ProviderRegistry`: `register` / `replace` / `get` / `find` / `list`; implements the core `ProviderLookup` port.
  Other distributions can register additional or replacement adapters.
- `ProviderError` + `providerErrors.*`: typed `authentication`, `rate_limited`, `unavailable`,
  `invalid_request`, `not_configured` and `not_found` errors with `retryable` / `retryAfterMs`.
- `fetchJson`: timeout, abort support and status mapping to `ProviderError` without echoing response bodies.

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
