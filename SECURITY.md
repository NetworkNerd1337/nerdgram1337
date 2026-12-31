# Security policy

NerdGram handles API tokens, Git sync credentials, and network inventory on your machine. Report a vulnerability in private. Do not open a public issue, and do not send real credentials.

## Supported versions

Support covers the life of a major.minor line. The supported line is 3.5. Every 3.5.x patch is supported until the next minor or major release, for example 3.6.0 or 4.0.0. After that release, 3.5.x gets no support and no fixes. 3.5.0 ended support for the 3.2 line. There were no 3.1, 3.3, or 3.4 releases.

Within the line, only the newest release is published. That release is 3.5.9. Security fixes land there. 3.5.9 is published to npm, Docker and GHCR, and the GitHub Release. 3.5.8 is the previous release. Pull `ghcr.io/networknerd1337/nerdgram1337:latest` for this release.

When a milestone release is published, the previous release is deprecated immediately and loses support that same day. `npm deprecate` marks it with an "upgrade to latest" message. Its npm version and GHCR version tag stay published for 30 days, so pinned installs and lockfiles keep working while people upgrade. After 30 days, that version can be unpublished from npm where npm allows it, and its GHCR version tag can be removed. The maintainer decides when, and nothing is removed automatically. Only the previous release gets that grace period.

npm versions older than 2.1.21 are deprecated and are not supported. No GHCR release tag has been removed so far, so older image tags can still be pulled, but they are not supported and can be removed at any time. Pinning an older version is not supported long term. Git tags stay for history. The full versioning story is [Versioning and releases](docs/releases.md). How Actions and npm publishing are pinned is in [Repository supply chain](docs/security.md#repository-supply-chain).

| Version | Deprecated on | Grace through | Notes |
| --- | --- | --- | --- |
| 3.5.9 | | | Current release. Lodestar. |
| 3.5.8 | 2026-12-31 | 2027-01-29 | Previous release. Lodestar. |
| 3.5.7 | 2026-12-30 | 2027-01-28 | Lodestar. |
| 3.5.6 | 2026-12-29 | 2027-01-27 | Lodestar. |
| 3.5.5 | 2026-12-28 | 2027-01-26 | Lodestar. |
| 3.5.4 | 2026-12-27 | 2027-01-25 | Lodestar. |
| 3.5.3 | 2026-12-27 | 2027-01-25 | Lodestar. |
| 3.5.2 | 2026-12-24 | 2027-01-22 | Lodestar. |
| 3.5.1 | 2026-12-23 | 2027-01-21 | Lodestar. |
| 3.5.0 | 2026-12-22 | 2027-01-20 | Lodestar. |
| 3.2.10 | 2026-12-21 | 2027-01-19 | Sextant. |
| 3.2.5 | 2026-12-19 | 2027-01-17 | Sextant. |
| 3.0.5 | 2026-12-17 | 2027-01-15 | Horizon. |
| 3.0.4 | 2026-12-16 | 2027-01-14 | Horizon. |
| 3.0.3 | 2026-12-15 | 2027-01-14 | Horizon. |
| 3.0.2 | 2026-12-15 | 2027-01-14 | Horizon. |
| 3.0.1 | 2026-12-15 | 2027-01-14 | Horizon. |
| 3.0.0 | 2026-12-15 | 2027-01-14 | Horizon. |
| 2.7.19 | 2026-12-13 | 2027-01-12 | Chronometer. |
| 2.7.18 | 2026-12-12 | 2027-01-11 | Chronometer. |
| 2.7.17 | 2026-12-12 | 2027-01-11 | Chronometer. |
| 2.7.16 | 2026-12-11 | 2027-01-11 | Chronometer. |
| 2.7.15 | 2026-12-11 | 2027-01-10 | Chronometer. |
| 2.7.14 | 2026-12-11 | 2027-01-10 | Chronometer. |
| 2.7.13 | 2026-12-11 | 2027-01-10 | Chronometer. |
| 2.7.12 | 2026-12-10 | 2027-01-09 | Chronometer. |
| 2.7.11 | 2026-12-10 | 2027-01-09 | Chronometer. |
| 2.7.10 | 2026-12-09 | 2027-01-08 | Chronometer. |
| 2.7.9 | 2026-12-08 | 2027-01-07 | Chronometer. |
| 2.7.8 | 2026-12-07 | 2027-01-06 | Chronometer. |
| 2.7.7 | 2026-12-07 | 2027-01-06 | Chronometer. |
| 2.7.6 | 2026-12-06 | 2027-01-05 | Chronometer. |
| 2.7.5 | 2026-12-06 | 2027-01-05 | Chronometer. |
| 2.7.1 | 2026-12-06 | 2027-01-05 | Octant. |
| 2.7.0 | 2026-12-06 | 2027-01-05 | Octant. |
| 2.6.9 | 2026-12-06 | 2027-01-05 | Quadrant. |
| 2.6.8 | 2026-12-06 | 2027-01-05 | Quadrant. |
| 2.6.7 | 2026-12-04 | 2027-01-03 | Quadrant. |
| 2.6.6 | 2026-12-04 | 2027-01-03 | Quadrant. |
| 2.6.5 | 2026-12-03 | 2027-01-02 | Quadrant. |
| 2.6.4 | 2026-12-03 | 2027-01-02 | Astrolabe. |
| 2.1.22, 2.1.23, and 2.1.24 | | | Docker and GHCR only. Never published to npm. Azimuth. |

2.1.0 through 2.1.4 are Zenith. 2.1.5 and later 2.1 patches are Azimuth. 2.5.0 through 2.5.4 are Crossstaff. 2.5.5 and later 2.5 patches are Theodolite. 2.6.0 through 2.6.4 are Astrolabe. 2.6.5 through 2.6.9 are Quadrant. 2.7.0 and 2.7.1 are Octant. 2.7.5, 2.7.6, 2.7.7, 2.7.8, 2.7.9, 2.7.10, 2.7.11, 2.7.12, and 2.7.13, 2.7.14, 2.7.15, 2.7.16, 2.7.17, 2.7.18, and 2.7.19 are Chronometer. 3.0.0, 3.0.1, 3.0.2, 3.0.3, 3.0.4, and 3.0.5 are Horizon. 3.1.0 through 3.1.4 are Latitude. 3.1.5 and later 3.1 patches are Longitude. 3.2.0 through 3.2.4 are Equator. 3.2.5 and later 3.2 patches are Sextant. 3.5.0 and later 3.5 patches are Lodestar.

| Version | Supported |
| --- | --- |
| 3.5.x | Yes |
| Everything below 3.5 | No |

## How to report

Use GitHub private vulnerability reporting. Open the Security tab of this repository, then choose **Report a vulnerability**. Do not open a public issue for a security report.

The maintainer turns private vulnerability reporting on in the repository settings. This file is the policy those reports follow.

## What to include

- The version, from the About screen, and whether you installed with Docker, npm, or from source.
- What you expected, what happened, and the steps that show it.
- The smallest diagram or request that demonstrates it. Remove tokens, passwords, and private addresses you do not want the maintainer to see.

Never send a real API token, a GitHub token, or a client secret. A redacted excerpt is enough.

## Response

This is a single-maintainer project. A report is read and answered on a best-effort basis. There is no promised response time.

## Security model

How the app binds to `127.0.0.1`, how the Host check works, and how tokens are stored is in [Security model](docs/security.md).
