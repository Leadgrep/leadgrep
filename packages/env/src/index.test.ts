import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  EnvValidationError,
  parseClientEnv,
  parseServerEnv,
  parseWorkerEnv,
  type EnvSource,
} from "./index";

const ENCRYPTION_KEY = randomBytes(32).toString("base64");

const validServer: EnvSource = {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://leadgrep:leadgrep@localhost:5432/leadgrep",
  REDIS_URL: "redis://localhost:6379",
  AUTH_SECRET: randomBytes(32).toString("base64"),
  ENCRYPTION_KEY,
};

function issuesOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    if (error instanceof EnvValidationError) return error.issues.map((issue) => issue.variable);
    throw error;
  }
  return [];
}

describe("parseServerEnv", () => {
  it("parses a minimal valid environment and applies defaults", () => {
    const env = parseServerEnv(validServer);
    expect(env.NODE_ENV).toBe("development");
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.AI_PROVIDER).toBe("gemini");
    expect(env.TWITTER_API_PROVIDER).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
  });

  it("accepts an optional marketing URL and rejects malformed ones", () => {
    expect(parseServerEnv(validServer).MARKETING_URL).toBeUndefined();
    expect(parseServerEnv({ ...validServer, MARKETING_URL: "" }).MARKETING_URL).toBeUndefined();
    expect(
      parseServerEnv({ ...validServer, MARKETING_URL: "https://example.com" }).MARKETING_URL,
    ).toBe("https://example.com");
    expect(
      issuesOf(() => parseServerEnv({ ...validServer, MARKETING_URL: "example.com" })),
    ).toEqual(["MARKETING_URL"]);
  });

  it("treats empty values from .env files as unset", () => {
    const env = parseServerEnv({ ...validServer, AI_PROVIDER: "", OPENAI_API_KEY: "  " });
    expect(env.AI_PROVIDER).toBe("gemini");
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });

  it("reports every missing required variable", () => {
    expect(issuesOf(() => parseServerEnv({}))).toEqual(
      expect.arrayContaining([
        "APP_URL",
        "DATABASE_URL",
        "REDIS_URL",
        "AUTH_SECRET",
        "ENCRYPTION_KEY",
      ]),
    );
  });

  it("rejects malformed encryption keys and short auth secrets", () => {
    const issues = issuesOf(() =>
      parseServerEnv({
        ...validServer,
        ENCRYPTION_KEY: randomBytes(16).toString("base64"),
        AUTH_SECRET: "short",
      }),
    );
    expect(issues).toEqual(["AUTH_SECRET", "ENCRYPTION_KEY"]);
  });

  it("rejects wrong URL protocols", () => {
    const issues = issuesOf(() =>
      parseServerEnv({ ...validServer, DATABASE_URL: "mysql://x", REDIS_URL: "http://x" }),
    );
    expect(issues).toEqual(["DATABASE_URL", "REDIS_URL"]);
  });

  it("never includes secret values in error messages", () => {
    const secret = "super-secret-value-that-must-not-leak";
    try {
      parseServerEnv({ ...validServer, ENCRYPTION_KEY: secret });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });

  it("refuses secrets exposed through NEXT_PUBLIC_", () => {
    expect(
      issuesOf(() => parseServerEnv({ ...validServer, NEXT_PUBLIC_OPENAI_API_KEY: "x" })),
    ).toEqual(["NEXT_PUBLIC_OPENAI_API_KEY"]);
  });
});

describe("parseWorkerEnv", () => {
  it("does not require web-only variables", () => {
    const env = parseWorkerEnv({
      DATABASE_URL: validServer.DATABASE_URL,
      REDIS_URL: validServer.REDIS_URL,
      ENCRYPTION_KEY,
    });
    expect(env.WORKER_CONCURRENCY).toBe(5);
    expect(env.WORKER_HEALTH_PORT).toBe(3001);
    expect(env.ENABLE_MOCK_PROVIDER).toBe(false);
  });

  it("parses the mock provider flag", () => {
    const base = {
      DATABASE_URL: validServer.DATABASE_URL,
      REDIS_URL: validServer.REDIS_URL,
      ENCRYPTION_KEY,
    };
    expect(parseWorkerEnv({ ...base, ENABLE_MOCK_PROVIDER: "TRUE" }).ENABLE_MOCK_PROVIDER).toBe(
      true,
    );
    expect(parseWorkerEnv({ ...base, ENABLE_MOCK_PROVIDER: "0" }).ENABLE_MOCK_PROVIDER).toBe(false);
    expect(issuesOf(() => parseWorkerEnv({ ...base, ENABLE_MOCK_PROVIDER: "yes" }))).toEqual([
      "ENABLE_MOCK_PROVIDER",
    ]);
  });

  it("validates numeric settings", () => {
    expect(
      issuesOf(() =>
        parseWorkerEnv({
          DATABASE_URL: validServer.DATABASE_URL,
          REDIS_URL: validServer.REDIS_URL,
          ENCRYPTION_KEY,
          WORKER_CONCURRENCY: "abc",
        }),
      ),
    ).toEqual(["WORKER_CONCURRENCY"]);
  });
});

describe("parseClientEnv", () => {
  it("parses the public app url", () => {
    expect(parseClientEnv({ NEXT_PUBLIC_APP_URL: "http://localhost:3000" })).toEqual({
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    });
  });
});
