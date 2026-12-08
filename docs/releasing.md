# Releasing

A release is a `vX.Y.Z` tag. Pushing it runs `.github/workflows/release.yml`:

1. **verify**: `infra/scripts/release-check.mjs` checks that the tag matches every `package.json`
   version, the `LEADGREP_VERSION` default in `docker-compose.yml` and a dated `CHANGELOG.md`
   section. That section becomes the release notes.
2. **ci**: the whole CI workflow (`ci.yml`) on the tagged commit, including the Docker smoke test.
3. **build**: the web and worker images, natively on amd64 and arm64 runners, pushed by digest.
4. **merge**: one multi-platform image per app, tagged `X.Y.Z`, `X.Y` and `latest` (prereleases get
   only their own version tag, e.g. `0.2.0-rc.1`).
5. **release**: the GitHub release with the notes, `docker-compose.yml` and `env.example` (the
   release's `.env.example`; GitHub renames files starting with a dot). Tags with a suffix such as
   `-rc.1` are marked as prereleases.

Nothing is published unless steps 1 and 2 pass. Images go to `ghcr.io/leadgrep/leadgrep-web` and
`ghcr.io/leadgrep/leadgrep-worker`, using the workflow's own `GITHUB_TOKEN`; no secrets are needed.
The `@leadgrep/*` packages are versioned with the release but not published to npm.

## Steps

```bash
node infra/scripts/set-version.mjs 0.2.0      # every package.json and the compose default
```

1. In `CHANGELOG.md`, move the `## [Unreleased]` entries under `## [0.2.0] - YYYY-MM-DD` and update
   the compare links at the bottom.
2. Check: `node infra/scripts/release-check.mjs v0.2.0`, then the usual checks (`pnpm format:check`,
   `pnpm turbo run build lint typecheck test`).
3. Commit and push `main`; wait for CI.
4. Tag a release candidate and push it:

   ```bash
   git tag -a v0.2.0-rc.1 -m "LeadGrep v0.2.0-rc.1"
   git push origin v0.2.0-rc.1
   ```

5. When the workflow has finished, try the candidate: in an empty folder, download the prerelease's
   `docker-compose.yml` and `env.example` (as `.env`), set `LEADGREP_VERSION=0.2.0-rc.1` and the
   secrets, `docker compose up -d`, sign up, run a monitor.
6. Tag the release from the same commit:

   ```bash
   git tag -a v0.2.0 -m "LeadGrep v0.2.0"
   git push origin v0.2.0
   ```

A fix after a candidate gets a new candidate (`-rc.2`). A tag that was pushed is never moved:
GHCR and users may already have its images.

## First release only: make the images public

GHCR creates new packages as private. After the first release workflow, open the organization's
**Packages** tab on GitHub, and for `leadgrep-web` and `leadgrep-worker` choose **Package
settings → Change visibility → Public**. The organization must allow public packages (organization
**Settings → Packages**). The images' `org.opencontainers.image.source` label links them to the
repository automatically.

## If the workflow fails

- **verify**, **ci** or **build**: nothing user-facing was published (the build pushes untagged
  images by digest only, which are harmless). Fix the problem on `main`, delete the tag
  (`git push origin :refs/tags/vX.Y.Z` and `git tag -d vX.Y.Z`) and tag the new commit.
- **merge**: if one image was published under the version tag and the other was not, re-run the
  failed jobs from the Actions tab. If the code has to change, release the next patch version
  instead of moving the tag.
- **release**: the images are published; re-run the job from the Actions tab.
