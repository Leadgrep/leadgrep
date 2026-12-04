import {
  and,
  asc,
  eq,
  workspaceMembers,
  workspaces,
  type DatabaseExecutor,
} from "@leadgrep/database";
import type { WorkspaceRole } from "@leadgrep/types";
import { AuthorizationError } from "../errors";
import { roleHasPermission, type Permission } from "./permissions";

export interface WorkspaceMembership {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
}

export interface UserWorkspace {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

/** Reads memberships. A port so other distributions can back it with their own tenancy model. */
export interface MembershipLookup {
  findMembership(workspaceId: string, userId: string): Promise<WorkspaceMembership | null>;
  listUserWorkspaces(userId: string): Promise<UserWorkspace[]>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createDatabaseMembershipLookup(db: DatabaseExecutor): MembershipLookup {
  return {
    async findMembership(workspaceId, userId) {
      if (!UUID.test(workspaceId) || !UUID.test(userId)) return null;
      const [row] = await db
        .select({
          workspaceId: workspaceMembers.workspaceId,
          userId: workspaceMembers.userId,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
        )
        .limit(1);
      return row ?? null;
    },

    async listUserWorkspaces(userId) {
      if (!UUID.test(userId)) return [];
      return db
        .select({
          id: workspaces.id,
          name: workspaces.name,
          slug: workspaces.slug,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
        .where(eq(workspaceMembers.userId, userId))
        .orderBy(asc(workspaces.createdAt));
    },
  };
}

/**
 * Verifies that `userId` belongs to `workspaceId` and holds `permission`.
 * Never trust a workspace id from the browser without calling this.
 *
 * @throws AuthorizationError `workspace_not_found` (404) for non-members, `forbidden` (403) otherwise.
 */
export async function requireWorkspacePermission(
  lookup: MembershipLookup,
  params: { userId: string; workspaceId: string; permission: Permission },
): Promise<WorkspaceMembership> {
  const membership = await lookup.findMembership(params.workspaceId, params.userId);
  if (!membership) throw new AuthorizationError("workspace_not_found");
  if (!roleHasPermission(membership.role, params.permission)) {
    throw new AuthorizationError("forbidden");
  }
  return membership;
}
