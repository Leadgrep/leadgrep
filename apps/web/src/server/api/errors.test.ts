import { AIError } from "@leadgrep/ai";
import { AuthenticationError, AuthorizationError } from "@leadgrep/auth";
import { BusinessValidationError, ConflictError, NotFoundError } from "@leadgrep/core";
import { createProjectSchema } from "@leadgrep/validation";
import { describe, expect, it, vi } from "vitest";
import { ApiError, toErrorResponse } from "./errors";

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

async function map(error: unknown) {
  const response = toErrorResponse(error, logger);
  return { status: response.status, body: await response.json(), headers: response.headers };
}

describe("toErrorResponse", () => {
  it("recognises errors thrown by another copy of the packages", async () => {
    // Next.js can load @leadgrep/* once for pages and once for route handlers, and the shared
    // server container may come from either; `instanceof` fails across copies.
    vi.resetModules();
    const core = await import("@leadgrep/core");
    const auth = await import("@leadgrep/auth");
    const ai = await import("@leadgrep/ai");
    expect(core.BusinessValidationError).not.toBe(BusinessValidationError);

    expect(await map(new core.BusinessValidationError("Key rejected", "apiKey"))).toMatchObject({
      status: 422,
      body: { error: { code: "validation_failed", fields: { apiKey: ["Key rejected"] } } },
    });
    expect((await map(new core.NotFoundError("Lead"))).status).toBe(404);
    expect((await map(new auth.AuthorizationError("forbidden"))).status).toBe(403);
    expect((await map(new auth.AuthenticationError())).status).toBe(401);
    const aiError = new ai.AIError({
      kind: "rate_limited",
      provider: "gemini",
      message: "Slow down",
      retryable: true,
    });
    expect((await map(aiError)).status).toBe(429);
  });

  it("maps validation errors to 400 with field messages", async () => {
    const result = createProjectSchema.safeParse({ name: "" });
    expect(await map(result.error)).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_request", fields: { name: ["Name is required"] } } },
    });
  });

  it("maps auth and domain errors to their statuses", async () => {
    expect((await map(new AuthenticationError())).status).toBe(401);
    expect((await map(new AuthorizationError("forbidden"))).body.error.code).toBe("forbidden");
    expect((await map(new AuthorizationError("workspace_not_found"))).status).toBe(404);
    expect((await map(new NotFoundError("Lead"))).body).toEqual({
      error: { code: "not_found", message: "Lead not found" },
    });
    expect((await map(new ConflictError("Taken"))).status).toBe(409);
    expect(await map(new BusinessValidationError("Bad query", "booleanQuery"))).toMatchObject({
      status: 422,
      body: { error: { fields: { booleanQuery: ["Bad query"] } } },
    });
  });

  it("passes ApiError headers through", async () => {
    const { status, headers } = await map(
      new ApiError(429, "rate_limited", "Slow down", { headers: { "retry-after": "12" } }),
    );
    expect(status).toBe(429);
    expect(headers.get("retry-after")).toBe("12");
  });

  it("maps AI provider errors by kind and keeps their safe message", async () => {
    const aiError = (kind: AIError["kind"], retryAfterMs?: number) =>
      new AIError({
        kind,
        provider: "openai",
        message: `OpenAI: ${kind}`,
        retryable: false,
        retryAfterMs,
      });

    const unavailable = await map(aiError("unavailable"));
    expect(unavailable).toMatchObject({
      status: 503,
      body: { error: { code: "ai_unavailable", message: "OpenAI: unavailable" } },
    });
    expect(unavailable.headers.get("retry-after")).toBeNull();
    expect((await map(aiError("invalid_response"))).status).toBe(502);
    expect((await map(aiError("invalid_request"))).status).toBe(502);
    expect((await map(aiError("rate_limited", 0))).headers.get("retry-after")).toBe("1");
    expect(logger.warn).toHaveBeenCalledWith(
      { provider: "openai", kind: "unavailable", status: undefined },
      "AI request failed",
    );
  });

  it("hides unexpected errors behind a generic 500 and logs them", async () => {
    const secret = new Error("connection to postgres://user:pw@db failed");
    const { status, body } = await map(secret);
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(logger.error).toHaveBeenCalledWith({ err: secret }, "Unhandled API error");
  });
});
