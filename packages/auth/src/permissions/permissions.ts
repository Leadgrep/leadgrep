import type { WorkspaceRole } from "@leadgrep/types";

export const PERMISSIONS = [
  "workspace:read",
  "workspace:update",
  "workspace:delete",
  "members:manage",
  "projects:write",
  "monitors:write",
  "monitors:run",
  "leads:write",
  "providers:manage",
  "settings:write",
  "data:export",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MEMBER_PERMISSIONS: Permission[] = [
  "workspace:read",
  "projects:write",
  "monitors:write",
  "monitors:run",
  "leads:write",
  "data:export",
];

const ADMIN_PERMISSIONS: Permission[] = [
  ...MEMBER_PERMISSIONS,
  "workspace:update",
  "members:manage",
  // Provider credentials hold paid API keys — only admins and owners manage them.
  "providers:manage",
  "settings:write",
];

const ROLE_PERMISSIONS: Record<WorkspaceRole, ReadonlySet<Permission>> = {
  owner: new Set(PERMISSIONS),
  admin: new Set(ADMIN_PERMISSIONS),
  member: new Set(MEMBER_PERMISSIONS),
};

export function roleHasPermission(role: WorkspaceRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsForRole(role: WorkspaceRole): Permission[] {
  return PERMISSIONS.filter((permission) => ROLE_PERMISSIONS[role].has(permission));
}
