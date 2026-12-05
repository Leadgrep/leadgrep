import { describe, expect, it, vi } from "vitest";
import { createAIServiceFactory, createServerAIServices, DEFAULT_AI_MODELS } from "./config";
import { AIError } from "./errors";

const KEY = "AIza-test-SECRET-123";

function geminiResponse(text: string) {
  return Response.json({
    candidates: [{ content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2, totalTokenCount: 7 },
  });
}

describe("createAIServiceFactory", () => {
  it("builds scoring and reply services for a key, with the default model when none is set", () => {
    const factory = createAIServiceFactory();
    const services = factory.create({ provider: "openai", apiKey: "sk-test", model: null });
    expect(services.provider).toBe("openai");
    expect(services.model).toBe(DEFAULT_AI_MODELS.openai);
    expect(typeof services.scorer.scorePosts).toBe("function");
    expect(typeof services.replies.generateReply).toBe("function");
    expect(factory.create({ provider: "gemini", apiKey: KEY, model: "gemini-pinned" }).model).toBe(
      "gemini-pinned",
    );
    expect(factory.defaultModel("gemini")).toBe(DEFAULT_AI_MODELS.gemini);
  });

  it("verifies a key with one small structured request", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => geminiResponse('{"ok":true}'));
    await createAIServiceFactory({ fetch: fetchMock }).verify({
      provider: "gemini",
      apiKey: KEY,
      model: "gemini-pinned",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/models/gemini-pinned:generateContent");
    expect(new Headers(init!.headers).get("x-goog-api-key")).toBe(KEY);
    expect(String(init!.body)).toContain('"required":["ok"]');
  });

  it("raises the provider's error for a rejected key, without the key in the message", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ error: { message: "API key not valid" } }, { status: 403 }),
    );
    const error = await createAIServiceFactory({ fetch: fetchMock })
      .verify({ provider: "gemini", apiKey: KEY, model: null })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AIError);
    expect(error).toMatchObject({ kind: "authentication" });
    expect((error as Error).message).not.toContain(KEY);
  });
});

describe("createServerAIServices", () => {
  it("uses the environment's key and model, marked as the server's", () => {
    const factory = createAIServiceFactory();
    expect(createServerAIServices({ AI_PROVIDER: "gemini" }, factory)).toBeUndefined();
    expect(
      createServerAIServices(
        { AI_PROVIDER: "gemini", GEMINI_API_KEY: KEY, AI_MODEL: "gemini-env" },
        factory,
      ),
    ).toMatchObject({ source: "server", provider: "gemini", model: "gemini-env" });
  });
});
