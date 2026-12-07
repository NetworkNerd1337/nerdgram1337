# Security policy

NerdGram handles API tokens, GitHub sync credentials, and network inventory on your machine. Report a vulnerability in private. Do not open a public issue, and do not send real credentials.

## Supported versions

Support covers the life of a major.minor line. The supported line is 2.7. Every 2.7.x patch is supported until the next minor or major release, for example 2.8.0 or 3.0.0. After that release, 2.7.x gets no support and no fixes. Within the line, only the newest release is published. That release is 2.7.8. Security fixes land there. 2.7.8 is published to npm, Docker and GHCR, and the GitHub Release. 2.7.7 is the previous release. It was deprecated on 2026-12-07, and its npm version and GHCR tag stay through 2027-01-06. 2.7.6 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.7.5 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.7.1 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.7.0 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.6.9 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.6.8 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.6.7 was deprecated on 2026-12-04, and its npm version and GHCR tag stay through 2027-01-03. 2.6.6 was deprecated on 2026-12-04, and its npm version and GHCR tag stay through 2027-01-03. 2.6.5 was deprecated on 2026-12-03, and its npm version and GHCR tag stay through 2027-01-02. 2.6.4 was deprecated on 2026-12-03, and its npm version and GHCR tag stay through 2027-01-02. 2.1.22, 2.1.23, and 2.1.24 were Docker and GHCR only and were never published to npm. Pull `ghcr.io/networknerd1337/nerdgram1337:latest` for this release. When a milestone release is published, the previous release is deprecated immediately and loses support that same day. Its npm version and GHCR version tag stay published for 30 days. After 30 days, that GHCR version tag is removed. Only the previous release gets that grace period. npm versions older than 2.1.21 are deprecated and are not supported. Their GHCR tags have been removed. Pinning an older version is not supported long term. 2.1.0 through 2.1.4 are Zenith. 2.1.5 and later 2.1 patches are Azimuth. 2.5.0 through 2.5.4 are Crossstaff. 2.5.5 and later 2.5 patches are Theodolite. 2.6.0 through 2.6.4 are Astrolabe. 2.6.5 through 2.6.9 are Quadrant. 2.7.0 and 2.7.1 are Octant. 2.7.5, 2.7.6, 2.7.7, and 2.7.8 are Chronometer. Git tags stay for history. The version list is [Versioning and releases](docs/releases.md). How Actions and npm publishing are pinned is in [Repository supply chain](docs/security.md#repository-supply-chain).

| Version | Supported |
| --- | --- |
| 2.7.x | Yes |
| Everything below 2.7 | No |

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
