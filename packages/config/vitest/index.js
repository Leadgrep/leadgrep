// @ts-check
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { configDefaults, defineConfig } from "vitest/config";

/**
 * Shared Vitest config with two projects:
 *  - `unit`        — `*.test.ts`, no external services (run by `pnpm test`)
 *  - `integration` — `*.integration.test.ts`, needs Docker PostgreSQL/Redis
 *                    (run by `pnpm test:integration`), loads the monorepo root `.env`.
 *
 * @param {string} packageDir  the consuming package's directory (`import.meta.dirname`)
 */
export function createVitestConfig(packageDir) {
  const rootEnvFile = resolve(packageDir, "../../.env");
  /** @type {Record<string, string>} */
  const rootEnv = existsSync(rootEnvFile)
    ? /** @type {Record<string, string>} */ (parseEnv(readFileSync(rootEnvFile, "utf8")))
    : {};
  const integrationEnv = { ...rootEnv, ...filterDefined(process.env) };
  assertRequiredServices(integrationEnv);

  return defineConfig({
    test: {
      projects: [
        {
          test: {
            name: "unit",
            root: packageDir,
            include: ["src/**/*.test.ts"],
            exclude: [...configDefaults.exclude, "src/**/*.integration.test.ts"],
          },
        },
        {
          test: {
            name: "integration",
            root: packageDir,
            include: ["src/**/*.integration.test.ts"],
            // Real environment variables win over the .env file.
            env: integrationEnv,
            testTimeout: 30_000,
            hookTimeout: 60_000,
          },
        },
      ],
    },
  });
}

/** Variables the integration tests need; without them the tests skip themselves. */
const SERVICE_VARIABLES = ["DATABASE_URL", "REDIS_URL", "ENCRYPTION_KEY"];

/**
 * Integration tests skip when PostgreSQL/Redis are not configured, so a run without them still
 * "passes". CI sets LEADGREP_REQUIRE_SERVICES=1 to turn a missing variable into a failure instead.
 *
 * @param {Record<string, string>} env
 */
function assertRequiredServices(env) {
  if (process.env.LEADGREP_REQUIRE_SERVICES !== "1") return;
  const missing = SERVICE_VARIABLES.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `LEADGREP_REQUIRE_SERVICES=1 but ${missing.join(", ")} not set: integration tests would be skipped`,
    );
  }
}

/** @param {NodeJS.ProcessEnv} env */
function filterDefined(env) {
  /** @type {Record<string, string>} */
  const result = {};
  for (const [key, value] of Object.entries(env)) if (value !== undefined) result[key] = value;
  return result;
}
