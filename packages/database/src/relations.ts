import { relations } from "drizzle-orm";
import { accounts, sessions, users } from "./schema/auth";
import { leadEvents, leads } from "./schema/leads";
import { discoveryCursors, monitorRuns, monitors } from "./schema/monitors";
import { projects } from "./schema/projects";
import { providerCredentials } from "./schema/providers";
import { userSettings, workspaceMembers, workspaces } from "./schema/workspaces";

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
  memberships: many(workspaceMembers),
  settings: many(userSettings),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(users, { fields: [workspaces.ownerId], references: [users.id] }),
  members: many(workspaceMembers),
  projects: many(projects),
  monitors: many(monitors),
  leads: many(leads),
  providerCredentials: many(providerCredentials),
}));

export const workspaceMembersRelations = relations(workspaceMembers, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [workspaceMembers.workspaceId],
    references: [workspaces.id],
  }),
  user: one(users, { fields: [workspaceMembers.userId], references: [users.id] }),
}));

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
  user: one(users, { fields: [userSettings.userId], references: [users.id] }),
  workspace: one(workspaces, { fields: [userSettings.workspaceId], references: [workspaces.id] }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  workspace: one(workspaces, { fields: [projects.workspaceId], references: [workspaces.id] }),
  monitors: many(monitors),
  leads: many(leads),
}));

export const monitorsRelations = relations(monitors, ({ one, many }) => ({
  workspace: one(workspaces, { fields: [monitors.workspaceId], references: [workspaces.id] }),
  project: one(projects, { fields: [monitors.projectId], references: [projects.id] }),
  runs: many(monitorRuns),
  cursors: many(discoveryCursors),
  leads: many(leads),
}));

export const monitorRunsRelations = relations(monitorRuns, ({ one }) => ({
  monitor: one(monitors, { fields: [monitorRuns.monitorId], references: [monitors.id] }),
}));

export const discoveryCursorsRelations = relations(discoveryCursors, ({ one }) => ({
  monitor: one(monitors, { fields: [discoveryCursors.monitorId], references: [monitors.id] }),
}));

export const leadsRelations = relations(leads, ({ one, many }) => ({
  workspace: one(workspaces, { fields: [leads.workspaceId], references: [workspaces.id] }),
  project: one(projects, { fields: [leads.projectId], references: [projects.id] }),
  monitor: one(monitors, { fields: [leads.monitorId], references: [monitors.id] }),
  events: many(leadEvents),
}));

export const leadEventsRelations = relations(leadEvents, ({ one }) => ({
  lead: one(leads, { fields: [leadEvents.leadId], references: [leads.id] }),
  actor: one(users, { fields: [leadEvents.actorUserId], references: [users.id] }),
}));

export const providerCredentialsRelations = relations(providerCredentials, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [providerCredentials.workspaceId],
    references: [workspaces.id],
  }),
}));
