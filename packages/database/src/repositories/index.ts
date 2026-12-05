import type { Repositories, UnitOfWork } from "@leadgrep/core";
import type { Database, DatabaseExecutor } from "../client";
import { createLeadRepository } from "./leads";
import { createMonitorRepository } from "./monitors";
import { createProjectRepository } from "./projects";
import { createProviderCredentialRepository } from "./provider-credentials";
import {
  createDiscoveryCursorRepository,
  createLeadEventRepository,
  createMonitorRunRepository,
} from "./runs-and-events";
import { createStatisticsRepository } from "./statistics";
import { createWorkspaceAISettingsRepository } from "./workspace-ai-settings";
import { createWorkspaceRepository } from "./workspaces";

/** All PostgreSQL repositories bound to a database connection or transaction. */
export function createRepositories(db: DatabaseExecutor): Repositories {
  return {
    workspaces: createWorkspaceRepository(db),
    projects: createProjectRepository(db),
    monitors: createMonitorRepository(db),
    monitorRuns: createMonitorRunRepository(db),
    discoveryCursors: createDiscoveryCursorRepository(db),
    leads: createLeadRepository(db),
    leadEvents: createLeadEventRepository(db),
    providerCredentials: createProviderCredentialRepository(db),
    workspaceAISettings: createWorkspaceAISettingsRepository(db),
    statistics: createStatisticsRepository(db),
  };
}

/** Runs work in a PostgreSQL transaction; any thrown error rolls everything back. */
export function createUnitOfWork(db: Database): UnitOfWork {
  return {
    transaction: (work) => db.transaction((tx) => work(createRepositories(tx))),
  };
}

export {
  createDiscoveryCursorRepository,
  createLeadEventRepository,
  createLeadRepository,
  createMonitorRepository,
  createMonitorRunRepository,
  createProjectRepository,
  createProviderCredentialRepository,
  createStatisticsRepository,
  createWorkspaceAISettingsRepository,
  createWorkspaceRepository,
};
