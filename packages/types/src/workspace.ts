import type { Id, JsonObject } from "./common";

export interface User {
  id: Id;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Workspace {
  id: Id;
  name: string;
  slug: string;
  ownerId: Id;
  createdAt: Date;
  updatedAt: Date;
}

/** Ordered from most to least privileged. */
export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export interface WorkspaceMember {
  id: Id;
  workspaceId: Id;
  userId: Id;
  role: WorkspaceRole;
  createdAt: Date;
}

export interface UserSettings {
  id: Id;
  userId: Id;
  workspaceId: Id;
  /** IANA timezone, e.g. "Europe/Berlin". */
  timezone: string;
  preferences: JsonObject;
  createdAt: Date;
  updatedAt: Date;
}
