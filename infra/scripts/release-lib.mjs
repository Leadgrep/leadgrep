// Shared helpers for set-version.mjs and release-check.mjs.

import { readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const COMPOSE_FILE = join(ROOT, "docker-compose.yml");
export const CHANGELOG_FILE = join(ROOT, "CHANGELOG.md");

/** major.minor.patch with an optional prerelease suffix such as -rc.1. */
export const VERSION_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** The root package.json and those of every app and package. */
export function packageFiles() {
  const files = [join(ROOT, "package.json")];
  for (const group of ["apps", "packages"]) {
    for (const entry of readdirSync(join(ROOT, group), { withFileTypes: true })) {
      const file = join(ROOT, group, entry.name, "package.json");
      if (entry.isDirectory() && existsSync(file)) files.push(file);
    }
  }
  return files;
}

/** Every `${LEADGREP_VERSION:-x}` default in the compose file. */
export function composeVersions(compose) {
  return [...compose.matchAll(/\$\{LEADGREP_VERSION:-([^}]+)\}/g)].map((match) => match[1]);
}
