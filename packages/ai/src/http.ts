import type { AIProviderId } from "@leadgrep/types";
import { AI_PROVIDER_NAMES, AIError } from "./errors";

export interface PostJsonOptions {
  provider: AIProviderId;
  headers: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  fetch?: typeof fetch;
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** The provider's own error message (e.g. "model not found"), shortened. Never contains our key. */
async function providerMessage(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    const message = body.error?.message;
    if (typeof message !== "string") return undefined;
    return message.replace(/\s+/g, " ").trim().slice(0, 200);
  } catch {
    return undefined;
  }
}

/** POSTs JSON to an AI provider and maps failures to `AIError`. */
export async function postJson(url: string, options: PostJsonOptions): Promise<unknown> {
  const name = AI_PROVIDER_NAMES[options.provider];
  const doFetch = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...options.headers,
      },
      body: JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === "TimeoutError";
    throw new AIError({
      kind: "unavailable",
      provider: options.provider,
      message: timedOut ? `${name} did not respond in time` : `Could not reach ${name}`,
      retryable: true,
      cause,
    });
  }

  if (response.ok) {
    try {
      return await response.json();
    } catch (cause) {
      throw new AIError({
        kind: "invalid_response",
        provider: options.provider,
        message: `${name} returned a response that is not JSON`,
        retryable: true,
        cause,
      });
    }
  }

  const status = response.status;
  if (status === 401 || status === 403) {
    throw new AIError({
      kind: "authentication",
      provider: options.provider,
      message: `${name} rejected the API key (HTTP ${status}). Check that the key is correct and active.`,
      retryable: false,
      status,
    });
  }
  if (status === 429) {
    throw new AIError({
      kind: "rate_limited",
      provider: options.provider,
      message: `${name} rate limit or quota reached (HTTP 429)`,
      retryable: true,
      retryAfterMs: retryAfterMs(response.headers.get("retry-after")),
      status,
    });
  }
  if (status >= 500) {
    throw new AIError({
      kind: "unavailable",
      provider: options.provider,
      message: `${name} is unavailable (HTTP ${status})`,
      retryable: true,
      status,
    });
  }
  const detail = await providerMessage(response);
  throw new AIError({
    kind: "invalid_request",
    provider: options.provider,
    message: `${name} rejected the request (HTTP ${status})${detail ? `: ${detail}` : ""}`,
    retryable: false,
    status,
  });
}
