import { describe, expect, it } from "vitest";
import {
  AuthenticationError,
  AuthorizationError,
  PERMISSIONS,
  permissionsForRole,
  requireSession,
  requireWorkspacePermission,
  roleHasPermission,
  type AuthSession,
  type MembershipLookup,
  type SessionProvider,
} from "./index";

const WORKSPACE_ID = "0b3c5e1a-7a7d-4b51-9f7e-2f0d1c2b3a4d";
const USER_ID = "8e2f4a6b-1c3d-4e5f-8a9b-0c1d2e3f4a5b";

function lookupWith(role: "owner" | "admin" | "member" | null): MembershipLookup {
  return {
    findMembership: async (workspaceId, userId) =>
      role && workspaceId === WORKSPACE_ID && userId === USER_ID
        ? { workspaceId, userId, role }
        : null,
    listUserWorkspaces: async () => [],
  };
}

describe("role permissions", () => {
  it("gives owners every permission", () => {
    expect(permissionsForRole("owner")).toEqual([...PERMISSIONS]);
  });

  it("lets admins manage provider credentials but not delete the workspace", () => {
    expect(roleHasPermission("admin", "providers:manage")).toBe(true);
    expect(roleHasPermission("admin", "workspace:delete")).toBe(false);
  });

  it("lets members work leads and monitors but not credentials or members", () => {
    expect(roleHasPermission("member", "leads:write")).toBe(true);
    expect(roleHasPermission("member", "monitors:run")).toBe(true);
    expect(roleHasPermission("member", "providers:manage")).toBe(false);
    expect(roleHasPermission("member", "members:manage")).toBe(false);
  });
});

describe("requireWorkspacePermission", () => {
  it("returns the membership when allowed", async () => {
    await expect(
      requireWorkspacePermission(lookupWith("member"), {
        userId: USER_ID,
        workspaceId: WORKSPACE_ID,
        permission: "leads:write",
      }),
    ).resolves.toMatchObject({ role: "member" });
  });

  it("hides workspaces from non-members (404)", async () => {
    const error = await requireWorkspacePermission(lookupWith(null), {
      userId: USER_ID,
      workspaceId: WORKSPACE_ID,
      permission: "workspace:read",
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AuthorizationError);
    expect(error).toMatchObject({ code: "workspace_not_found", status: 404 });
  });

  it("rejects members lacking the permission (403)", async () => {
    const error = await requireWorkspacePermission(lookupWith("member"), {
      userId: USER_ID,
      workspaceId: WORKSPACE_ID,
      permission: "providers:manage",
    }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: "forbidden", status: 403 });
  });
});

describe("requireSession", () => {
  const session: AuthSession = {
    user: { id: USER_ID, name: "A", email: "a@example.test", emailVerified: false, image: null },
    session: { id: "s", expiresAt: new Date() },
  };

  it("returns the session or throws AuthenticationError", async () => {
    const signedIn: SessionProvider = { getSession: async () => session };
    const signedOut: SessionProvider = { getSession: async () => null };
    await expect(requireSession(signedIn, new Headers())).resolves.toBe(session);
    await expect(requireSession(signedOut, new Headers())).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });
});

describe("hasSessionCookie", () => {
  it("detects the LeadGrep session cookie (plain and __Secure- prefixed)", async () => {
    const { hasSessionCookie } = await import("./cookies");
    expect(hasSessionCookie(new Headers({ cookie: "leadgrep.session_token=abc" }))).toBe(true);
    expect(hasSessionCookie(new Headers({ cookie: "__Secure-leadgrep.session_token=abc" }))).toBe(
      true,
    );
    expect(hasSessionCookie(new Headers({ cookie: "other.session_token=abc" }))).toBe(false);
    expect(hasSessionCookie(new Headers())).toBe(false);
  });
});
