/**
 * Production migration entry point: `node packages/database/dist/migrate-cli.js`
 * Reads DATABASE_URL from the environment (used by the Docker deployment on startup).
 */
import { runMigrations } from "./migrate";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required to run migrations.");
  process.exit(1);
}

const started = Date.now();
runMigrations(url)
  .then(() => {
    console.warn(`Database migrations applied in ${Date.now() - started}ms`);
  })
  .catch((error: unknown) => {
    console.error("Database migration failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
