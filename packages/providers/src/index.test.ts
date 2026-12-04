import { describe, expect, it, vi } from "vitest";
import {
  fetchJson,
  isRetryableProviderError,
  parseRetryAfter,
  ProviderError,
  ProviderRegistry,
  type LeadGrepProvider,
} from "./index";

function fakeProvider(id: string, displayName = id): LeadGrepProvider {
  return {
    id,
    displayName,
    capabilities: { search: true, pagination: false, incrementalSync: false },
    requiresCredentials: false,
    validateCredentials: async () => ({ valid: true }),
    searchPosts: async () => ({ posts: [] }),
    metadata: {
      description: "test",
      availability: "stable",
      credentialFields: [],
      configFields: [],
      setupInstructions: [],
    },
  };
}

describe("ProviderRegistry", () => {
  it("registers, finds and lists providers in order", () => {
    const registry = new ProviderRegistry().register(fakeProvider("b")).register(fakeProvider("a"));
    expect(registry.list().map((provider) => provider.id)).toEqual(["b", "a"]);
    expect(registry.get("a").id).toBe("a");
    expect(registry.find("missing")).toBeUndefined();
    expect(registry.has("b")).toBe(true);
  });

  it("rejects duplicate ids unless replacing", () => {
    const registry = new ProviderRegistry().register(fakeProvider("x", "First"));
    expect(() => registry.register(fakeProvider("x"))).toThrow(/already registered/);
    registry.replace(fakeProvider("x", "Second"));
    expect(registry.get("x").displayName).toBe("Second");
  });

  it("throws a non-retryable not_found error for unknown providers", () => {
    const error = (() => {
      try {
        new ProviderRegistry().get("nope");
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ kind: "not_found", retryable: false });
  });
});

describe("fetchJson", () => {
  const respond = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers }));

  it("returns parsed JSON", async () => {
    const fetchMock = respond(200, { hits: [1] });
    await expect(
      fetchJson("https://api.test/x", { providerId: "t", fetch: fetchMock }),
    ).resolves.toEqual({
      hits: [1],
    });
  });

  it.each([
    [401, "authentication", false],
    [403, "authentication", false],
    [404, "invalid_request", false],
    [429, "rate_limited", true],
    [503, "unavailable", true],
  ])("maps HTTP %i to %s (retryable: %s)", async (status, kind, retryable) => {
    const error = await fetchJson("https://api.test/x", {
      providerId: "t",
      fetch: respond(status, { error: "secret-token-echo" }),
    }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind, retryable, status });
    expect(String((error as Error).message)).not.toContain("secret-token-echo");
  });

  it("reads Retry-After on 429", async () => {
    const error = await fetchJson("https://api.test/x", {
      providerId: "t",
      fetch: respond(429, {}, { "retry-after": "30" }),
    }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ retryAfterMs: 30_000 });
  });

  it("treats network failures and timeouts as retryable", async () => {
    const networkError = await fetchJson("https://api.test/x", {
      providerId: "t",
      fetch: vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    }).catch((caught: unknown) => caught);
    expect(isRetryableProviderError(networkError)).toBe(true);

    const slow = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const timeoutError = await fetchJson("https://api.test/x", {
      providerId: "t",
      fetch: slow,
      timeoutMs: 20,
    }).catch((caught: unknown) => caught);
    expect(timeoutError).toMatchObject({
      kind: "unavailable",
      message: "Request to provider timed out",
    });
  });

  it("rethrows caller cancellation unchanged", async () => {
    const controller = new AbortController();
    controller.abort(new Error("job cancelled"));
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      throw init?.signal?.reason;
    });
    await expect(
      fetchJson("https://api.test/x", {
        providerId: "t",
        fetch: fetchMock,
        signal: controller.signal,
      }),
    ).rejects.toThrow("job cancelled");
  });
});

describe("parseRetryAfter", () => {
  it("parses seconds and HTTP dates", () => {
    expect(parseRetryAfter("5")).toBe(5000);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6000);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter("soon")).toBeUndefined();
  });
});
