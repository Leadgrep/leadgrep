import {
  requireSession,
  requireWorkspacePermission,
  type AuthSession,
  type Permission,
  type WorkspaceMembership,
} from "@leadgrep/auth";
import { NotFoundError } from "@leadgrep/core";
import type { RateLimiter } from "@leadgrep/security";
import type { Page } from "@leadgrep/types";
import { connection } from "next/server";
import type { ServerContainer } from "../container";
import { getContainer } from "../runtime";
import { ApiError, toErrorResponse } from "./errors";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_BODY_BYTES = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Params = Record<string, string>;

interface BaseContext<P extends Params> {
  request: Request;
  params: P;
  container: ServerContainer;
  user: AuthSession["user"];
}

export type UserContext<P extends Params = Params> = BaseContext<P>;

export interface WorkspaceContext<P extends Params = Params> extends BaseContext<P> {
  workspaceId: string;
  membership: WorkspaceMembership;
}

type RouteContext<P extends Params> = { params: Promise<P> };
type Handler<P extends Params> = (request: Request, context: RouteContext<P>) => Promise<Response>;

/**
 * Browsers always send `Origin` on state-changing requests; reject any other site's origin.
 * Requests without one (scripts, curl) still need a valid session cookie.
 */
function assertSameOrigin(request: Request, trustedOrigins: string[]): void {
  const origin = request.headers.get("origin");
  if (
    origin
      ? !trustedOrigins.includes(origin)
      : request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    throw new ApiError(403, "forbidden_origin", "Cross-site requests are not allowed");
  }
}

/** Throws 429 once `key` (usually the user id) has used up `limiter`'s allowance. */
export async function enforceRateLimit(
  container: ServerContainer,
  limiter: RateLimiter,
  key: string,
): Promise<void> {
  let result;
  try {
    result = await limiter.consume(key);
  } catch (error) {
    // Rate limiting must not take the API down when Redis is briefly unavailable.
    container.logger.warn({ err: error }, "Rate limiter unavailable; request allowed");
    return;
  }
  if (!result.allowed) {
    throw new ApiError(429, "rate_limited", "Too many requests. Please slow down.", {
      headers: { "retry-after": String(result.retryAfterSeconds) },
    });
  }
}

async function run<P extends Params>(
  request: Request,
  context: RouteContext<P>,
  handle: (base: BaseContext<P>) => Promise<Response>,
): Promise<Response> {
  // API responses depend on the session: never prerender them at build time.
  await connection();
  const container = getContainer();
  try {
    const isWrite = WRITE_METHODS.has(request.method);
    if (isWrite) assertSameOrigin(request, container.trustedOrigins);
    const session = await requireSession(container.sessions, request.headers);
    if (isWrite) await enforceRateLimit(container, container.writeRateLimiter, session.user.id);
    const params = await context.params;
    return await handle({ request, params, container, user: session.user });
  } catch (error) {
    return toErrorResponse(error, container.logger);
  }
}

/** A route for any signed-in user (not tied to a workspace). */
export function userRoute<P extends Params = Params>(
  fn: (ctx: UserContext<P>) => Promise<Response>,
): Handler<P> {
  return (request, context) => run(request, context, fn);
}

/**
 * A route under `/workspaces/[workspaceId]`: the user must be a member holding `permission`.
 * Non-members get 404 so workspace ids cannot be probed.
 */
export function workspaceRoute<P extends Params & { workspaceId: string }>(
  permission: Permission,
  fn: (ctx: WorkspaceContext<P>) => Promise<Response>,
): Handler<P> {
  return (request, context) =>
    run(request, context, async (base) => {
      const membership = await requireWorkspacePermission(base.container.memberships, {
        userId: base.user.id,
        workspaceId: base.params.workspaceId,
        permission,
      });
      return fn({ ...base, workspaceId: membership.workspaceId, membership });
    });
}

/** Reads a JSON request body (max 64 KB). */
export async function readJson(
  request: Request,
  options: { optional?: boolean } = {},
): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  const text = await request.text();
  // An optional body may be left out, with or without a content type.
  if (options.optional && !text.trim()) return undefined;
  if (!type.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send the request body as application/json");
  }
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new ApiError(413, "payload_too_large", "The request body is too large");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, "invalid_json", "The request body is not valid JSON");
  }
}

/** A path id that must be a UUID; anything else is reported as "not found". */
export function pathId(value: string, entity: string): string {
  if (!UUID.test(value)) throw new NotFoundError(entity);
  return value;
}

/** Query string as a plain object; repeated keys become arrays. */
export function queryOf(request: Request): Record<string, string | string[]> {
  const params = new URL(request.url).searchParams;
  const result: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    result[key] = values.length > 1 ? values : (values[0] ?? "");
  }
  return result;
}

export function ok(data: unknown, status = 200): Response {
  return Response.json({ data }, { status });
}

export function paged<T>(page: Page<T>): Response {
  const { items, ...pagination } = page;
  return Response.json({ data: items, pagination });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}
