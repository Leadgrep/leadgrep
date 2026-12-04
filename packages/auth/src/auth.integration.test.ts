import { randomBytes } from "node:crypto";
import { accounts, eq, workspaceMembers, workspaces } from "@leadgrep/database";
import { createTestDatabase, type TestDatabase } from "@leadgrep/database/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createAuth,
  createDatabaseMembershipLookup,
  createSessionProvider,
  requireWorkspacePermission,
  type Auth,
} from "./index";

const BASE_URL = "http://localhost:3000";

/** Turns Set-Cookie response headers into a Cookie request header. */
function cookieHeaderFrom(headers: Headers): string {
  return headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

describe.skipIf(!process.env.DATABASE_URL)("better-auth with PostgreSQL (integration)", () => {
  let testDb: TestDatabase;
  let auth: Auth;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    auth = createAuth({
      db: testDb.db,
      secret: randomBytes(32).toString("base64"),
      baseURL: BASE_URL,
      rateLimit: false,
    });
  });

  afterAll(async () => {
    await testDb?.drop();
  });

  const password = "correct horse battery staple";

  it("signs up, stores a password hash (never plaintext) and uses UUID ids", async () => {
    const result = await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.test", password },
    });
    expect(result.user.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );

    const [account] = await testDb.db
      .select()
      .from(accounts)
      .where(eq(accounts.userId, result.user.id));
    expect(account?.providerId).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain(password);
  });

  it("rejects duplicate emails and short passwords", async () => {
    await expect(
      auth.api.signUpEmail({ body: { name: "Ada", email: "ada@example.test", password } }),
    ).rejects.toThrow();
    await expect(
      auth.api.signUpEmail({ body: { name: "Bob", email: "bob@example.test", password: "short" } }),
    ).rejects.toThrow();
  });

  it("rejects a wrong password", async () => {
    await expect(
      auth.api.signInEmail({ body: { email: "ada@example.test", password: "wrong password!" } }),
    ).rejects.toThrow();
  });

  it("signs in and resolves the session from the cookie", async () => {
    const { headers } = await auth.api.signInEmail({
      body: { email: "ada@example.test", password },
      returnHeaders: true,
    });
    const cookie = cookieHeaderFrom(headers);
    expect(cookie).toContain("leadgrep.session_token=");

    const sessions = createSessionProvider(auth);
    const session = await sessions.getSession(new Headers({ cookie }));
    expect(session?.user.email).toBe("ada@example.test");
    expect(session?.session.expiresAt.getTime()).toBeGreaterThan(Date.now());

    expect(await sessions.getSession(new Headers())).toBeNull();
    expect(
      await sessions.getSession(new Headers({ cookie: "leadgrep.session_token=forged" })),
    ).toBeNull();
  });

  it("signs out and invalidates the session", async () => {
    const { headers } = await auth.api.signInEmail({
      body: { email: "ada@example.test", password },
      returnHeaders: true,
    });
    const cookie = cookieHeaderFrom(headers);
    await auth.api.signOut({ headers: new Headers({ cookie }) });
    expect(await createSessionProvider(auth).getSession(new Headers({ cookie }))).toBeNull();
  });

  it("authorizes workspace access from real memberships", async () => {
    const owner = await auth.api.signUpEmail({
      body: { name: "Owner", email: "owner@example.test", password },
    });
    const outsider = await auth.api.signUpEmail({
      body: { name: "Outsider", email: "outsider@example.test", password },
    });
    const [workspace] = await testDb.db
      .insert(workspaces)
      .values({ name: "Acme", slug: "acme", ownerId: owner.user.id })
      .returning();
    await testDb.db
      .insert(workspaceMembers)
      .values({ workspaceId: workspace!.id, userId: owner.user.id, role: "owner" });

    const lookup = createDatabaseMembershipLookup(testDb.db);

    await expect(
      requireWorkspacePermission(lookup, {
        userId: owner.user.id,
        workspaceId: workspace!.id,
        permission: "providers:manage",
      }),
    ).resolves.toMatchObject({ role: "owner" });

    await expect(
      requireWorkspacePermission(lookup, {
        userId: outsider.user.id,
        workspaceId: workspace!.id,
        permission: "workspace:read",
      }),
    ).rejects.toMatchObject({ code: "workspace_not_found" });

    // A malformed id from the browser is treated as "not found", not a database error.
    await expect(
      requireWorkspacePermission(lookup, {
        userId: owner.user.id,
        workspaceId: "not-a-uuid",
        permission: "workspace:read",
      }),
    ).rejects.toMatchObject({ code: "workspace_not_found" });

    expect(await lookup.listUserWorkspaces(owner.user.id)).toEqual([
      { id: workspace!.id, name: "Acme", slug: "acme", role: "owner" },
    ]);
    expect(await lookup.listUserWorkspaces(outsider.user.id)).toEqual([]);
  });
});
