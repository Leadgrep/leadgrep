import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { createDatabase, type DatabaseConnection } from "./client";
import { runMigrations } from "./migrate";

export interface TestDatabase extends DatabaseConnection {
  url: string;
  /** Closes connections and drops the temporary database. */
  drop(): Promise<void>;
}

/**
 * Creates an isolated, fully migrated temporary database for integration tests.
 * Requires a PostgreSQL role allowed to CREATE DATABASE (the Docker dev role is).
 * Never point this at production.
 */
export async function createTestDatabase(
  baseUrl: string | undefined = process.env.DATABASE_URL,
): Promise<TestDatabase> {
  if (!baseUrl) throw new Error("DATABASE_URL is required for integration tests");

  // Generated name contains only [a-z0-9_], so interpolating it into DDL is safe.
  const name = `leadgrep_test_${randomUUID().replaceAll("-", "")}`;
  const admin = postgres(baseUrl, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`CREATE DATABASE "${name}"`);

  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  const testUrl = url.toString();

  try {
    await runMigrations(testUrl);
  } catch (error) {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.end();
    throw error;
  }

  const connection = createDatabase(testUrl, { max: 5, applicationName: "leadgrep-test" });
  return {
    ...connection,
    url: testUrl,
    async drop() {
      await connection.close();
      await admin.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await admin.end();
    },
  };
}
