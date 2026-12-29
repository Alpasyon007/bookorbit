## Upstream 3.13.0 port (2026-12-21)

Base: `c79c0a58346e229905ce894886e9cfe1333302fc`. Candidate: `v3.13.0-custom.2`. Retain BookOrbit++ native audio and offline readers alongside upstream PDF bookmarks. Upstream's attested routes stay enforced and untouched; the BookOrbit++ app reads the same data through the fork's own `/api/v1/bookorbitpp` routes. Upstream migrations 0180 through 0184 are new and retained unchanged. Upgrade gates retain legacy collision and restart checks and add published 3.12.0-custom.3 and official 3.13.0.

PostgreSQL collation warnings require backing up, rebuilding affected indexes and refreshing the recorded collation version only after rebuilding; do not suppress the warning by refreshing first.

# Fork Maintenance Workflow

This fork tracks upstream (`bookorbit/bookorbit`) stable releases and carries a small set of custom patches on top. Upstream cuts every release from `main` with semantic-release and has no maintenance branches, so the patch line is maintained here.

## Branch model

| Branch         | Purpose                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `main`         | Reserved for an upstream mirror. Fast-forward only; never add custom commits.                                                         |
| `custom/3.13`  | Current patch queue: `v3.13.0` plus retained fork maintenance changes.                                                                |
| `custom/3.6`   | Previous patch queue, preserved for reference.                                                                                        |
| feature branch | One patch, based on the current patch queue. Use `BO-<issue>-<description>` when linked to an issue, otherwise `codex/<description>`. |

The current stable base is official `v3.13.0` (`c79c0a58346e229905ce894886e9cfe1333302fc`). The upgrade merges that tag into the retained custom patch history with `git merge --no-commit --no-ff v3.13.0`. Candidate release: `v3.13.0-custom.2`. The previous published release is `v3.13.0-custom.1`. The fork retains sidebar, Series Grid, cover-source, series-request and bulk Story Guide patches. See [PATCH_PLAN.md](PATCH_PLAN.md) for their boundaries and migration compatibility.

`upstream/main` can contain unreleased changes. Updating its mirror must not change the base of the patch queue. Inspect the current `main` and `origin/main` refs before advancing them; mirror maintenance is separate from updating the stable patch branch.

One-time setup:

```bash
git remote add upstream https://github.com/bookorbit/bookorbit.git
git config rerere.enabled true
```

## Patch rules

- Prefer new files over edits to upstream files. Keep edits to upstream files minimal.
- Do not reformat, rename or move upstream code.
- Add translation strings to `client/src/locales/en.json` only. Crowdin owns the other locales.
- Prefer existing settings and supported provider APIs before changing core code.
- Avoid schema changes where practical. Generate required changes with `pnpm --dir server db:generate <name>`. Never hand-write migration SQL or rewrite an already-applied migration.
- One concern per commit, so a patch can be dropped or redone on its own.
- If `pnpm-lock.yaml` conflicts, start from the upstream lockfile, reapply intentional dependency changes, regenerate with the pinned pnpm version, and review the result. Do not discard patch dependencies silently.

## Versioning

Custom releases use `v<upstream-version>-custom.<revision>`. The first release is `v3.8.0-custom.1`: upstream base `3.8.0`, custom revision `1`. The image tag omits the leading `v`: `ghcr.io/alpasyon007/bookorbit:3.8.0-custom.1`. The app and image version label retain the full Git tag.

Increment the custom revision for each changed build on the same base: `v3.8.0-custom.2`, then `v3.8.0-custom.3`. Reset it when rebasing, for example `v3.8.1-custom.1`. Revisions start at 1, without leading zeroes. Never move a published Git tag or overwrite an image with different contents; create a new custom revision. Branch pushes alone do not create releases. Numeric four-part tags such as `v3.8.0.1` are retired and cannot trigger the custom publisher.

Starting with `v3.8.0-custom.2`, each successful release also promotes `ghcr.io/alpasyon007/bookorbit:latest` to the same tested image. The alias follows newer custom versions, comparing the upstream base first and then the custom revision. Publishing jobs are serialized; rerunning an older release keeps a newer `latest` in place, and an equal version must have the same digest. Use `latest` with a deployment updater configured to pull and recreate the app. Changing the tag alone does not schedule automatic redeployment. Use an exact version or digest when you want to control upgrades manually.

The hyphenated label is accepted by Docker tags and uses SemVer's suffix syntax. Generic SemVer tools sort such a suffix below the corresponding plain release, so this fork deliberately compares the upstream base for update notifications and What's New. `v3.8.0-custom.1` therefore reports no upstream update for `v3.8.0`, but does report `v3.8.1` or `v3.9.0`. The UI shows the complete custom version. These checks concern upstream releases, not newer custom revisions. See the [SemVer precedence rules](https://semver.org/#spec-item-11).

## Building an image

Pushing a tag matching `v*.*.*-custom.*` runs `.github/workflows/custom-image.yml`. The shared validator in `scripts/fork/release-version.mjs` requires the exact custom format before checks and again before publication. The Dockerfile receives the full tag as `APP_VERSION`; images carry fork source, commit and version labels. Branch pushes do not publish an image.

The workflow builds the app for **linux/amd64 only**. Publishing depends on the reusable fork checks passing for the exact tagged commit. Add arm64 only if the deployment host needs it. The read-aloud worker is a separate image and changed upstream after 3.9. Follow the verified 3.11 Compose convention: enable `COMPOSE_PROFILES=read-aloud`, set `READ_ALOUD_WORKER_URL=http://read-aloud-worker:8787` and a shared `READ_ALOUD_WORKER_TOKEN`. Compose defaults `READ_ALOUD_WORKER_IMAGE` to `ghcr.io/bookorbit/bookorbit-read-aloud-worker:latest`; use a verified compatible digest for a reproducible deployment. Do not carry forward the old 3.9 worker pin.

### Automated publishing gate

`.github/workflows/fork-checks.yml` runs for `custom/**`, `codex/**` and `BO-*-*` branch pushes, PRs targeting a patch branch, and manual runs. `custom-image.yml` calls that same workflow when a custom release tag is pushed. A [local reusable workflow reference](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows#calling-a-reusable-workflow) uses the caller's commit; every checkout explicitly uses `github.sha`.

The required checks are:

1. Frozen dependency installation using the Node version from `Dockerfile` and pnpm pin from `package.json`.
2. Fork formatting, workflow validation and failure-path tests; application lint, type checks, unit tests, and client/server production builds.
3. `book-api-contract`, `authorization-matrix`, `book-requests`, `metadata-http-providers`, `bulk-runs`, `story-guides`, `read-aloud-jobs`, `app-attest-enforcement`, `story-guide-copies`, `story-guide-fixes`, `magazines`, `cawpile-ratings` and `series-units` E2E suites, each using its own disposable PostgreSQL 18/pgvector service. Empty test selections fail.
4. Build the production image without publishing, then run its real entrypoint against a fresh disposable database. Upgrade separate databases from the pinned published `v3.9.0-custom.2` image and pinned published `v3.12.0-custom.3` and official `v3.13.0` images. Preserve synthetic users, libraries, books, fractional series memberships, providers, preferences and bulk run data. Assert upstream editions, series units, read-only libraries and half-star schema, exact migration counts, and Story Guide kind support. Restart each upgraded image and verify no migrations repeat. Verify setup, login/session, empty library browsing/search, app version and built client assets.
5. Build the BookOrbit++ Android app from the same commit and run its unit tests. The image check packs it into the image, then verifies that both app update routes need a session and that the served package matches its description byte for byte.
6. A final gate requires every job to report `success`. Failed, cancelled, skipped or missing checks block publication.

On a release tag, the smoke-tested image is saved as a one-day artifact. Only after the gate passes can the separate publishing job download that run's archive, verify the loaded Docker image ID and revision/version labels, log in to GHCR and push it. It then pulls the published image and verifies the same image ID. `scripts/fork/publish-image.mjs` checks the existing `latest` through authenticated GHCR requests and promotes it only when appropriate, verifying the alias digest and image ID before recording success. Registry/authentication failures block promotion; only an explicit missing-manifest response permits the first alias. The job summary records the versioned image and alias digests. There is no second build. Verification jobs have only `contents: read`; only publishing receives `packages: write`. Branch and PR runs cannot publish. No manual publish bypass is provided.

The gate verifies a clean database install. Continue testing restored production backups before deploying schema changes. Add feature-specific E2E suites to the fork matrix when a patch needs them, including paths outside the current API and provider checks.

### Android app in the image

Each release image carries the Android app built from the same tag, and the server offers it to installed apps as an update ([how the app uses it](../mobile/README.md#updates-from-the-server)). There is nothing to copy: pushing the release tag builds, signs, packs and tests it.

The `android` job runs Gradle and the npm dependencies without any key. The `image` job then signs the finished package on a runner where no dependency has run, and only on a release tag. `scripts/fork/package-android.mjs` checks the app id, version and single signer, and writes `bookorbitpp.apk` and `release.json` to `mobile/release/`, which the Dockerfile copies to `/app/app-release`. A branch build uses Gradle's throwaway debug key, and that image is never published.

Signing needs two repository secrets:

| Secret                      | Value                                                    |
| --------------------------- | -------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | The keystore file, base64 encoded, holding one key       |
| `ANDROID_KEYSTORE_PASSWORD` | Its password, which must also be the password of the key |

**Android updates an app only with a package signed by the same key.** Apps built by hand without `keystore.properties` carry the debug key of the computer that built them (`%USERPROFILE%\.android\debug.keystore`, password `android`). Use that keystore to update them in place. Any other key needs one uninstall on each phone, which removes the books downloaded in the app. Keep a backup of the keystore: without it no installed app can be updated again.

```powershell
gh secret set ANDROID_KEYSTORE_BASE64 --repo Alpasyon007/bookorbit --body ([Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\.android\debug.keystore")))
gh secret set ANDROID_KEYSTORE_PASSWORD --repo Alpasyon007/bookorbit --body android
```

Without the secrets a release still publishes. The run shows a warning, the image has no app, and the server says it offers no update. The published image is public, so once they are set anyone can take the app out of it; [Licence obligations](#licence-obligations) covers the name it may carry.

`scripts/fork/android-version.mjs` turns the tag into Android's version: `v3.14.0-custom.2` is version code `3140002`. Minor, patch and custom revision have two digits each, and the script stops a release that would need a third.

### UK metadata companion image

The optional [UK metadata companion](../providers/uk-metadata/README.md) is released independently of the app. The `UK Metadata Provider` workflow checks provider and release files on branch pushes and pull requests. Only a pushed `uk-metadata-vMAJOR.MINOR.PATCH` tag can publish. The tag must match `providers/uk-metadata/package.json`, and the image and OCI version use `MAJOR.MINOR.PATCH` without the Git prefix. For example, `uk-metadata-v0.1.0` targets `ghcr.io/alpasyon007/bookorbit-uk-metadata:0.1.0`.

The workflow installs the provider's locked dependencies, checks formatting, runs the provider and release tests, and builds a single linux/amd64 image. It verifies the production entrypoint over loopback, including authentication, version and cover capability on every provider path. The publishing job loads the verified archive, checks the image ID and source revision/version labels, then uses the app's immutable-tag and monotonic-`latest` checks with the provider's release version. The registry digest and image ID must match before the workflow reports success. The two workflows publish different images and use separate release tags.

### Portable patch boundaries

| Fork-owned boundary                           | Purpose                                                               | Upstream dependency to check on upgrade                   |
| --------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------- |
| `.github/workflows/fork-checks.yml`           | Check orchestration and image verification                            | Package scripts, E2E suite IDs and Dockerfile             |
| `.github/workflows/custom-image.yml`          | Tag-only publication of the tested artifact                           | Reusable workflow outputs and Docker image labels         |
| `.github/workflows/uk-metadata-image.yml`     | Independent provider checks and tag-only publishing                   | Companion package manifest and HTTP provider contract     |
| `.github/actions/fork-setup/action.yml`       | Thin toolchain adapter                                                | Manifest pin and Docker base declaration                  |
| `scripts/fork/`                               | Gate logic, disposable-container smoke contract and Android packaging | Public authentication, library and app-info API contracts |
| `docs/FORK_WORKFLOW.md`, `docs/PATCH_PLAN.md` | Porting procedure and patch inventory                                 | Current stable base and retained patch decisions          |

No upstream workflow, package script, Dockerfile or application source file is changed by this foundation. Reapply the fork-owned files together, then run the checks on the new base. A changed toolchain declaration or API contract should fail visibly so the small adapter or smoke contract can be reviewed.

Custom-version compatibility is a separate runtime patch: `server/src/common/utils/upstream-version.utils.ts` owns upstream-base parsing, with narrow hooks in `app-info.service.ts` and `release-notes.service.ts`. The sidebar's `client/src/components/sidebar/versionUi.ts` accepts custom labels for update indicators without linking them to nonexistent upstream releases. The patch preserves the displayed label, supports reading legacy numeric versions, and rejects malformed custom versions. Port these adapters and their regression tests together; revisit the three hooks if upstream changes its update/release-note handling. The general KOReader version parser is unaffected.

Custom release notes are another small adapter: `server/src/modules/release-notes/custom-releases/` holds the bundled catalog and selection policy. `ReleaseNotesService` combines these notes with the existing upstream feed. Both streams retain bounded pages, at most 30 custom and 30 upstream records per archive page, without shifting upstream page offsets. Popup results retain the existing four-release cap. Only custom notes at or below the running custom version are exposed; local notes remain available with upstream checks disabled or unavailable. The client hook in `whats-new.logic.ts` delegates custom revision ordering to `custom-release-version.ts`, so the existing per-user read state and popup preferences work for revision upgrades. Upstream update notifications still compare only the upstream base.

Before each custom release, add its user-facing highlights and full change description to `custom-releases/catalog.ts`, with the exact Git tag, release date and fork source link. Include actual delivered changes, not planned features. The container smoke test disables external update checks on its disposable instance and requires useful notes for the exact release tag, so a missing entry blocks publication. Keep the catalog, helper tests, service integration and client comparator together when porting this patch. No database migration or extra GitHub release feed is required.

Historical compatibility: the v3.8.0 authorization test inventory omitted `POST /admin/download-clients/validate`. A separate compatibility patch adds `server/test/e2e/authorization-matrix/route-inventory/routes-fork.json` and registers it through the inventory manifest. It preserves the existing parity assertion and adds the route to the permission/API-key probes. On each upstream upgrade, check whether upstream now inventories the route; if so, remove only the duplicate route entry while retaining the custom route inventory and manifest registration. Do not add it to the uncovered-route baseline or skip the failing test.

For v3.9.0, upstream inventories the download-client validation route, so the duplicate was removed. Its inventory omits `GET /setup-overview`, which is included in the fork inventory with its app-settings permission and read API-key requirement. Recheck that entry on the next upstream upgrade. In v3.11.0 upstream inventories setup overview, so the duplicate was removed. Its inventory omits `DELETE /reading-history/:attemptId`; the fork inventory records its write API-key requirement and user-scoped behavior. Recheck this entry on the next upgrade.

For the retained footer, Series Grid, cover sources and series requests, see [PATCH_PLAN.md](PATCH_PLAN.md) for exact helpers, hooks, dependencies and acceptance checks. Keep implementation in a named feature/service/composable and use the owning module's exported interface. Prefer existing HTTP metadata providers or indexer plugins for source integrations. Keep upstream wiring changes small and identifiable; avoid copying whole upstream components or querying another module's database internals. Preserve shared types, ownership/permission checks and stable persisted IDs. Each patch needs its own acceptance tests and a ledger entry describing its injection points. Do not introduce a general plugin framework until an actual feature requires it.

Use Node >=24 and the pinned `pnpm@12.29.0`; upstream CI and Docker use Node 26. Run from the repository root:

```bash
pnpm install --frozen-lockfile
pnpm run verify
pnpm run build:client
pnpm run build:server
```

Also run the E2E suites relevant to the patch, selected from `scripts/e2e/suite-registry.mjs`. Use a dedicated test database, never the real library database. Some suites reset their database. Preview and smoke-test the built image before using it with real data.

After the exact candidate passes verification, publish it with:

```bash
git switch custom/3.13
git tag -a v3.13.0-custom.2 -m "custom build 3.13.0-custom.2"
git push origin custom/3.13 v3.13.0-custom.2
```

Once the candidate is published, deploy with `APP_IMAGE=ghcr.io/alpasyon007/bookorbit:3.13.0-custom.2` in the deployment environment, or pin the tested image digest. Do not use upstream image names for fork builds.

Production Compose uses PostgreSQL 18 with pgvector. The app entrypoint applies database migrations before startup; there is no separate migration job. Before upgrading a running instance, back up the database and app data and test the upgrade on a restored copy. The v3.6.0 to v3.8.0 upgrade includes migrations 0132 through 0142; **0132 removes podcast tables and data**. Record the previous image digest and database backup together, because image rollback alone does not reverse migrations. Updating this repository does not deploy it or migrate an existing database.

## Syncing with upstream

```bash
git fetch upstream --tags
git switch main
git merge --ff-only upstream/main
git push origin main
```

Only push the mirror after checking the fork's workflow state below. Do not deploy `main`.

### Picking up a fix before the next stable release

```bash
git switch custom/3.13
git cherry-pick -x <sha-from-upstream-main>
```

`-x` records the upstream commit in the message. If the fix needs a migration that is not in the base, do not cherry-pick it. Wait for the next stable release.

### Moving to a new stable release

For this release the published custom history is preserved rather than replayed:

```bash
git switch -c custom/3.13 v3.12.0-custom.3
git merge --no-commit --no-ff v3.13.0
# Resolve the reviewed hooks, run all gates, then commit the integration.
```

The verified official tag resolves to `c79c0a58346e229905ce894886e9cfe1333302fc`. Future upgrades should review each patch and omit upstream replacements. Retain the old release tags and migration history.

Only unpublished, unapplied custom migrations may be regenerated. For a migration already deployed, retain its history, reconcile upstream schema/journal conflicts, and design a forward upgrade path. Test both a clean database and a restored database containing the previous custom release before deployment.

## Upstream workflows

The upstream workflows are left untouched to reduce upgrade conflicts. Before the foundation rollout on 12 November 2026, the fork's Actions API reported Actions enabled but **zero registered workflows**. That did not prove individual upstream workflows were disabled.

Before enabling hosted builds or pushing the `main` mirror, inspect `gh workflow list --all --repo Alpasyon007/bookorbit`. Keep upstream publishing, release, translation, chart, and issue-maintenance workflows disabled on the fork. Enable `Custom Image`, `Fork Checks` and `UK Metadata Provider` explicitly. Upstream `CI` targets `main`, while `Fork Checks` covers the patch branches. Push only the intended release tag.

## Licence obligations

The AGPL additional terms in `ADDITIONAL_TERMS.md` apply to this fork:

- Keep the "Powered by BookOrbit" notice in the About / Legal Notices screen.
- A modified version must state that it is a modified version and not an official release, with a modification date.
- Do not use the BookOrbit name or logo as primary branding.
- Offer users the Corresponding Source of the exact version being served.

## Update checks and release notes

The in-app update check and release notes read from `bookorbit/bookorbit` on GitHub (`server/src/modules/app-info/app-info.constants.ts` and `GITHUB_RELEASES_REPO`). That is intentional here: the instance reports when a new upstream stable release exists, and What's New shows upstream release notes up to the running base version.

## Historical upstream 3.9.0 integration

The following records the November 2026 integration. It is not the deployment or port procedure for the current 3.12 candidate.

The official base is `c1dd6b4f1947ff50843a155e12e70f1e7d15f0c7`. The fork retains its published custom history with a merge rather than replaying already published commits. Release target: `v3.9.0-custom.1` and the same verified image under `latest`. The UK metadata companion remains independently released at `0.1.0`.

Upstream migrations 0143 through 0161 are retained unchanged, including their snapshots and journal. The release gate checks a fresh database and an upgrade from the pinned custom.11 image with synthetic users, library, book, fractional series membership and preferences, followed by an idempotent restart. This does not test a production backup or replace deployment backups. Index creation can take longer on populated databases.

Upstream now inventories the download-client validation route; remove only that duplicate from the fork inventory and preserve custom routes. Keep new AppInfo AI service dependencies when reconnecting custom version parsing. No new upstream workflow files or metadata HTTP-provider protocol changes were found. Keep upstream publishing and maintenance workflows disabled; the enabled fork workflows are Custom Image, Fork Checks and UK Metadata Provider.
