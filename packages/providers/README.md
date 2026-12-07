# @leadgrep/providers

Source provider contracts, registry, errors, HTTP helper and adapters.

| Provider     | Status       | Notes                                                                                             |
| ------------ | ------------ | ------------------------------------------------------------------------------------------------- |
| `hackernews` | stable       | Public Algolia HN Search API, no key. Phrase search per keyword, no typo tolerance, URLs ignored. |
| `x`          | experimental | X (Twitter) through a search service the user picks: twitterapi.io, SocialData or TwexAPI (paid). |
| `mock`       | dev          | Fake posts labelled `[MOCK DATA]`, example.com links. Only with `ENABLE_MOCK_PROVIDER=true`.      |

Reddit, LinkedIn (Apify) and Firecrawl adapters come in a later phase.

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
