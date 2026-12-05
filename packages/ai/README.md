# @leadgrep/ai

AI provider adapters, intent scoring and reply drafting. Calls the Gemini and OpenAI REST APIs directly (no SDKs) with
JSON-schema structured output. Keys are the user's own (bring your own key): the server's AI_* environment, or a
workspace's key stored encrypted by `@leadgrep/core`.

## Usage

```ts
import { createIntentScorerFromEnv } from "@leadgrep/ai";

const scorer = createIntentScorerFromEnv(env); // undefined when no key is set for AI_PROVIDER
const { assessments, usage } = await scorer.scorePosts(project, posts);
```

- `createGeminiClient` / `createOpenAIClient`: one prompt in, schema-constrained JSON out
  (`StructuredGenerationClient`). Gemini uses `generateContent` with `responseJsonSchema`; OpenAI uses
  the Responses API with a strict `json_schema` and `store: false`.
- `createIntentScorer(client)`: builds the scoring prompt, validates output (`parseAssessments`) and maps
  results back to post ids. Blocked, refused or invalid output returns no assessments, so those posts
  are stored unscored instead of lost.
- `createReplyGenerator(client)` / `createReplyGeneratorFromEnv(env)`: drafts one reply to a lead
  (`{ reply, model, usage }`) for the user to edit and post. The prompt asks for help first, at most one
  product mention with a first-person disclosure, only facts from the project, at most one link (the
  project website), the post's language and per-platform style (Hacker News plain text, X under 260
  characters, ...). `parseReply` validates the output; unusable output raises a retryable
  `invalid_response`. Reply requests use temperature 0.7 on Gemini so redrafts differ (OpenAI reasoning
  models only accept their default).
- `createAIServiceFactory()`: implements core's `AIServiceFactory`. `create(settings)` builds the scorer and
  reply generator for one key; `verify(settings)` checks a key with one minimal structured request (used
  before a workspace key is saved); `defaultModel(provider)`. `createServerAIServices(env, factory)`
  builds the same services for the server's environment key (`undefined` without one).
- `AIError`: `authentication`, `rate_limited`, `unavailable`, `invalid_request`, `invalid_response`
  with `retryable`; messages never contain keys, prompts or post text.
- Default models (`DEFAULT_AI_MODELS`): `gemini-flash-latest` (Google's alias for the newest Flash
  model; `gemini-3.8-flash` as of December 2026) and `gpt-5.4-mini`. Pin a model with `AI_MODEL`
  for reproducible scoring.
- Gemini 3+ models are asked for `thinkingLevel: "low"`: scoring needs no deep reasoning, and the
  default (high) thinking made batches take up to ~64s with thousands of thinking tokens. Thinking
  tokens are counted as output tokens in usage.

## Scoring rubric

| Score | Meaning                                                         |
| ----- | --------------------------------------------------------------- |
| 1–2   | Irrelevant (category `irrelevant`)                              |
| 3–4   | Related topic, no personal need                                 |
| 5–6   | Author has a problem the product addresses                      |
| 7–8   | Actively looking: asking for recommendations or comparing tools |
| 9–10  | Explicit purchase intent: ready to buy, switch or pay           |

Vendors promoting their own product, job ads and recruiters score at most 3. The discovery pipeline in
`@leadgrep/core` drops posts scored below 3 or categorised `irrelevant`.

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` uses mocked HTTP; `LEADGREP_LIVE_TESTS=1 pnpm test:integration` calls the real provider.
