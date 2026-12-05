import "server-only";
import { roleHasPermission, type Permission, type UserWorkspace } from "@leadgrep/auth";
import { isDomainError } from "@leadgrep/core";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getContainer } from "./runtime";

/**
 * Data access layer for pages: every read resolves the session and the workspace membership on
 * the server. Pages never trust ids from the URL without going through `requireWorkspace`.
 */

/**
 * The current session, read once per request. `headers()` comes first: while prerendering it is what
 * marks the page as request-specific, before anything reads the server environment (which is not
 * available at build time, e.g. in the Docker image build).
 */
export const getSession = cache(async () => {
  const requestHeaders = await headers();
  return getContainer().sessions.getSession(requestHeaders);
});

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}

export const getUserWorkspaces = cache(async (userId: string): Promise<UserWorkspace[]> =>
  getContainer().memberships.listUserWorkspaces(userId),
);

export interface WorkspaceAccess {
  user: Awaited<ReturnType<typeof requireUser>>;
  workspace: UserWorkspace;
  workspaces: UserWorkspace[];
  can(permission: Permission): boolean;
  services: ReturnType<typeof getContainer>;
}

/** Resolves a workspace by URL slug for the signed-in user; 404 for non-members. */
export const requireWorkspace = cache(async (slug: string): Promise<WorkspaceAccess> => {
  const user = await requireUser();
  const workspaces = await getUserWorkspaces(user.id);
  const workspace = workspaces.find((candidate) => candidate.slug === slug);
  if (!workspace) notFound();
  return {
    user,
    workspace,
    workspaces,
    can: (permission) => roleHasPermission(workspace.role, permission),
    services: getContainer(),
  };
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Loads an entity by a URL id: malformed ids and core "not found" errors render the 404 page.
 * Workspace scoping happens in the core services (every query filters by workspace).
 */
export async function loadOrNotFound<T>(id: string, load: () => Promise<T>): Promise<T> {
  if (!UUID.test(id)) notFound();
  try {
    return await load();
  } catch (error) {
    if (isDomainError(error) && error.code === "not_found") notFound();
    throw error;
  }
}
