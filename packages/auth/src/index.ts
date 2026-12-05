/**
 * @leadgrep/auth — authentication (Better Auth, email/password) and workspace authorization.
 * Callers depend on `SessionProvider` and `MembershipLookup`, so implementations can be swapped.
 */
export {
  AuthenticationError,
  AuthorizationError,
  isAuthenticationError,
  isAuthorizationError,
} from "./errors";
export {
  permissionsForRole,
  PERMISSIONS,
  roleHasPermission,
  type Permission,
} from "./permissions/permissions";
export {
  createDatabaseMembershipLookup,
  requireWorkspacePermission,
  type MembershipLookup,
  type UserWorkspace,
  type WorkspaceMembership,
} from "./permissions/workspace-access";
export { createAuth, type Auth, type CreateAuthOptions } from "./providers/better-auth";
export {
  createSessionProvider,
  requireSession,
  type AuthSession,
  type SessionProvider,
} from "./session/session";
