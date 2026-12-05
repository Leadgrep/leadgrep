import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

const repoRoot = path.join(import.meta.dirname, "../..");

/**
 * One .env for the whole monorepo (worker, web, scripts). Next.js only reads .env files from
 * apps/web, so the root file is merged here; real environment variables always win. (Calling
 * @next/env's loadEnvConfig again is a no-op: Next has already cached its first load.)
 */
const rootEnvFile = path.join(repoRoot, ".env");
if (existsSync(rootEnvFile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(rootEnvFile, "utf8")))) {
    process.env[key] ??= value;
  }
}

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (apps/web/Dockerfile, later phase).
  output: "standalone",
  // Trace files from the monorepo root so workspace packages are included in standalone output.
  outputFileTracingRoot: repoRoot,
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
