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
            env: { ...rootEnv, ...filterDefined(process.env) },
            testTimeout: 30_000,
            hookTimeout: 60_000,
          },
        },
      ],
    },
  });
}

/** @param {NodeJS.ProcessEnv} env */
function filterDefined(env) {
  /** @type {Record<string, string>} */
  const result = {};
  for (const [key, value] of Object.entries(env)) if (value !== undefined) result[key] = value;
  return result;
}
