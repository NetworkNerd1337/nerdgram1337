# Developing

The project folders, the npm scripts, and what CI runs.

[Back to the documentation index](README.md)

```
NerdGram1337/                  (or NerdGram1337-main/ from the ZIP)
├── package.json               install:all, dev, build, start, lint, test, version:check, version:sync
├── compose.yaml               published image, loopback publish, read-only root, nerdgram-data
├── compose.build.yaml         local build, tagged nerdgram1337:local
├── Dockerfile                 Node 24 bookworm-slim image, uid 1001, HOST=0.0.0.0 inside
├── client/                    React + Vite UI
├── server/                    Express API
├── cli/                       npm package nerdgram1337, command name nerdgram
├── e2e/                       browser tests, one for each row of docs/acceptance.md
├── diagrams/                  samples, including WAN and Sites/Atlanta
├── templates/                 six bundled starters
├── reference/                 offline Mermaid syntax pages
├── scripts/                   version check, version sync, changelog notes, docker smoke, CLI pack smoke
│   └── doc-images/            SVG sources for guide pictures that ship as PNG
├── docs/demo.gif              animated README demo
├── docs/images/               README screenshots
├── docs/README.md             documentation index
├── docs/faq.md                short answers that link to the longer pages
├── SECURITY.md                private vulnerability reports
├── screenshots/               earlier captures and the full-quality recording
├── .github/ISSUE_TEMPLATE/    bug and feature forms, blank issues off
├── .github/DISCUSSION_TEMPLATE/ optional Q&A form for Discussions
├── .github/pull_request_template.md
└── .github/workflows/         ci.yml, browser-tests.yml, release.yml, docker-publish.yml
```

`npm install` adds `node_modules/` at the root, in `client/`, and in `server/`. Leave those folders in place.

Bug reports and feature requests use the forms in `.github/ISSUE_TEMPLATE/`. Blank issues are off. Pull requests start from `.github/pull_request_template.md`. Questions and ideas go to [Discussions](https://github.com/NetworkNerd1337/NerdGram1337/discussions). A vulnerability is reported as [SECURITY.md](../SECURITY.md) describes, not as a public issue.

| Command | What it does |
| --- | --- |
| `npm run install:all` | Install root, client, and server dependencies. |
| `npm run dev` | API on 127.0.0.1:8787 and Vite on localhost:5173. |
| `npm run build` | Client `dist/` and server `dist/`. |
| `npm start` | Production server. |
| `npm stop` | Stop the production server that was started from this folder. `server/src/stopChannel.ts` opens a socket file, or a named pipe on Windows, beside the instance file. No port and no API route. |
| `npm restart` | `npm stop`, then `npm start`. npm does this itself. |
| `npm test` | Server Vitest, then client Vitest. |
| `npm run lint` | Oxlint in `client/`. |
| `npm test --prefix e2e` | Browser tests in Chromium. See [Run the tests](acceptance.md#run-the-tests). |
| `npm run version:check` | Versions, the `nerdgram1337` package name, Dockerfile, and compose.build.yaml. `compose.yaml` must use `:latest`. Doc image tags are not checked. |
| `npm run version:sync` | Copy the root version into the client, server, cli, Dockerfile, and compose.build.yaml. It leaves the `:latest` image line in `compose.yaml` alone. When Unreleased has notes and this version has no changelog section yet, move those notes into the new section and set Unreleased to `_No unreleased items._`. |
| `npm run sync:reference` | Refresh the offline syntax mirror. |

Server tests set `fileParallelism: false` in `server/vitest.config.ts` because they share `NERDGRAM_DATA_DIR`. `server/test/fixtures/data-v2.1` is a previous-minor data folder. The migration test copies it and checks that `schemaVersion` is added only after a backup. The Docker job runs `scripts/docker-data-health.sh`, including a newer `schemaVersion`, two containers on one volume, and `nerdgram doctor --repair` then `--restore`. Client tests set the same flag in `client/vite.config.ts`. Client lint is oxlint. `react/rules-of-hooks` is an error.

The current tree also reports known warnings: `react(set-state-in-effect)` in the workspace, editor, settings, and reference pages, and `eslint(no-useless-escape)` in the Mermaid completion pattern. `react/only-export-components` is set to warn in `client/.oxlintrc.json`.

CI (`.github/workflows/ci.yml`) has three parts.

**verify** checks out the repo without keeping git credentials and uses Node 22 and Node 24. It runs:

- `node scripts/check-version.mjs`, which checks versions and Markdown links
- `node scripts/check-supply-chain.mjs`, which requires every Action to be pinned to a 40-character SHA, rejects a `preinstall`, `install`, or `postinstall` script, and requires every direct dependency to be on `scripts/allowed-dependencies.json`
- `node scripts/check-acceptance.mjs`, which requires a browser test for every row of the [acceptance checklist](acceptance.md)
- that supply-chain check again after `npm ci`, so an installed package with a disallowed license fails
- `npm ci` for the root, client, and server, then fails if `git status --porcelain` is not empty, so a lockfile cannot drift from its `package.json`
- lint, build, and test
- `bash scripts/pack-cli-smoke.sh`, which dry-runs `npm pack` in `cli/` to validate the file list, then packs for real, installs that tarball in a clean directory, and runs `nerdgram --help`, a local `lint`, and `npx` from the tarball

**browser acceptance** opens the built app in Chromium and runs the browser tests. The files a pull request changes decide whether it runs none, the quick set, or the full set. See [Which tests run](acceptance.md#which-tests-run). **verify** passes only when the set that was needed passed.

**docker** uses Node 24, runs the version check, builds the image with `push` left false, and runs `bash scripts/docker-smoke.sh`.

That script starts the image on `127.0.0.1:8787` with a read-only root and `tmpfs` on `/tmp`. It checks:

- health, templates, the syntax reference, and a JSON write
- uid 1001, mode `0600` on a token file, and the absence of a git binary
- that a diagram is still there after `docker stop` and `docker start`
- that a root-owned bind mount stays up, reports a degraded data folder, and refuses a save, and `nerdgram doctor` exits 2
- that a bind mount owned by `1001:1001` accepts a write

The script removes only the containers, volume, and temp directories it created.

Workflow permissions, Dependabot, and the npm trusted publisher are in [Repository supply chain](security.md#repository-supply-chain).

## Technology stack

NerdGram stays on the stack it already uses. Adding a language, a runtime, a framework, or a package needs the maintainer's written OK in the issue before the pull request is opened. A new dev-only tool needs the same, unless it replaces a listed tool in the same role. Version updates of a listed package through Dependabot follow the normal pull request flow.

Prefer a Node built-in, a browser API, or a small function of our own. A new package has to be maintained, have no install script, and need no native build.

**Languages.** TypeScript for the server, the client, and the tests. JavaScript modules (`.mjs`) for the CLI build and the repo scripts. HTML and plain CSS in the client, with no CSS framework. Bash for the smoke scripts. Python only in `scripts/make-social-preview.py`, which is maintainer tooling and is not shipped. Mermaid is the diagram language. JSON, YAML, and Markdown are for data, front matter, and docs.

**Runtime and packaging.** Node.js 22 or later and npm 10 or later, the same range as the CLI `engines` field. CI tests Node 22 and Node 24. The root, client, server, and `e2e/` each keep a `package-lock.json`. The Docker image is built on the pinned `node:24-bookworm-slim` digest and published to GHCR. The npm package `nerdgram1337` is published from CI with OIDC trusted publishing. GitHub Actions run CI and release, and every Action is pinned to a commit SHA.

**Server.**

- **HTTP:** `express`, `cors`, and `express-rate-limit`. `express-rate-limit` is declared directly because the page fallback imports it; it was already installed through the MCP SDK.
- **Diagrams:** `mermaid` 13 for parsing and rendering in Node, with `@mermaid-js/layout-elk` for the ELK layouts, `@mermaid-js/layout-grid` and `@mermaid-js/layout-tidy-tree` for the grid and tidy-tree layouts, `@mermaid-js/plugin-hand-drawn` for the hand-drawn look, and `@mermaid-js/plugin-math` for `$$…$$` math. `puppeteer` for PNG and lens renders.
- **Git sync:** `isomorphic-git`, with no git binary.
- **MCP server:** `@modelcontextprotocol/sdk`.
- **Validation and front matter:** `zod` and `yaml`.
- **SVG and HTML:** `htmlparser2` and `dom-serializer` to read and write SVG when it is cleaned, and pages in the syntax reference sync. `css-select` and `turndown` for that sync only.

The CLI does not depend on the SVG packages: `scripts/build-cli-package.mjs` bundles them. The packages it may bundle are listed in `BUNDLED_PACKAGES`.

**Client.**

- **UI:** `react`, `react-dom`, `react-router-dom`, and `react-markdown`.
- **Code pane:** CodeMirror 6 (`@codemirror/*`, `@uiw/react-codemirror`, `codemirror-lang-mermaid`).
- **Diagrams:** `mermaid` 13 with the same five plugins: `@mermaid-js/layout-elk`, `@mermaid-js/layout-grid`, `@mermaid-js/layout-tidy-tree`, `@mermaid-js/plugin-hand-drawn`, and `@mermaid-js/plugin-math`. The math chunk loads only when a diagram has math.
- **Maps:** `@markmap/core`, `@markmap/render`, and `@markmap/view` 1.x for the Config explorer and the cable map Hierarchy view, bundled locally, pinned to one exact version, and loaded only where a map is shown. The app builds each map's tree itself, so no Markdown parser is bundled for them.
- **PDF export:** `jspdf` and `svg2pdf.js`.
- **Topology view:** `three`, for CDP and LLDP diagrams, loaded only on that route.
- **Fonts:** Fraunces, IBM Plex Sans, and IBM Plex Mono are files under `client/public/fonts`. The page does not request Google Fonts.

**CLI.** A subset of the server packages: `@mermaid-js/layout-elk`, `@mermaid-js/layout-grid`, `@mermaid-js/layout-tidy-tree`, `@mermaid-js/plugin-hand-drawn`, `@mermaid-js/plugin-math`, `@modelcontextprotocol/sdk`, `mermaid`, `puppeteer`, `yaml`, and `zod`.

**Build, lint, and test.** `typescript`, `tsx`, `esbuild`, `vite`, `@vitejs/plugin-react`, and `concurrently`. `vitest`, `supertest`, and `happy-dom`. `oxlint`. `@playwright/test` for the browser tests, in `e2e/` only. `@redocly/cli`, `ajv`, and `openapi-schema-validator` for the OpenAPI checks. `@types/*` for the libraries above.

**Licenses.** NerdGram1337 itself is under the [GNU Affero General Public License v3.0](../LICENSE). These rules are for its dependencies. MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, or a similarly permissive license. No GPL, AGPL, LGPL, SSPL, or source-available license in a shipped dependency.

**Not without approval.** A database, including SQLite. Another server language or runtime, including Python, Go, Rust, Java, Deno, and Bun. A different UI framework or a CSS framework. A native add-on that needs a compiler. A cloud SDK or telemetry. Anything that calls home.

`scripts/allowed-dependencies.json` lists the direct `dependencies` and `devDependencies` of the root, client, server, CLI, and `e2e/` packages. `node scripts/check-supply-chain.mjs` fails when a direct dependency is not on that list. After `npm ci`, the same check fails when an installed direct dependency's license is not on the list above. The error names the package.

## See also

- [Install](install.md)
- [Versioning and releases](releases.md)
- [Troubleshooting](troubleshooting.md)
