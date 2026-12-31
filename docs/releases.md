# Versioning and releases

Releases are semantic versions: `vX.Y.Z`, three numbers with no prerelease suffix.

[Back to the documentation index](README.md)

## Contents

- [Version numbers and code names](#version-numbers-and-code-names)
- [Supported versions](#supported-versions)
  - [Grace period](#grace-period)
- [Where the version is shown](#where-the-version-is-shown)
- [Pin a version or move to another](#pin-a-version-or-move-to-another)
- [What the update check offers](#what-the-update-check-offers)
- [Release policy](#release-policy)
- [Cutting a release](#cutting-a-release)
  - [Deprecate the previous release](#deprecate-the-previous-release)

Releases are semantic versions: `vX.Y.Z`, three numbers with no prerelease suffix. `X` is the major line, `Y` is the maintenance line, and `Z` is the patch. The root `package.json` `version` is the version of the tree you have. A GitHub Release and its git tag use the same numbers with a leading `v`.

This tree is v3.5.9, code name Lodestar. v1.0.5 was the first release, code name Atlas, and v1.0.6 was the patch after it. Each published tag has a GitHub Release, listed on the [Releases page](https://github.com/NetworkNerd1337/NerdGram1337/releases). GHCR has `v3.5.9`, `:latest`, and the tags of earlier releases. The image for this tree is `ghcr.io/networknerd1337/nerdgram1337:v3.5.9`. Support and the grace period are in [Supported versions](#supported-versions).

## Version numbers and code names

A code name belongs to a milestone. The key in the map is the major and the minor where that name starts. The name covers every patch of that minor until a later patch key. It also covers later minors of the same major until the next key. The last key of a major covers only its own minor, so a later minor stays unnamed until it has a key. A minor before the first key of that major stays unnamed. A patch stays on the name of its minor unless a patch key starts a new name.

| Versions | Code name | First release |
| --- | --- | --- |
| 1.0.y through 1.4.y | Atlas | v1.0.5 |
| 1.5.y | Compass | 1.5.0 |
| 1.6.y | Galileo | 1.6.0 |
| 1.7.y, including 1.7.0 and 1.7.5 | Navigator | 1.7.0 |
| 1.8.y, including 1.8.0 and 1.8.5 | Meridian | 1.8.0 |
| 1.9 | not named | |
| 2.0 | not named | |
| 2.1.0 through 2.1.4 | Zenith | 2.1.0 |
| 2.1.5 and later 2.1.y | Azimuth | 2.1.5 |
| 2.5.0 through 2.5.4 | Crossstaff | 2.5.0 |
| 2.5.5 and later 2.5.y | Theodolite | 2.5.5 |
| 2.6.0 through 2.6.4 | Astrolabe | 2.6.0 |
| 2.6.5 through 2.6.9 | Quadrant | 2.6.5 |
| 2.7.0 and 2.7.1 | Octant | 2.7.0 |
| 2.7.5, 2.7.6, 2.7.7, 2.7.8, 2.7.9, 2.7.10, 2.7.11, 2.7.12, and 2.7.13 | Chronometer | 2.7.5 |
| 3.0.y | Horizon | 3.0.0 |
| 3.1.0 through 3.1.4 | Latitude | not published on its own, shipped in 3.2.5 |
| 3.1.5 and later 3.1.y | Longitude | not published on its own, shipped in 3.2.5 |
| 3.2.0 through 3.2.4 | Equator | not published on its own, shipped in 3.2.5 |
| 3.2.5 and later 3.2.y | Sextant | 3.2.5 |
| 3.3 and 3.4 | skipped, no release | |
| 3.5.y | Lodestar | 3.5.0 |

1.4.8 is the last Atlas release. There was no separate 1.8.0 tag. 1.8.5 ships milestone 1.8.0 and milestone 1.8.5. There was no separate 3.1.0, 3.1.5, or 3.2.0 tag. 3.2.5 ships milestones 3.1.0 Latitude, 3.1.5 Longitude, 3.2.0 Equator, and 3.2.5 Sextant. 3.2.5 and 3.2.10 are Sextant. There was no 3.3 or 3.4 release. 3.5.0 follows 3.2.10, because it moves the diagram engine to Mermaid 13. 3.5.0, 3.5.1, 3.5.2, 3.5.3, 3.5.4, 3.5.5, 3.5.6, 3.5.7, 3.5.8, and 3.5.9 are Lodestar. This tree is v3.5.9, code name Lodestar. 2.7.5, 2.7.6, 2.7.7, 2.7.8, 2.7.9, 2.7.10, 2.7.11, 2.7.12, 2.7.13, 2.7.14, 2.7.15, 2.7.16, 2.7.17, 2.7.18, and 2.7.19 are Chronometer. 3.0.0, 3.0.1, 3.0.2, 3.0.3, 3.0.4, and 3.0.5 are Horizon. A later patch keeps the name of the latest key at or before it. A 2.7.5 or later 2.7 patch is Chronometer. A 3.0 patch is Horizon. A 3.1 patch before 3.1.5 is Latitude, and 3.1.5 or later is Longitude. A 3.2 patch before 3.2.5 is Equator, and 3.2.5 or later is Sextant. The map would name a 3.3 or 3.4 version Sextant, but none was released. A 3.5 patch is Lodestar. 3.6 has no name yet. 1.9 and 2.0.y are not named.

Which number moves:

- **Patch (`Z`).** A small fix. The code name stays, and only the third number changes.
- **Minor (`Y`).** A larger change on the same major line. The second number increases and the third goes back to 0. The code name changes when that minor has its own entry in the map.
- **Major (`X`).** A new line. It starts at minor 0. The name is the row in the table above. 2.0 is not named. 3.0 is Horizon.

The running app shows the version and the code name together.

The `codenames` map in the root `package.json` is the source of truth. The key is the major and the minor where the name starts, or a later patch when the name changes inside that minor. The starting keys are `"1.0"`, `"1.5"`, `"1.6"`, `"1.7"`, `"1.8"`, `"2.1"`, `"2.1.5"`, `"2.5"`, `"2.5.5"`, `"2.6"`, `"2.6.5"`, `"2.7"`, `"2.7.5"`, `"3.0"`, `"3.1"`, `"3.1.5"`, `"3.2"`, `"3.2.5"`, and `"3.5"`. A release whose minor has no entry fails `npm run version:check`. 1.9 and 2.0 have no entry. A later 2.y has no entry until it is added. Later patch keys that keep the same name are `"2.5.6"`, `"2.5.7"`, `"2.6.6"`, `"2.6.7"`, `"2.6.8"`, `"2.6.9"`, `"2.7.6"`, `"2.7.7"`, `"2.7.8"`, `"2.7.9"`, `"2.7.10"`, `"2.7.11"`, `"2.7.12"`, `"2.7.13"`, `"2.7.14"`, `"2.7.15"`, `"2.7.16"`, `"2.7.17"`, `"2.7.18"`, and `"2.7.19"`. `"3.0"` covers 3.0.0 and later 3.0 patches. `"3.2.5"` covers 3.2.5 and later 3.2 patches. `"3.5"` covers 3.5.0 and later 3.5 patches. The GitHub Release title for a tag is `vX.Y.Z Code name`.

## Supported versions

Support covers the life of a major.minor line. Every 3.5.x release is supported until the next minor or major release, for example 3.6.0 or 4.0.0. After that release, 3.5.x gets no support and no fixes. Within a line, only the newest release is published. That release is 3.5.9. Security fixes land there. 3.5.9 is published to npm, Docker and GHCR, and the GitHub Release. 3.5.8 is the previous release. 3.5.0 ended support for the 3.2 line. There were no 3.1, 3.3, or 3.4 releases. Pull `ghcr.io/networknerd1337/nerdgram1337:latest` for this release. Versions below 3.5 are not supported.

When a milestone release is published, the previous release is deprecated immediately and loses support that same day. `npm deprecate` marks it with an "upgrade to latest" message. Its npm version and GHCR version tag stay published for 30 days, so pinned installs and lockfiles keep working while people upgrade. After 30 days, that version can be unpublished from npm where npm allows it, and its GHCR version tag can be removed. The maintainer decides when, and nothing is removed automatically. Only the previous release gets that grace period.

npm versions older than 2.1.21 are deprecated and are not supported. No GHCR release tag has been removed so far, so older image tags can still be pulled, but they are not supported and can be removed at any time. Pinning an older version is not supported long term. Git tags stay for a checkout. The same policy is in the [security policy](../SECURITY.md#supported-versions).

### Grace period

| Version | Deprecated on | Grace through | Notes |
| --- | --- | --- | --- |
| 3.5.9 | | | Current release. Lodestar maintenance release. |
| 3.5.8 | 2026-12-31 | 2027-01-29 | Previous release. Lodestar maintenance release. |
| 3.5.7 | 2026-12-30 | 2027-01-28 | Lodestar maintenance release. |
| 3.5.6 | 2026-12-29 | 2027-01-27 | Lodestar maintenance release. |
| 3.5.5 | 2026-12-28 | 2027-01-26 | Lodestar maintenance release. |
| 3.5.4 | 2026-12-27 | 2027-01-25 | Lodestar maintenance release. |
| 3.5.3 | 2026-12-27 | 2027-01-25 | Lodestar maintenance release. |
| 3.5.2 | 2026-12-24 | 2027-01-22 | Lodestar maintenance release. |
| 3.5.1 | 2026-12-23 | 2027-01-21 | Lodestar maintenance release. |
| 3.5.0 | 2026-12-22 | 2027-01-20 | Lodestar. Mermaid 13. |
| 3.2.10 | 2026-12-21 | 2027-01-19 | Sextant maintenance release. |
| 3.2.5 | 2026-12-19 | 2027-01-17 | Ships 3.1.0, 3.1.5, 3.2.0, and 3.2.5. |
| 3.0.5 | 2026-12-17 | 2027-01-15 | |
| 3.0.4 | 2026-12-16 | 2027-01-14 | |
| 3.0.3 | 2026-12-15 | 2027-01-14 | |
| 3.0.2 | 2026-12-15 | 2027-01-14 | |
| 3.0.1 | 2026-12-15 | 2027-01-14 | |
| 3.0.0 | 2026-12-15 | 2027-01-14 | |
| 2.7.19 | 2026-12-13 | 2027-01-12 | |
| 2.7.18 | 2026-12-12 | 2027-01-11 | |
| 2.7.17 | 2026-12-12 | 2027-01-11 | |
| 2.7.16 | 2026-12-11 | 2027-01-11 | |
| 2.7.15 | 2026-12-11 | 2027-01-10 | |
| 2.7.14 | 2026-12-11 | 2027-01-10 | |
| 2.7.13 | 2026-12-11 | 2027-01-10 | |
| 2.7.12 | 2026-12-10 | 2027-01-09 | |
| 2.7.11 | 2026-12-10 | 2027-01-09 | |
| 2.7.10 | 2026-12-09 | 2027-01-08 | |
| 2.7.9 | 2026-12-08 | 2027-01-07 | |
| 2.7.8 | 2026-12-07 | 2027-01-06 | |
| 2.7.7 | 2026-12-07 | 2027-01-06 | |
| 2.7.6 | 2026-12-06 | 2027-01-05 | |
| 2.7.5 | 2026-12-06 | 2027-01-05 | |
| 2.7.1 | 2026-12-06 | 2027-01-05 | |
| 2.7.0 | 2026-12-06 | 2027-01-05 | |
| 2.6.9 | 2026-12-06 | 2027-01-05 | |
| 2.6.8 | 2026-12-06 | 2027-01-05 | |
| 2.6.7 | 2026-12-04 | 2027-01-03 | |
| 2.6.6 | 2026-12-04 | 2027-01-03 | |
| 2.6.5 | 2026-12-03 | 2027-01-02 | |
| 2.6.4 | 2026-12-03 | 2027-01-02 | |
| 2.1.22, 2.1.23, and 2.1.24 | | | Docker and GHCR only. Never published to npm. |

## Where the version is shown

- **About** is in the top-right header. Its tooltip is the version with its code name, written `v2.7.13 Chronometer`. The sidebar does not have an About row. On a narrow dashboard, About stays in a bar above the sidebar.
- **About NerdGram1337** in the command palette opens the same panel: that same version line, **latest** or **upgrade available** when a check confirms it, the Mermaid engine version when the build recorded one, commit when there is one, and the install kind (git clone, Docker, ZIP, or unknown). Engine reads **Mermaid** and that version, and links to the matching mermaid-js release. The row is left out when the build did not record a version. It also links to the author, the issues page, this README, and the license.
- `GET /api/version` returns `name`, `version`, `codename`, `commit`, `installKind`, `isLocalPeer`, and `isSyncLocal`. `isLocalPeer` is true when the TCP connection is from the machine that runs NerdGram. A Host header or a forwarding header does not change it. `isSyncLocal` is the same answer for the Git sync sign-in steps, which a [container published on `127.0.0.1`](security.md#security-model) can also allow.
- `GET /api/health` returns those fields plus `"ok": true` and `dataDir`.
- When a newer release is available, the update banner and the release dialog show that release's code name, from the milestone key for that tag. The update check still parses the tag for the version. It does not parse the release title as the version.

`commit` is a SHA baked in with `NERDGRAM_COMMIT`, or the git `HEAD` of a git install. Docker does not run git to find one. A Compose build that omits `NERDGRAM_COMMIT` reports `commit` as null.

## Pin a version or move to another

Install examples and `compose.yaml` use `:latest`. GHCR also keeps the tag for this tree, `v3.5.9`, and still has the tags of earlier releases. How long an older tag is kept is in [Supported versions](#supported-versions).

Git and ZIP examples in this section still write the tag as `vX.Y.Z`. Those Git tags stay. Substitute the release you want for a git or ZIP checkout. `:latest` is not a version. It is the newest full release the image workflow has pushed. A cached `:latest` moves only after a pull.

**Docker, stay on one release.** Pin `:vX.Y.Z` instead of `:latest`. [Pin a version](upgrading.md#pin-a-version) has the example and the two cases: a shared folder where every instance should run the same version, and choosing when an upgrade happens. Recreate the container on the same `nerdgram-data` volume when you change tags. The steps are [Update a Docker install](upgrading.md#update-a-docker-install). The workflow also pushes `sha-<commit>` for that build. GHCR has `v3.5.9`, `:latest`, and the tags of earlier releases, including older `sha-` tags. Only the previous release's tag is kept on purpose, through its 30-day grace. An older tag can be removed after that, so do not pin one.

**Docker, take each full release.** `compose.yaml` as shipped uses `ghcr.io/networknerd1337/nerdgram1337:latest`. When a new full release is published, `docker compose pull` moves that tag, and you recreate the container on the same volume. `:latest` follows full releases. It is not a prerelease. Do not pin an image tag older than the previous release. Only that release's tag is kept on purpose, for 30 days.

**Git, track `main`.** Check out `main` and pull. You get the commits on `main`. That history can contain commits the latest release tag does not. The update check's **ahead** state compares the `version` in this tree's `package.json` with the latest stable release tag. It is not a count of extra commits. **Update now** runs only when this is a clean checkout of the official origin, on `main` or a detached release tag, and the release tag is a fast-forward. On `main` it merges that tag with `--ff-only`, then runs `npm ci` and `npm run build`. You are still on `main` afterwards. If the tag is not a fast-forward from this checkout, **Update now** refuses it as not a fast-forward and does not reset you back to the tag.

**Git, stay on a release tag.** Fetch the tag and check it out. Git detaches `HEAD`. There is no branch to move.

```bash
git fetch origin tag vX.Y.Z
git checkout vX.Y.Z
npm ci --prefix server
npm ci --prefix client
npm run build
npm start
```

**Update now** on that detached checkout checks out the newer stable tag, still detached, and only when the new tag is a fast-forward from the commit you have. It does not create a branch and it does not merge into `main`. Leave **Update now** alone when you want to remain on the tag you checked out. To move on purpose, fetch and `git checkout` the other tag, then install and build again. To go back to development, `git checkout main`.

**Update now** does not run on any other branch. The message tells you to check out `main`. It also does not run when the tree is dirty, when `origin` is not this repository, or when the release is not a fast-forward. The recovery if `npm ci` dies in the middle is in [In-app updates](upgrading.md#in-app-updates).

**ZIP.** Download the archive for a published tag:

`https://github.com/NetworkNerd1337/NerdGram1337/archive/refs/tags/vX.Y.Z.zip`

There is no **Update now**. Extract it, run `npm ci --prefix server`, `npm ci --prefix client`, and `npm run build`, and keep your `diagrams/` folder or the same `NERDGRAM_DATA_DIR`, as in [Update a ZIP copy](upgrading.md#update-a-zip-copy). An archive of `main` is not a release.

## What the update check offers

With the default settings the check asks GitHub for the latest full release and ignores prereleases. **Update now** and **Show upgrade steps** accept only a stable `vX.Y.Z` tag. A tag with a prerelease suffix is not applied. About has an **Include prereleases** checkbox, and `NERDGRAM_UPDATE_INCLUDE_PRERELEASE=true` (also `1`, `yes`, or `on`) includes prereleases in the lookup. Leave both off. They do not make **Update now** install a prerelease.

## Release policy

Changes merge to `main` through issues and pull requests. A pull request does not bump the version or set a code name. It adds a note under `## Unreleased` in `CHANGELOG.md`.

Those notes are on `main` as soon as the pull request merges. Anyone who runs NerdGram from a cloned repository on `main` gets them. They are not in the npm package or the GHCR images until the next milestone release.

The version bump, the code name, the git tag, the npm publish, and the GHCR image happen only at a milestone release. That path is [Cutting a release](#cutting-a-release). The repository variable `NPM_PUBLISH_ENABLED` gates the npm job. It is set to `true`. Unset it to skip npm. The tag still creates the GitHub Release and the GHCR image.

When that milestone is published, the previous release is deprecated immediately and loses support that same day. Dates and the 30-day grace are in the [grace-period table](#grace-period). `npm deprecate` marks that npm release with an "upgrade to latest" message. 2.1.22, 2.1.23, and 2.1.24 were Docker and GHCR only and were never published to npm. 2.1.25, 2.1.26, 2.1.27, 2.1.28, 2.5.0, 2.5.1, 2.5.5, 2.5.6, 2.5.7, 2.6.0, 2.6.1, 2.6.2, 2.6.3, 2.6.4, 2.6.5, 2.6.6, 2.6.7, 2.6.8, 2.6.9, 2.7.0, 2.7.1, 2.7.5, 2.7.6, 2.7.7, 2.7.8, 2.7.9, 2.7.10, 2.7.11, 2.7.12, 2.7.13, 2.7.14, 2.7.15, 2.7.16, 2.7.17, 2.7.18, 2.7.19, 3.0.0, 3.0.1, 3.0.2, 3.0.3, 3.0.4, 3.0.5, 3.2.5, 3.2.10, 3.5.0, 3.5.1, 3.5.2, 3.5.3, 3.5.4, 3.5.5, 3.5.6, 3.5.7, and 3.5.8 publish to npm. 3.1.0, 3.1.5, and 3.2.0 were not published on their own. 3.5.8 is the previous release.

Install or upgrade to the latest release. Git tags stay, so a checkout of an old tag still works.

Support lasts for one major.minor line. Every 3.5.x release is supported until the next minor or major release, for example 3.6.0 or 4.0.0. From then on, 3.5.x gets no support and no fixes. Inside the line, only the newest release is published. The details are under [Supported versions](#supported-versions).

## Cutting a release

This is the maintainer path for a milestone release. A normal pull request does not do these steps. It is not part of installing the app. v1.0.5, code name Atlas, was the first release and is already tagged. A later release keeps the code name of its minor when that minor is already named, and moves `Y` or `Z`. A minor with its own map entry takes that name. Do not invent a second numbering scheme for the image. Do not mark the GitHub Release as a prerelease. The update check offers full releases and reads the version from the tag.

1. Set the root `package.json` `version` to `X.Y.Z`.

   The current minor has to have an entry in `codenames`, or be covered by an earlier key in that major until the next one. Names are in the [code-name table](#version-numbers-and-code-names). A minor with no code name fails the check when it is the version you are cutting. 1.9 and 2.0 are not named.

2. Run `npm run version:sync`.

   That copies the version into `client/package.json`, `server/package.json`, `cli/package.json`, the root version fields of the three lockfiles, and the `ARG NERDGRAM_VERSION` lines in the Dockerfile. It also cuts `CHANGELOG.md` as described in step 4. The local build args live in `compose.build.yaml`, tagged `nerdgram1337:local`. It also writes `ARG NERDGRAM_CODENAME` and the `NERDGRAM_CODENAME` build arg from the map. It does not rewrite the README, the docs, or the `:latest` image line in `compose.yaml`. Copy-and-paste Docker examples stay on `:latest`. Do not bump those image tags for a release. On the roadmap, a maintenance release updates the current-release lines only. It does not add a section or a table row. Patch notes stay in the changelog. Supported versions, deprecation dates, and code names stay in this file. `npm run version:check` keeps the package versions, the Dockerfile build args, `compose.build.yaml`, and the changelog section in sync. It requires `compose.yaml` to use `:latest`. It does not require a doc image pin to match `package.json`.

3. Run `npm run version:check`.

   It fails when those files disagree, when the current minor has no code name, when `CHANGELOG.md` has no section for this version, when `## Unreleased` is missing or blank, and when a link in the README or the docs does not resolve. It also fails when `cli/package.json` drifts from the root version, when that package is not the public package `nerdgram1337` with the `nerdgram` command, or when `cli/LICENSE` does not match [`LICENSE`](../LICENSE).

4. Cut the changelog section.

   Keep pending notes under `## Unreleased`, above the numbered releases. When nothing is pending, that section is the line `_No unreleased items._`. A blank Unreleased heading is not allowed: it looks like the heading for the release below it, and `npm run version:check` fails. `npm run version:sync` is what cuts the release notes. If this version does not have a section yet and Unreleased has real notes, it moves those notes under `## X.Y.Z "Code name" - YYYY-MM-DD` (the date is the UTC day the command runs) and sets Unreleased back to `_No unreleased items._`. If the version section is already there, it does not copy the notes a second time. Notes that are still only under Unreleased stay there for the next release. You can edit the new section after that. The quoted code name has to match the map. The section body is the GitHub Release notes. `_No unreleased items._` is not part of that body. The notes script also accepts `## X.Y.Z` and `## [X.Y.Z]`, with an optional code name and date, but `version:check` requires the code name on the heading. The release title is not taken from the heading. It is `vX.Y.Z "Code name"` from the tag and the map.

   In that same pull request, name the new release as current in this file, in `SECURITY.md`, and in the README. List the previous release as deprecated on the release day, with grace through that day plus 29 days, and update the supported-versions text and the [grace-period table](#grace-period). Update-check fixtures and their tests treat the new version as installed and the next patch as the one offered next.

   Before you open the pull request, run `npm run version:check`, `npm run lint`, `npm run build`, `npm test`, and `node scripts/check-supply-chain.mjs`.

5. Open the pull request from the latest `main`. Wait until every CI check is green on that head, and confirm the branch is not behind `main`. Squash-merge. The tag goes on the squash commit on `main`, not on the pull request head.

   Create an annotated tag on that commit and push only that tag. The tag name is `vX.Y.Z`. The message is `vX.Y.Z Code name`. The tagger is the maintainer's name and email. The maintainer supplies that identity for the release. Do not write a personal email into the repository. Do not move or delete an existing tag.

```bash
git checkout main
git pull
git -c user.name="<maintainer name>" -c user.email="<maintainer email>" tag -a vX.Y.Z -m "vX.Y.Z Code name"
git push origin vX.Y.Z
```

   When `git push` is not available, create the same annotated tag with the GitHub API. Create the tag object first. `object` is the merge commit. The response `sha` is the tag object, not the commit.

```http
POST /repos/NetworkNerd1337/NerdGram1337/git/tags
```

```json
{
  "tag": "vX.Y.Z",
  "message": "vX.Y.Z Code name",
  "object": "<merge-commit-sha>",
  "type": "commit",
  "tagger": {
    "name": "<maintainer name>",
    "email": "<maintainer email>",
    "date": "<ISO-8601>"
  }
}
```

   Then create the ref. Its `sha` is the tag object's `sha` from the response above. A ref that points at the commit is a lightweight tag. This release uses an annotated tag. Push only `vX.Y.Z`.

```http
POST /repos/NetworkNerd1337/NerdGram1337/git/refs
```

```json
{
  "ref": "refs/tags/vX.Y.Z",
  "sha": "<tag-object-sha>"
}
```

6. Let the release workflow publish the GitHub Release.

   [`.github/workflows/release.yml`](../.github/workflows/release.yml) publishes the GitHub Release when that tag is pushed. The title is `vX.Y.Z Code name`. The body is the changelog section. `node scripts/changelog-notes.mjs --title vX.Y.Z` prints the title. `node scripts/changelog-notes.mjs vX.Y.Z` prints the changelog body.

7. Let the image workflow push GHCR.

   [`.github/workflows/docker-publish.yml`](../.github/workflows/docker-publish.yml) pushes `ghcr.io/networknerd1337/nerdgram1337:vX.Y.Z`, `:latest`, and a `sha-<commit>` tag for `linux/amd64` and `linux/arm64`. It runs only for that tag. Pull requests do not push. The image is labeled with `org.opencontainers.image.version` and `org.opencontainers.image.codename`. The workflow then tries to mark the GHCR package public. If that call fails, the job warns and stays green. Set **Public** once in the [package settings](https://github.com/users/NetworkNerd1337/packages/container/nerdgram1337/settings) if the package is still private. Anonymous pulls already work once it is public.

8. Publish the npm package when that job is enabled.

   [`.github/workflows/release.yml`](../.github/workflows/release.yml) publishes the npm package `nerdgram1337` from `cli/`. The repository variable `NPM_PUBLISH_ENABLED` is set to `true`, so the npm job runs. Unset it to skip npm. The GitHub Release and the GHCR image still go out. The tag has to match `cli/package.json`. The job refuses to publish when it does not. It tries trusted publishing first, then the `NPM_TOKEN` repository secret, and both paths use `npm publish --provenance`. Provenance needs the workflow's `id-token: write` permission, which that job sets. If trusted publishing fails and `NPM_TOKEN` is not set, the npm job fails. The GitHub Release is a separate job and still goes out. Keep `NPM_TOKEN` until a trusted publish succeeds. Create it from an npm token that can publish `nerdgram1337` for the npm user `networknerd1337`. The package is public (`publishConfig.access` is `public`). Pull requests do not publish.

After the tag is pushed, check the release and the image:

- `release.yml` and `docker-publish.yml` both succeeded for that tag.
- The GitHub Release title is `vX.Y.Z Code name`, and the body is that version's section of `CHANGELOG.md`, with no extra "What's Changed" list appended.
- `GET /api/version` on a build of that tag returns the same `version` and `codename`.
- `docker pull ghcr.io/networknerd1337/nerdgram1337:vX.Y.Z` succeeds. If the package is private, set it to **Public** once and pull again.
- The GHCR digest for `:vX.Y.Z` matches `:latest`. `docker buildx imagetools inspect ghcr.io/networknerd1337/nerdgram1337:vX.Y.Z` and the same command for `:latest` show one manifest-list digest.
- Without a local Docker daemon, compare `docker-content-digest` from two anonymous `HEAD` requests. The token is a short-lived public pull token. Do not print it.

```bash
accept='application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json'
token=$(curl -fsS "https://ghcr.io/token?service=ghcr.io&scope=repository:networknerd1337/nerdgram1337:pull" | node -e "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>process.stdout.write(JSON.parse(s).token))")
for tag in vX.Y.Z latest; do
  curl -fsSI -H "Authorization: Bearer $token" -H "Accept: $accept" \
    "https://ghcr.io/v2/networknerd1337/nerdgram1337/manifests/$tag" \
    | awk 'tolower($1)=="docker-content-digest:" { print }'
done
```

- `docker image inspect ghcr.io/networknerd1337/nerdgram1337:vX.Y.Z` shows `org.opencontainers.image.version` and `org.opencontainers.image.codename` for that release. A new container's `/api/health` returns the same version and code name, and an empty volume has `/data/Welcome.mmd`.
- `npm view nerdgram1337 dist-tags.latest` prints that release. `npx nerdgram1337 --help` then prints the command list.

### Deprecate the previous release

Deprecate the previous npm version once `dist-tags.latest` is the new release. Read the wording already on an older version with `npm view nerdgram1337@<older> deprecated`, and keep that sentence shape. The recent shape is `<prev> is deprecated. Upgrade to X.Y.Z Code name or later. Supported until YYYY-MM-DD.` The date is the grace-through day, the release day plus 29 days.

Authenticate with `NPM_TOKEN` from the environment. Write it into a temporary npm userconfig, mode 600, pass that file with `--userconfig`, and delete the file as soon as the command finishes, including when it fails. Do not print the file, the environment, or the token, and do not enable shell tracing around this command. Do not commit the file.

```bash
tmp=$(mktemp)
chmod 600 "$tmp"
printf '%s\n' "//registry.npmjs.org/:_authToken=${NPM_TOKEN}" > "$tmp"
npm deprecate "nerdgram1337@<prev>" "<message>" --userconfig "$tmp"
status=$?
rm -f "$tmp"
test "$status" -eq 0
```

Confirm with `npm view nerdgram1337@<prev> deprecated --prefer-online`. The registry can take about a minute to show the new message. If npm asks for a passkey or any other interactive login, stop. The maintainer finishes that step.

The deprecated version and its GHCR tag stay published through the grace period. After those 30 days, unpublishing that npm version and removing its GHCR tag happen only when the maintainer explicitly asks. Do not do either on your own.

## See also

- [Upgrading](upgrading.md)
- [Developing](developing.md)
- [Roadmap](roadmap.md)
