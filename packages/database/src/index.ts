/**
 * @leadgrep/database — PostgreSQL schema (Drizzle ORM), connection and migrations.
 * Repositories implement the @leadgrep/core persistence ports.
 */
export {
  createDatabase,
  schema,
  type CreateDatabaseOptions,
  type Database,
  type DatabaseConnection,
  type DatabaseExecutor,
} from "./client";
export { MIGRATIONS_FOLDER, runMigrations } from "./migrate";
export {
  createDiscoveryCursorRepository,
  createLeadEventRepository,
  createLeadRepository,
  createMonitorRepository,
  createMonitorRunRepository,
  createProjectRepository,
  createProviderCredentialRepository,
  createRepositories,
  createStatisticsRepository,
  createUnitOfWork,
  createWorkspaceRepository,
} from "./repositories";
export * from "./relations";
export * from "./schema";

// Query helpers re-exported so consumers share this package's drizzle-orm instance.
export {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
