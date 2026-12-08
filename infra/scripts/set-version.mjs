#!/usr/bin/env node
// Sets the release version everywhere it is recorded: every package.json in the workspace and the
// LEADGREP_VERSION default in docker-compose.yml. See docs/releasing.md.
//
//   node infra/scripts/set-version.mjs 0.2.0

import { readFileSync, writeFileSync } from "node:fs";
import {
  COMPOSE_FILE,
  ROOT,
  VERSION_PATTERN,
  composeVersions,
  packageFiles,
} from "./release-lib.mjs";

const version = process.argv[2];
if (!version || !VERSION_PATTERN.test(version) || version.includes("-")) {
  console.error("Usage: node infra/scripts/set-version.mjs <major.minor.patch>");
  process.exit(1);
}

for (const file of packageFiles()) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  // Keep "version" right after "name", where npm puts it.
  const updated = {};
  for (const [key, value] of Object.entries(pkg)) {
    if (key === "version") continue;
    updated[key] = value;
    if (key === "name") updated.version = version;
  }
  writeFileSync(file, `${JSON.stringify(updated, null, 2)}\n`);
}

const compose = readFileSync(COMPOSE_FILE, "utf8");
if (composeVersions(compose).length === 0) {
  console.error("docker-compose.yml has no LEADGREP_VERSION default to update.");
  process.exit(1);
}
writeFileSync(
  COMPOSE_FILE,
  compose.replace(/(\$\{LEADGREP_VERSION:-)[^}]+(\})/g, `$1${version}$2`),
);

console.log(
  `Version set to ${version} in ${packageFiles().length} package.json files and docker-compose.yml (${ROOT}).`,
);
console.log("Next: add a dated CHANGELOG.md section for it (see docs/releasing.md).");
