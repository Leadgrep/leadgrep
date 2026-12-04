import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as relations from "./relations";
import * as tables from "./schema";

export const schema = { ...tables, ...relations };

export interface CreateDatabaseOptions {
  /** Connection pool size. */
  max?: number;
  /** Shown in `pg_stat_activity`, useful to tell web and worker connections apart. */
  applicationName?: string;
  /** Log SQL statements (development only — never enable where queries may contain secrets). */
  logQueries?: boolean;
}

function createClients(url: string, options: CreateDatabaseOptions) {
  const client = postgres(url, {
    max: options.max ?? 10,
    connection: { application_name: options.applicationName ?? "leadgrep" },
    onnotice: () => undefined,
  });
  const db = drizzle(client, { schema, logger: options.logQueries ?? false });
  return { client, db };
}

export type Database = ReturnType<typeof createClients>["db"];

/** Anything that can run queries: the database or a transaction. */
export type DatabaseExecutor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface DatabaseConnection {
  db: Database;
  /** Closes the pool; waits up to 5s for in-flight queries. */
  close(): Promise<void>;
}

/** Creates a pooled PostgreSQL connection with the LeadGrep schema. */
export function createDatabase(
  url: string,
  options: CreateDatabaseOptions = {},
): DatabaseConnection {
  const { client, db } = createClients(url, options);
  return {
    db,
    close: () => client.end({ timeout: 5 }),
  };
}
