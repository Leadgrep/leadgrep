import { beforeEach, describe, expect, it, vi } from "vitest";
import { BusinessValidationError, InvalidStateError, NotFoundError } from "../errors";
import type { Repositories } from "../interfaces/repositories";
import type {
  AIServiceFactory,
  AIServices,
  AISettings,
  SecretCipher,
} from "../interfaces/services";
import { createInMemoryRepositories, createInMemoryStore, type InMemoryStore } from "../testing";
import {
  createWorkspaceAIService,
  UNREADABLE_AI_KEY_MESSAGE,
  workspaceAIKeyAad,
} from "./workspace-ai";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-07T10:00:00.000Z");

/** Reversible test cipher that enforces the AAD context like AES-GCM would. */
const cipher: SecretCipher = {
  encrypt: (plaintext, context) => `enc(${context}):${Buffer.from(plaintext).toString("base64")}`,
  decrypt: (payload, context) => {
    const prefix = `enc(${context}):`;
    if (!payload.startsWith(prefix)) throw new Error("context mismatch");
    return Buffer.from(payload.slice(prefix.length), "base64").toString();
  },
};

class FakeAIError extends Error {
  override readonly name = "AIError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

function fakeFactory() {
  const created: AISettings[] = [];
  const factory: AIServiceFactory & { created: AISettings[] } = {
    created,
    create(settings) {
      created.push(settings);
      return {
        provider: settings.provider,
        model: settings.model ?? `${settings.provider}-default`,
        scorer: { scorePosts: async () => ({ assessments: [] }) },
        replies: { generateReply: async () => ({ reply: "r", model: "m" }) },
      };
    },
    verify: vi.fn(async () => undefined),
    defaultModel: (provider) => `${provider}-default`,
  };
  return factory;
}

const server: AIServices = {
  provider: "gemini",
  model: "gemini-server",
  source: "server",
  scorer: { scorePosts: async () => ({ assessments: [] }) },
  replies: { generateReply: async () => ({ reply: "server", model: "gemini-server" }) },
};

let store: InMemoryStore;
let repositories: Repositories;
let factory: ReturnType<typeof fakeFactory>;

beforeEach(() => {
  store = createInMemoryStore();
  repositories = createInMemoryRepositories(store, () => NOW);
  factory = fakeFactory();
});

function service(withServer = true) {
  return createWorkspaceAIService({
    repositories,
    cipher,
    factory,
    server: withServer ? server : undefined,
    clock: { now: () => NOW },
  });
}

describe("workspace AI keys", () => {
  it("reports the server key, or none, while the workspace has no key", async () => {
    expect(await service().getSummary(WORKSPACE)).toEqual({
      active: { source: "server", provider: "gemini", model: "gemini-server" },
      workspaceKey: null,
      serverKey: { provider: "gemini", model: "gemini-server" },
    });
    expect(await service(false).getSummary(WORKSPACE)).toEqual({
      active: null,
      workspaceKey: null,
      serverKey: null,
    });
    expect(await service(false).resolver.resolve(WORKSPACE)).toBeUndefined();
  });

  it("verifies, encrypts and stores a key, which then takes precedence over the server's", async () => {
    const ai = service();
    const summary = await ai.saveKey(WORKSPACE, {
      provider: "openai",
      apiKey: "  sk-workspace-key  ",
      model: "",
    });

    expect(factory.verify).toHaveBeenCalledWith({
      provider: "openai",
      apiKey: "sk-workspace-key",
      model: null,
    });
    expect(summary).toEqual({
      active: { source: "workspace", provider: "openai", model: "openai-default" },
      workspaceKey: { provider: "openai", model: null, verifiedAt: NOW, updatedAt: NOW },
      serverKey: { provider: "gemini", model: "gemini-server" },
    });
    const stored = store.aiSettings.get(WORKSPACE)!;
    expect(stored.encryptedApiKey).not.toContain("sk-workspace-key");
    expect(cipher.decrypt(stored.encryptedApiKey, workspaceAIKeyAad(WORKSPACE))).toBe(
      "sk-workspace-key",
    );
    expect(JSON.stringify(summary)).not.toContain("sk-workspace-key");

    const resolved = await ai.resolver.resolve(WORKSPACE);
    expect(resolved).toMatchObject({ source: "workspace", provider: "openai" });
    expect(factory.created.at(-1)).toEqual({
      provider: "openai",
      apiKey: "sk-workspace-key",
      model: null,
    });
    // Other workspaces keep using the server's key.
    expect(await ai.resolver.resolve(OTHER)).toBe(server);
  });

  it("does not store a key that fails verification and shows only adapter messages", async () => {
    const ai = service();
    vi.mocked(factory.verify).mockRejectedValueOnce(
      new FakeAIError("Google Gemini rejected the API key"),
    );
    const rejected = await ai
      .saveKey(WORKSPACE, { provider: "gemini", apiKey: "AIza-bad-key" })
      .catch((error: unknown) => error);
    expect(rejected).toBeInstanceOf(BusinessValidationError);
    expect(rejected).toMatchObject({
      field: "apiKey",
      message: "Google Gemini rejected the API key",
    });

    vi.mocked(factory.verify).mockRejectedValueOnce(
      new FakeAIError("models/nope is not found", 404),
    );
    await expect(
      ai.saveKey(WORKSPACE, { provider: "gemini", apiKey: "AIza-good-key", model: "nope" }),
    ).rejects.toMatchObject({ field: "model", message: "models/nope is not found" });

    vi.mocked(factory.verify).mockRejectedValueOnce(new Error("socket hang up at 10.0.0.5"));
    await expect(
      ai.saveKey(WORKSPACE, { provider: "gemini", apiKey: "AIza-bad-key" }),
    ).rejects.toThrow("Could not verify the API key. Please try again.");
    expect(store.aiSettings.size).toBe(0);
  });

  it("rejects invalid input before calling the provider", async () => {
    await expect(
      service().saveKey(WORKSPACE, { provider: "gemini", apiKey: "AIza-key", model: "a/b" }),
    ).rejects.toThrow();
    expect(factory.verify).not.toHaveBeenCalled();
  });

  it("replaces and removes keys", async () => {
    const ai = service();
    await ai.saveKey(WORKSPACE, { provider: "gemini", apiKey: "AIza-first-key" });
    const replaced = await ai.saveKey(WORKSPACE, {
      provider: "gemini",
      apiKey: "AIza-second-key",
      model: "gemini-pinned",
    });
    expect(replaced.active).toEqual({
      source: "workspace",
      provider: "gemini",
      model: "gemini-pinned",
    });
    expect(store.aiSettings.size).toBe(1);

    expect((await ai.removeKey(WORKSPACE)).active?.source).toBe("server");
    await expect(ai.removeKey(WORKSPACE)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("fails clearly when a stored key cannot be decrypted", async () => {
    const ai = service();
    await ai.saveKey(WORKSPACE, { provider: "gemini", apiKey: "AIza-test-key" });
    // A ciphertext bound to another workspace (or encrypted with another ENCRYPTION_KEY).
    store.aiSettings.get(WORKSPACE)!.encryptedApiKey = cipher.encrypt(
      "AIza-test-key",
      workspaceAIKeyAad(OTHER),
    );
    const error = await ai.resolver.resolve(WORKSPACE).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(InvalidStateError);
    expect(error).toMatchObject({ message: UNREADABLE_AI_KEY_MESSAGE });
  });
});
