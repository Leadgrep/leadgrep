#!/usr/bin/env node
// Checks that a release tag matches the repository before anything is published, and writes the
// tag's CHANGELOG.md section as release notes. Run by .github/workflows/release.yml; see
// docs/releasing.md.
//
//   node infra/scripts/release-check.mjs v0.1.0 [notes-file]
//
// A prerelease tag (v0.1.0-rc.1) is checked against version 0.1.0.

import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import {
  CHANGELOG_FILE,
  COMPOSE_FILE,
  ROOT,
  VERSION_PATTERN,
  composeVersions,
  packageFiles,
} from "./release-lib.mjs";

const [tag, notesFile] = process.argv.slice(2);
if (!tag) {
  console.error("Usage: node infra/scripts/release-check.mjs <vX.Y.Z[-pre]> [notes-file]");
  process.exit(1);
}

const problems = [];
const tagVersion = tag.replace(/^v/, "");
if (!tag.startsWith("v") || !VERSION_PATTERN.test(tagVersion)) {
  console.error(`"${tag}" is not a release tag such as v0.1.0 or v0.1.0-rc.1.`);
  process.exit(1);
}
const version = tagVersion.split("-")[0];

for (const file of packageFiles()) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  if (pkg.version !== version) {
    problems.push(
      `${relative(ROOT, file)} has version ${pkg.version ?? "(none)"}, expected ${version}`,
    );
  }
}

const defaults = composeVersions(readFileSync(COMPOSE_FILE, "utf8"));
if (defaults.length === 0) problems.push("docker-compose.yml has no LEADGREP_VERSION default");
for (const value of new Set(defaults)) {
  if (value !== version) {
    problems.push(`docker-compose.yml defaults LEADGREP_VERSION to ${value}, expected ${version}`);
  }
}

const changelog = readFileSync(CHANGELOG_FILE, "utf8");
const heading = new RegExp(
  `^## \\[${version.replaceAll(".", "\\.")}\\] - \\d{4}-\\d{2}-\\d{2}$`,
  "m",
);
const match = heading.exec(changelog);
let notes = "";
if (!match) {
  problems.push(`CHANGELOG.md has no dated section "## [${version}] - YYYY-MM-DD"`);
} else {
  const start = match.index + match[0].length;
  const next = changelog.slice(start).search(/^## |^\[[^\]]+\]: /m);
  notes = changelog.slice(start, next === -1 ? undefined : start + next).trim();
  if (!notes) problems.push(`CHANGELOG.md section ${version} is empty`);
}

if (problems.length > 0) {
  console.error(`Release ${tag} does not match the repository:`);
  for (const problem of problems) console.error(`- ${problem}`);
  console.error("Fix with infra/scripts/set-version.mjs and CHANGELOG.md (docs/releasing.md).");
  process.exit(1);
}

if (notesFile) writeFileSync(notesFile, `${notes}\n`);
console.log(
  `Release ${tag} matches version ${version} (${packageFiles().length} packages, compose, changelog).`,
);
