# @leadgrep/providers

Source provider contracts, registry, errors, HTTP helper and adapters.

| Provider     | Status       | Notes                                                                                                        |
| ------------ | ------------ | ------------------------------------------------------------------------------------------------------------ |
| `hackernews` | stable       | Public Algolia HN Search API, no key. Phrase search per keyword, no typo tolerance, URLs ignored.            |
| `x`          | experimental | X (Twitter) via [twitterapi.io](https://docs.twitterapi.io) advanced search (paid, ~$0.15 per 1,000 tweets). |
| `mock`       | dev          | Fake posts labelled `[MOCK DATA]`, example.com links. Only with `ENABLE_MOCK_PROVIDER=true`.                 |

Reddit, LinkedIn (Apify) and Firecrawl adapters come in a later phase.

### X via twitterapi.io

- Endpoints (from the official docs): `GET /twitter/tweet/advanced_search` (`query`, `queryType=Latest`,
  `cursor`) and `GET /oapi/my/info` to check a key. Auth: `x-api-key` header.
- Keywords become one `(term OR term …)` query (multi-word keywords as exact phrases, query syntax
  stripped from user input), plus `-excluded` terms and `since_time:<unix>` for incremental sync, split
  into several queries if longer than 512 characters. Up to 5 pages of ~20 tweets per query and run.
- Retweets are skipped; `t.co` links are expanded; dates use X's classic format
  (`Sat Dec 05 15:24:15 +0000 2026`).
- twitterapi.io answers HTTP 503 now and then (not charged) and limits accounts that never topped up to
  one request every 5 seconds (429): both are retried up to 4 times, 5.5 s apart; after that the run
  fails as retryable and the queue retries it. 401/403 (bad key), 402 (out of credits) and 400 (bad
  query) fail with an explanation and are not retried.
- `createServerProviderCredentials(env)` offers `TWITTER_API_KEY` to every workspace without its own key.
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
