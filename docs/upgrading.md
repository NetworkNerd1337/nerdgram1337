# Upgrading

Stop the app before you replace it.

[Back to the documentation index](README.md)

## Contents

- [Site packages and older releases](#site-packages-and-older-releases)
- [Actual times in runbooks and older releases](#actual-times-in-runbooks-and-older-releases)
- [Upgrading to 3.5.10 Lodestar](#upgrading-to-3510-lodestar)
- [Upgrading to 3.5.9 Lodestar](#upgrading-to-359-lodestar)
- [Upgrading to 3.5.8 Lodestar](#upgrading-to-358-lodestar)
- [Upgrading to 3.5.7 Lodestar](#upgrading-to-357-lodestar)
- [Upgrading to 3.5.6 Lodestar](#upgrading-to-356-lodestar)
- [Upgrading to 3.5.5 Lodestar](#upgrading-to-355-lodestar)
- [Upgrading to 3.5.4 Lodestar](#upgrading-to-354-lodestar)
- [Upgrading to 3.5.3 Lodestar](#upgrading-to-353-lodestar)
- [Upgrading to 3.5.2 Lodestar](#upgrading-to-352-lodestar)
- [Upgrading to 3.5.1 Lodestar](#upgrading-to-351-lodestar)
- [Upgrading to 3.5.0 Lodestar](#upgrading-to-350-lodestar)
- [Upgrade a shared data folder](#upgrade-a-shared-data-folder)
- [Upgrading to Mermaid 13](#upgrading-to-mermaid-13)
- [Upgrading to 3.2.10 Sextant](#upgrading-to-3210-sextant)
- [Upgrading to 3.2.5 Sextant](#upgrading-to-325-sextant)
- [Upgrading toward 3.0.0 Horizon](#upgrading-toward-300-horizon)
- [Upgrading to 2.1.27](#upgrading-to-2127)
- [Upgrading to 2.1.26](#upgrading-to-2126)
- [Check the data folder](#check-the-data-folder)
- [Pin a version](#pin-a-version)
- [Update a Docker install](#update-a-docker-install)
- [Update a git clone](#update-a-git-clone)
- [Update a ZIP copy](#update-a-zip-copy)
- [In-app updates](#in-app-updates)
- [Network diagrams](#network-diagrams)
- [Flowchart labels](#flowchart-labels)
- [Public schema routes](#public-schema-routes)
- [Translators](#translators)

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags. `<data>` is the data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. `<repo>` is the project folder, the git clone or the extracted ZIP.

Stop the app before you replace it. Diagrams stay where they are when you keep the same data directory or the same volume. Do not run `docker volume rm` on a volume you still want. There is no updater inside the container.

## Site packages and older releases

[Site packages](features.md#site-packages) are new in 3.5.9. Before anyone makes one, upgrade every NerdGram that shares the data folder or the Git sync repository. Releases through 3.5.8 do not know `.site.json` files:

- **Git sync.** They treat the file as diagram data. They send it even when tool documents are off, a pull replaces it with no History, and a pull that deletes it does not use Trash.
- **Shared data folder.** They do not list the file. Renaming a linked document there does not update the package, so its link shows as missing.

Nothing is migrated, and other files are not affected.

## Actual times in runbooks and older releases

From 3.5.9, change runbooks can [record a run](features.md#run-a-change): an actual start and end, and a start and finish for each step. Releases through 3.5.8 do not know these fields. When one of them saves a runbook, the actual times are removed from it. The step statuses, results, outcome, and close notes stay.

Before anyone runs a change, upgrade every NerdGram that shares the data folder or the Git sync repository. If an older one has already saved the runbook, restore the version before that from **History**.

Nothing is migrated. A runbook from an older release opens as it was, with the two new step columns hidden.

## Upgrading to 3.5.10 Lodestar

3.5.10 Lodestar shipped on 2027-01-01. It is a maintenance release on the 3.5 line, after 3.5.9. It adds the [Storage](features.md#storage) page, a saved port in [Address and port](configuration.md#address-and-port), and, in Docker, Git sync sign-in, [HTTPS](https.md#docker), and [trusted servers](https.md#trust-another-server) in the browser. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.8 or earlier, read [Upgrading to 3.5.9 Lodestar](#upgrading-to-359-lodestar) too.

- **Docker on `127.0.0.1`.** To use those three in the browser, add `NERDGRAM_LOOPBACK_PUBLISH: "1"` under `environment` in your own `compose.yaml`. Leave it out when other computers can open the port. See [Sign in with a browser in Docker](github-sync.md#sign-in-with-a-browser-in-docker).
- **Reverse proxy.** A proxy on the NerdGram machine that forwards to its network address, not to `127.0.0.1`, has to send `X-Forwarded-For`. Without it, people who come through the proxy could change HTTPS and trusted servers. See [Reverse proxies](https.md#reverse-proxies).
- **Git sync on a network.** If Git sync is on and other computers can open NerdGram, the sidebar and **Settings** now warn about it. Git sync keeps running. See [When NerdGram is open to a network](github-sync.md#when-nerdgram-is-open-to-a-network).
- **Names in Settings.** **Host** is now **Address and port**, **HTTPS** is **HTTPS for NerdGram**, and **Trusted servers** is **Servers NerdGram trusts**. Links to a card still work.
- **Export file names.** Files exported or shared from the browser keep the spaces in the document name. Before, diagram exports used underscores. Check a script that looks for the old names.
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.9 is deprecated on 2027-01-01, with grace through 2027-01-30. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.9 Lodestar

3.5.9 Lodestar shipped on 2026-12-31. It is a maintenance release on the 3.5 line, after 3.5.8. It adds [site packages](features.md#site-packages), a [Run tab](features.md#run-a-change) in change runbooks, [Find a free port](features.md#find-a-free-port) and [Find rack space](features.md#find-rack-space), and [certificate signing requests](https.md#have-an-authority-sign-one) for HTTPS. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.7 or earlier, read [Upgrading to 3.5.8 Lodestar](#upgrading-to-358-lodestar) too.

- **Upgrade together.** If you share a data folder or a Git sync repository, upgrade every NerdGram on it before anyone runs a change or makes a site package. When 3.5.8 or earlier saves a runbook, it erases the actual times that a run recorded. It also treats a site package as diagram data. See [Actual times in runbooks and older releases](#actual-times-in-runbooks-and-older-releases), [Site packages and older releases](#site-packages-and-older-releases), and [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **Git sync.** **Pull** now also sends changes that were still waiting, so the first pull after the upgrade can push work that an earlier error held back. A name that differs from the repository only in capitals takes the repository's spelling. See [Everyday use](github-sync.md#everyday-use).
- **Open file warnings are off.** They need automatic pull, and each teammate turns them on. See [Open file warnings](github-sync.md#open-file-warnings).
- **Runbook CSV.** The step table has new **Started** and **Finished** columns. Check a script that reads the columns by position.
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.8 is deprecated on 2026-12-31, with grace through 2027-01-29. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.8 Lodestar

3.5.8 Lodestar shipped on 2026-12-30. It is a maintenance release on the 3.5 line, after 3.5.7. It adds optional [automatic pull](github-sync.md#automatic-pull) for Git sync, and sync with a repository that belongs to an organization or a teammate. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.6 or earlier, read [Upgrading to 3.5.7 Lodestar](#upgrading-to-357-lodestar) too.

- **License.** From this release, NerdGram1337 is under the [MIT + No Capture License (MITNC-1.1)](https://github.com/NetworkNerd1337/NerdGram1337/blob/v3.5.8/LICENSE), a source-available license. Releases through 3.5.7 were published under MIT. It excludes some parties, so read it before you upgrade.
- **Automatic pull is off.** Turn it on in **Settings**, or with `nerdgram sync auto-pull on`. Git sync works as before until you do.
- **Commit author.** New Git sync commits on GitHub name the signed-in account and its no-reply address, also on an existing connection. Earlier commits are not changed. See [Who commits name](github-sync.md#who-commits-name).
- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.7 is deprecated on 2026-12-30, with grace through 2027-01-28. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.7 Lodestar

3.5.7 Lodestar shipped on 2026-12-29. It is a maintenance release on the 3.5 line, after 3.5.6. **About** on a ZIP copy lists every update step, and the Node.js steps are the same in every guide. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.5 or earlier, read [Upgrading to 3.5.6 Lodestar](#upgrading-to-356-lodestar) too.

- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.6 is deprecated on 2026-12-29, with grace through 2027-01-27. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.6 Lodestar

3.5.6 Lodestar shipped on 2026-12-28. It is a maintenance release on the 3.5 line, after 3.5.5. It adds `npm stop` and `npm restart` for a Node.js install, and optional [automatic renewal](https.md#automatic-renewal) for a certificate that NerdGram made. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.4 or earlier, read [Upgrading to 3.5.5 Lodestar](#upgrading-to-355-lodestar) too.

- **Stop the old one with Ctrl+C.** `npm stop` cannot reach a NerdGram from 3.5.5 or earlier. After this upgrade, `npm stop` and `npm restart` work. See [Node.js](install.md#nodejs). Docker commands are unchanged.
- **Automatic renewal is off.** Turn it on in **Settings**, **HTTPS for NerdGram**. Each browser warns once more after a renewal, and a script that trusts the old certificate file needs the new one.
- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.5 is deprecated on 2026-12-28, with grace through 2027-01-26. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.5 Lodestar

3.5.5 Lodestar shipped on 2026-12-27. It is a maintenance release on the 3.5 line, after 3.5.4. It adds optional [HTTPS](https.md) and [trusted servers](https.md#trust-another-server). Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.2 or earlier, read [Upgrading to 3.5.3 Lodestar](#upgrading-to-353-lodestar) too.

- **HTTPS is off until you add a certificate.** Without one, NerdGram uses plain HTTP, the same as before. After you turn it on, scripts and MCP clients have to use `https://`. See [Clients](https.md#clients).
- **Settings that work only on the NerdGram machine.** Open NerdGram there at `localhost` or `127.0.0.1` to create API tokens, sign in to Git sync, or choose a backup folder. A custom name for this machine no longer counts.
- **Reverse proxy.** People who come through a proxy on the same machine no longer count as local. Have the proxy send `X-Forwarded-For`, or keep the original `Host`. See [Reverse proxies](https.md#reverse-proxies).
- **Private certificates.** An existing `NODE_EXTRA_CA_CERTS` keeps working. You do not have to move it to **Servers NerdGram trusts**.
- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. An older CLI has no `nerdgram trust`, and does not switch to HTTPS by itself when a server on the same machine uses it.
- **Support.** 3.5.4 is deprecated on 2026-12-27, with grace through 2027-01-25. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.4 Lodestar

3.5.4 Lodestar shipped on 2026-12-27. It is a maintenance release on the 3.5 line, after 3.5.3. It updates dependencies and changes no features. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.2 or earlier, read [Upgrading to 3.5.3 Lodestar](#upgrading-to-353-lodestar) too.

- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.3 is deprecated on 2026-12-27, with grace through 2027-01-25. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.3 Lodestar

3.5.3 Lodestar shipped on 2026-12-24. It is a maintenance release on the 3.5 line, after 3.5.2. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.1 or earlier, read [Upgrading to 3.5.2 Lodestar](#upgrading-to-352-lodestar) too.

- **Git sync.** GitHub sync is now called Git sync, and an existing GitHub connection keeps working. Open **Settings → Git sync** after the upgrade and choose whether to include [tool documents](github-sync.md#tool-documents). Nothing new is sent until you do.
- **Shared repository.** Upgrade every install that syncs with the same repository. 3.5.2 and earlier delete tool documents from it.
- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder).
- **Diagram checks.** `nerdgram lint` and Diagram health now check tool documents too. A script that runs `nerdgram lint --strict` on a library can fail on a warning in one of them.
- **Backups.** [Scheduled backups](data-and-backups.md#scheduled-backups) are off until you choose a folder. In Docker, that folder has to be mounted into the container.
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. `nerdgram backup`, `nerdgram check-neighbors`, and the new `nerdgram sync` commands need a 3.5.3 server.
- **Support.** 3.5.2 is deprecated on 2026-12-24, with grace through 2027-01-22. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.2 Lodestar

3.5.2 Lodestar shipped on 2026-12-23. It is a maintenance release on the 3.5 line, after 3.5.1. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.5.0 or earlier, read [Upgrading to 3.5.1 Lodestar](#upgrading-to-351-lodestar) too.

- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder). An install on 3.5.1 or earlier can still leave a lock behind for up to 90 seconds when a tab closes. After the upgrade, reload any NerdGram1337 tab that was open, because an open tab keeps the old code.
- **Dashboard.** Share, Rename, Move to folder, Duplicate, and Delete moved from the cards into the **⋮** menu, which also opens with a right-click.
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. `nerdgram check-config` and `nerdgram trace --strand` need a 3.5.2 server. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.1 is deprecated on 2026-12-23, with grace through 2027-01-21. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.1 Lodestar

3.5.1 Lodestar shipped on 2026-12-22. It is a maintenance release on the 3.5 line, after 3.5.0. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated. From 3.2.10 or earlier, read [Upgrading to 3.5.0 Lodestar](#upgrading-to-350-lodestar) too.

- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder). A rack elevation can now record device ports, and 3.5.0 and earlier drop them when they save that rack elevation.
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. Existing commands and `/api/v1` routes work as before.
- **Support.** 3.5.0 is deprecated on 2026-12-22, with grace through 2027-01-20. See [Supported versions](releases.md#supported-versions).

## Upgrading to 3.5.0 Lodestar

3.5.0 Lodestar shipped on 2026-12-21. It follows 3.2.10 Sextant. There was no 3.3 or 3.4 release. The minor number moved to 5 because the diagram engine moved from Mermaid 12 to Mermaid 13. Diagrams, cable maps, and the other tool files stay where they are, and nothing in a `.mmd` file is rewritten.

- **Mermaid 13.** Some diagrams draw differently, mostly through theme names. [Upgrading to Mermaid 13](#upgrading-to-mermaid-13) lists each change and how to keep the old look.
- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder). 3.5.0 is the first release that warns about installs on the folder that run another release. It names 3.2.10 and earlier as an older release.
- **Style presets.** The first start copies `.meta/style-presets.json` to `.meta/backups/` and moves it to `schemaVersion` 2. 3.2.10 leaves that file alone instead of resetting it.
- **CLI.** Install the CLI again after you upgrade the server: `npm install -g nerdgram1337`. It brings Mermaid 13 and its plugins.
- **Support.** 3.5.0 ends support for the 3.2 line. 3.2.10 is deprecated on 2026-12-21, with grace through 2027-01-19. See [Supported versions](releases.md#supported-versions).

## Upgrade a shared data folder

On a shared data folder, [Mode B in Team use](team-use.md#mode-b-several-instances-on-one-library), every install must run the same release. Different releases on one folder are not supported. This holds for every upgrade, not only the ones below.

1. Tell everyone on the share. Ask them to save and close their diagrams.
2. Stop every NerdGram that uses the folder: Docker containers, `npm` installs, git clones, and ZIP copies.
3. Run [the doctor](#check-the-data-folder) on one install.
4. Upgrade every install to the same release. Pin Docker installs to the same tag, as in [Pin a version](#pin-a-version).
5. Start them again.

Why mixed releases are not supported:

- An older release does not keep fields a newer release added when it saves a file. For example, 3.0.5 and earlier drop fiber details from a cable map.
- An older release can draw the same diagram differently, for example a Mermaid 12 install and a Mermaid 13 install.
- An older release does not change a settings file that a newer release wrote. It shows a warning and does not let you edit that file until it is upgraded.

3.5.0 and later warn about mixed releases. Each running install writes a small file under `.meta/instances/` with its release and its **Instance name**, and refreshes it every minute. The data folder banner, **Settings > Data folder**, and `nerdgram doctor` name each install on the folder that runs another release and say which install to upgrade. The banner checks again when you come back to the tab or open another page. **Who's editing** shows the release of each install that has a file open.

3.2.10 and earlier do not record their release and cannot show this warning. A newer install names them as an older release instead, from the instance lock or the editor locks they hold.

## Upgrading to Mermaid 13

3.5.0 Lodestar bundles Mermaid 13 in place of Mermaid 12. Diagrams stay where they are and nothing in a `.mmd` file is rewritten. A few files draw differently. The checks warn about `look: neo`, `themeCSS`, and a layout Mermaid 13 does not know. They do not warn about `theme: default` or `theme: dark`, because those names are still valid and now mean the new designs. See **Themes** below. Mermaid's own notes are [the v13 migration guide](https://mermaid.js.org/config/migration.html).

- **Themes.** Mermaid 13 renamed its themes. Its `default` and `dark` are new designs, and the Mermaid 12 themes are now `classic` and `classic-dark`.
  - A file with no theme keeps the old look, because NerdGram's default is now `classic-dark`.
  - A file that sets `theme: default` or `theme: dark` draws with the new design. Set `theme: classic` or `theme: classic-dark` to keep the Mermaid 12 picture.
  - Dark now has a navy page, `#13141f`. A file that sets `dark` in a `%%{init}%%` directive also gets the navy page and the new design.
- **Templates.** The shipped templates that set `default` or `dark` now set `classic` or `classic-dark`, so a new diagram from the gallery looks the way it did on Mermaid 12. The two rack templates start with `block` in place of `block-beta`. Mermaid 13 accepts both names. A diagram you already made from one of those templates is your file and is not changed. It draws with the new design until you set `theme: classic` or `theme: classic-dark` in it.
- **Look.** The `neo` look is gone. A file that sets `look: neo` and no theme is drawn with the `neo-dark` theme, and the checks suggest `theme: neo-dark`. A style preset saved with `look: neo` applies as that theme. A file with `look: neo` and a theme draws with that theme. `handDrawn` still works.
- **Theme CSS.** Mermaid 13 ignores `themeCSS`, `htmlLabels`, and `dompurifyConfig`. NerdGram no longer passes them to Mermaid, and Diagram info and style presets no longer have a Theme CSS box. A file that sets `themeCSS` gets a warning. Move the styling into `themeVariables`, `classDef`, or `style` lines. Applying a style preset removes an old `themeCSS` value.
- **Layouts.** `layered` is the default layout. `dagre` still works as its old name. The ELK layouts are `elk`, `elk.stress`, `elk.force`, `elk.mrtree`, and `elk.radial`. `grid` and `tidy-tree` are new. `tidy-tree` is for mindmaps.
- **Math.** Mermaid 13 moved `$$…$$` math into a plugin. NerdGram bundles it, so math labels still draw, with no network.
- **Labels.** Every label is SVG text. SVG, PDF, and HTML exports keep the words in the file, as before. Node sizes can differ by a few pixels from Mermaid 12.
- **Server renders.** The server, `/api/v1/render`, the CLI, and MCP draw SVG in the Node process. A headless browser starts only for PNG and for a render with a lens. A render that used to fail because Chrome would not start now succeeds for SVG.
- **CLI package.** `npm install -g nerdgram1337` installs Mermaid 13 and its ELK, grid, tidy-tree, hand-drawn, and math plugins. Install the CLI again after you upgrade the server.
- **Shared data folder.** Upgrade every install on the folder together, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder). An instance on Mermaid 12 draws `theme: dark` with the old dark theme, and it may not draw `classic`, `classic-dark`, `auto`, or the new layout names the way Mermaid 13 does.
- **Syntax reference.** A copy you synced on Mermaid 12 is not shown after the upgrade. The reference page shows the Mermaid 13 pages bundled with NerdGram and says so. **Sync Syntax Reference** replaces your copy with the current Mermaid docs. Your notes on reference pages are kept.
- **Style presets.** The first start on Mermaid 13 copies `.meta/style-presets.json` to `.meta/backups/` and moves it to `schemaVersion` 2. 3.2.10 and earlier leave a newer file alone. On a shared folder, an instance still on 3.2.10 then shows no presets and says that a newer NerdGram wrote the file. It does not change that file, and upgrading it brings the presets back. A preset that uses a Mermaid 13 theme, such as `classic-dark`, cannot be read by 3.2.10 at all.

## Upgrading to 3.2.10 Sextant

3.2.10 Sextant shipped on 2026-12-19. It is a maintenance release on the 3.2 line, after 3.2.5. Diagrams, cable maps, and the other tool files stay where they are, and nothing is migrated.

- A new tool adds its own files to the library: IP and VLAN plans (`.ipplan.json`). An older release does not list them.
- A diagram can link IP plans, cable maps, circuit inventories, and rack elevations. The links and the label switches are new keys under `nerdgram:` in the front matter: `ipPlans`, `cableMaps`, `circuitInventories`, `rackElevations`, `ipLabels`, `cableLabels`, and `circuitLabels`. Tags stay `%% nerdgram:tag` comment lines. Labels are drawn, not written into the file, unless you use **Write labels into file**.
- On a shared data folder, upgrade every install, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder). 3.2.5 keeps those front matter keys when it saves a diagram, but it does not draw the labels, list IP plans, or update the links when a linked document is renamed or moved.
- `/api/v1` and MCP add routes and tools for tool documents. `nerdgram get` adds `--bake-labels`. Existing routes, tools, and commands work as before.

## Upgrading to 3.2.5 Sextant

3.2.5 Sextant shipped on 2026-12-17. It is the first release after 3.0.5 Horizon, and it carries four roadmap milestones: 3.1.0 Latitude, 3.1.5 Longitude, 3.2.0 Equator, and 3.2.5 Sextant. There was no separate 3.1.0, 3.1.5, or 3.2.0 release. Diagrams and cable maps stay where they are, and nothing is migrated.

- Three new tools add their own files to the library: circuit inventories (`.circuits.json`), change runbooks (`.runbook.json`), and rack elevations (`.racks.json`). An older release does not list them.
- A cable map can now hold fiber cable details, splice points, and splices. A map without them is saved the same way as before.
- On a shared data folder, upgrade every install before anyone edits a cable map with fiber details, as in [Upgrade a shared data folder](#upgrade-a-shared-data-folder). An older instance does not know those fields and does not keep them when it saves that map.
- The CLI, `/api/v1`, and MCP are unchanged from 3.0.

## Upgrading toward 3.0.0 Horizon

3.0.0 Horizon shipped on 2026-12-13. 3.0.5 was the last 3.0 patch. The changes below are the 3.0 line. Diagrams stay where they are.

- A script that passed an unknown flag now exits 2. `--quiet` and `-q` are flags.
- `--json` success is `ok: true` only when the exit code is 0. `status` is a number or `null`, never the string `error`.
- A missing folder is 404, not an empty list. A missing diagram history is 404.
- `Accept-Version` must be `1` when you send it. Read `X-API-Version`.
- A settings file from an older release still loads. NerdGram copies it under `.meta/backups/` before adding `schemaVersion`. A file written by a newer release is left untouched.
- MCP clients that treated "Tool not found" as the only write-tool failure now also see `code` `forbidden`. An idle session id comes back **404**, and the client initializes again. Create and put reject empty text and text with no Mermaid diagram type. `text` and `local_device` on the LLDP prompt still work.

## Upgrading to 2.1.27

2.1.27 is a patch on Azimuth. Diagrams stay where they are.

The side pane shows "New release available!" when this install is behind the latest GitHub release. The bottom update toast stays hidden while that notice is showing. About and Check for updates are unchanged.

A Docker restart of the same container can edit an open diagram again immediately. Recreating the container on the same volume still waits until the heartbeat is 90 seconds old. A second live boot that shares the instance id still holds its lock until then.

## Upgrading to 2.1.26

2.1.26 is a patch on Azimuth. Diagrams stay where they are.

On Docker, the instance id this process uses moves off the data volume to `/tmp/.nerdgram/instance.json` unless `NERDGRAM_INSTANCE_FILE` is set. The saved name is kept. The copy at `/data/.meta/instance.json` is left alone. Recreating the only container still shows that name.

A second NerdGram on a shared folder is a note, not a warning. The note says another install is using the folder, and that background sync, the update checker, and diagram sightings stay paused. Two processes with the same instance id are still a warning.

A lock file that cannot be read is treated as held. It is not quarantined and it is not taken. Stop every NerdGram, then delete that lock file if no editor has the diagram open.

exFAT and FAT are not supported for shared locking. Use ext4, NTFS, or APFS behind SMB or NFS.

## Check the data folder

Run the doctor before you upgrade. It reads the data folder on this computer and does not change diagrams.

```bash
nerdgram doctor
```

Inside a running container:

```bash
docker exec nerdgram1337 nerdgram doctor
```

Exit 0 means the folder is fine. Exit 1 is a warning. Exit 2 means the folder is not writable or the check is degraded. `--json` prints the report. Running doctor while the app is up does not by itself report a second instance. `--repair` and `--restore` refuse until that server stops.

The in-app update dialog and the Docker upgrade steps list the same blockers before the commands:

- the folder is not writable, or free space is low
- two copies of the same install share the folder, or another install is using a shared folder
- one of NerdGram's own settings or history files was written by a newer NerdGram

Fix a blocker before you upgrade. `nerdgram doctor --repair` quarantines bad settings and history files, restores fresh copies, removes old temp files, and runs migrations. It copies those files to `.meta/backups` first. It does not modify, move, or delete `*.mmd` files. `nerdgram doctor --restore <ts>` puts one quarantine set back. A file whose `schemaVersion` is newer than this build is left unchanged.

`NERDGRAM_STRICT_INSTANCE=1` refuses to start when another live instance already holds `.meta/instance-lock.json`. Leave it unset unless you want that. Two processes with the same instance id are a warning. Another install on a shared folder is a note. In both cases background sync, the update checker, and diagram sightings pause.

Which release is supported, and how long the previous tag stays, is in [Supported versions](releases.md#supported-versions). Pull `ghcr.io/networknerd1337/nerdgram1337:latest` for this release.

## Pin a version

The install examples and `compose.yaml` use `ghcr.io/networknerd1337/nerdgram1337:latest`. That tag follows the newest full release.

Pin `:vX.Y.Z` when the tag should stay put. Use it when every instance on a shared folder should run the same version, and when you want to choose when an upgrade happens. The example is `v2.6.5`. Put the release you want in place of that tag.

```bash
docker pull ghcr.io/networknerd1337/nerdgram1337:v2.6.5
```

In `compose.yaml`:

```yaml
image: ghcr.io/networknerd1337/nerdgram1337:v2.6.5
```

`:latest` is cached. `docker pull ghcr.io/networknerd1337/nerdgram1337:latest`, or `docker compose pull` when the file uses that tag, is what moves it. Then recreate the container on the same volume.

## Update a Docker install

The in-app **Show upgrade steps** dialog reads what this container can see without the Docker socket. It does not run a host command. The data directory, the listen port, and a named volume on that directory are filled in when they are visible.

- `NERDGRAM_INSTALL_HINT` is `compose`, `run`, or `podman`. `compose.yaml` sets `compose`. The hinted way is open, and the other ways are collapsed. Compose and `docker run` both use the container id as the hostname unless `hostname:` is set, so the dialog does not guess from the hostname.
- `NERDGRAM_IMAGE_TAG` can be `latest` or a stable `vX.Y.Z`.

A pinned `NERDGRAM_IMAGE_TAG` stays open even when the hint is unset. Each command has **Copy**. Without the hint, the dialog says **We couldn't tell how this container was started** and shows both the `docker run` steps and the Compose steps. Those use the release tag, the container name `nerdgram1337`, the volume `nerdgram-data`, and `127.0.0.1:8787:8787`. The examples below use `:latest`. A cached `:latest` moves when you pull. To stay on one release, see [Pin a version](#pin-a-version).

How long the previous tag stays is in [Supported versions](releases.md#supported-versions). If your names differ, keep the names you already use. Diagrams in the `/data` volume are kept. Watchtower can recreate the container for you, and it needs the Docker socket. NerdGram does not mount that socket. See [Watchtower](https://containrrr.dev/watchtower/).

1. Pull the new image.

```bash
docker pull ghcr.io/networknerd1337/nerdgram1337:latest
```

2. Stop the old container. `docker stop` asks the process to finish the write it is in and any Git sync already running.

```bash
docker stop nerdgram1337
```

3. Remove the old container. The volume stays.

```bash
docker rm nerdgram1337
```

4. Start it again on the same volume and the same loopback port.

```bash
docker run -d \
  --name nerdgram1337 \
  --restart unless-stopped \
  -p 127.0.0.1:8787:8787 \
  -e NERDGRAM_DATA_DIR=/data \
  -e NERDGRAM_INSTALL=docker \
  -e NERDGRAM_INSTALL_HINT=run \
  -e NERDGRAM_LOOPBACK_PUBLISH=1 \
  -v nerdgram-data:/data \
  ghcr.io/networknerd1337/nerdgram1337:latest
```

5. Open [http://127.0.0.1:8787](http://127.0.0.1:8787) and choose **Check again** in About. The dialog says whether the running version matches that release.

These `docker run` lines use the same container name, volume, and port as the in-app steps. They do not set a read-only root or a `tmpfs` on `/tmp`. `compose.yaml` does, and it ships `:latest`. The in-app dialog prints the release tag. To pin that tag yourself, see [Pin a version](#pin-a-version). If `compose.yaml` already says `:latest`, pull and up are enough. Then:

```bash
docker compose pull
docker compose up -d
```

Keep the volume mounted on `/data`.

## Update a git clone

From the project root, with the app stopped (`npm stop`, or Ctrl+C in its window):

1. Pull tracked files. Diagrams you created under `diagrams/` stay put, because git ignores those extra files and ignores `diagrams/.meta/`. The sample diagrams are tracked. If you edited one of them, including `diagrams/WAN.mmd` or `diagrams/Sites/Atlanta.mmd`, git may stop and ask you to handle those local edits before the pull can finish.

```bash
git pull
```

2. Install and build again. The pull can change the code and the lockfiles.

```bash
npm ci --prefix server
npm ci --prefix client
npm run build
```

3. Start it with `npm start`. For development, run `npm ci` and then `npm run dev` instead.

A clean git clone whose `origin` is this repository can do the same fetch, fast-forward, `npm ci`, and build from **Update now** in About. You still restart afterwards. See [In-app updates](#in-app-updates). `npm ci` replaces `node_modules` under the running process. If the process dies in the middle, the error names the previous commit and the recovery is `git reset --keep <previous>` from the project root, then the three `npm ci` commands and `npm run build` again. Diagrams are untouched.

## Update a ZIP copy

There is no **Update now** for a ZIP. When a newer release is out, select **upgrade available** beside the version in About to see these steps.

1. Download a fresh ZIP from [main.zip](https://github.com/NetworkNerd1337/NerdGram1337/archive/refs/heads/main.zip) or from the release page, and extract it to a new folder. GitHub names a `main` archive `NerdGram1337-main`.
2. `cd` into that folder, then install and build. The ZIP does not include `node_modules`.

```bash
npm ci --prefix server
npm ci --prefix client
npm run build
```

3. Stop the old NerdGram: run `npm stop` in the old folder, or press Ctrl+C in its window. If your diagrams are still in the old project's `diagrams/` folder, copy that folder into the new project, including the hidden `.meta` directory. If you set `NERDGRAM_DATA_DIR`, point the new copy at the same path and leave the files where they are.
4. In the new folder, run `npm start`.


## In-app updates

The running version is the **About** button in the top-right header, and **About NerdGram1337** in the command palette. Both show the version and its code name, for example `v3.5.10 Lodestar`. The header button puts that string in its tooltip. The dialog also shows how this copy was installed, the Mermaid engine version when the build recorded one, the commit when one is known, and links to the author, the issues page, the README, and the license.

`GET /api/version` returns `name`, `version`, `codename`, `commit`, and `installKind`.

`GET /api/health` returns those fields plus `"ok": true` and `dataDir`. `installKind` is `git`, `docker`, `zip`, or `unknown`. `commit` is a SHA when the build or the git checkout has one, and null otherwise. Docker never shells out to git to discover a commit. Set `NERDGRAM_COMMIT` at image build time when you want one.

When a newer release is available, the side pane shows **New release available!** with that version, and the banner and the release dialog show that release's code name. The side pane notice opens About. It stays hidden when this install matches or is ahead of the latest release, and when the check fails.

The version still comes from the tag. The code name comes from the milestone key for that tag. 1.5.y is Compass. Later minors use the name in the `codenames` map.

The server asks GitHub, with no token, whether `NetworkNerd1337/NerdGram1337` has a newer full release.

- **Request.** It uses the public Releases API for the latest stable release, and does not offer a prerelease. It does not use the Git sync token or `NERDGRAM_GITHUB_TOKEN`, and it does not send telemetry.
- **Timing.** The server checks when it starts, and then about once an hour. It calls GitHub only when the saved answer is older than about 12 hours, or was saved by a different version. A normal check sends the saved ETag, so GitHub can answer that nothing changed.
- **Storage.** The answer is stored in `<data>/.meta/updates.json`.

A saved answer that names a release older than the running version is not reused. The page reads the saved answer. It does not start the check, and neither does dashboard auto-refresh.

If GitHub is offline, rate-limits the check, or has not published a release yet, the automatic check stays quiet. **Check for updates** says what happened, such as that GitHub could not be reached, that GitHub rate-limited the check, or that a proxy or TLS inspection on this network is likely intercepting HTTPS. The TLS message links to [Corporate TLS inspection](troubleshooting.md#corporate-tls-inspection). **Check for updates** has no keyboard shortcut.

Every click shows that it is checking, then the result or the error, including when the error is the same as the last one. How a checkout of `main` differs from a checkout of a release tag is under [Pin a version or move to another](releases.md#pin-a-version-or-move-to-another).

`NERDGRAM_UPDATE_CHECK=false` (also `0`, `off`, or `no`) turns checks off, including **Check for updates** and **Update now**. Clearing **Check for updates automatically** in About stops only the automatic check. The checkbox is stored in `updates.json`. **Include prereleases** in About opts in to prereleases. `NERDGRAM_UPDATE_INCLUDE_PRERELEASE=true` (also `1`, `yes`, or `on`) opts in from the environment even when the checkbox is clear.

**Git clone.** **Update now** works on a clean checkout of this repository whose `origin` is `https://github.com/NetworkNerd1337/NerdGram1337` (or the matching `git@github.com:` / `ssh://git@github.com/` URL), on `main` or a detached release tag. It fetches the tag, fast-forwards only, runs `npm ci` in the root, `client/`, and `server/`, then `npm run build`, and tells you to restart.

It stops if:

- the tree is dirty
- `origin` is some other repository
- the branch is not `main` and not detached
- the release is not a fast-forward

It does not force, reset away uncommitted work, or modify `NERDGRAM_DATA_DIR`. Extra diagrams under the data folder are ignored by git and are not a reason to stop when the rest of the tree is clean.

`npm ci` replaces `node_modules` under the process that is running the update. If install or build fails, NerdGram tries to return to the previous commit with `git reset --keep` (or a detached checkout of that commit). That reset refuses to discard uncommitted work. If the process dies in the middle, automatic rollback may not run. The error names the previous commit. From the project root, when the working tree is still clean:

```bash
git reset --keep <previous>
```

Then run `npm ci`, `npm ci --prefix client`, `npm ci --prefix server`, and `npm run build` again. Your diagrams are untouched.

After a successful update, run `npm restart` in the project folder, then reload the page. For `npm run dev`, press Ctrl+C and run it again. When you update from 3.5.5 or earlier, stop that older NerdGram with Ctrl+C first. It does not know `npm stop`.

**Docker.** The app does not update itself inside the container. **Show upgrade steps** copies the pull, stop, remove, and run commands. See [Upgrading](#upgrading). **Check again** after you recreate the container says whether the running version matches that release.

**ZIP or an unknown copy.** You can read the release notes. There is no **Update now**. Download the new ZIP and keep your `diagrams` folder, or the same `NERDGRAM_DATA_DIR`.

## Network diagrams

Refreshing a diagram after 1.5.0 draws `device.platform` on the device and `interface.description` on the Layer 2 link when the network file already set those fields. That is the intended drawing of data the file already had. A file that omits them draws the same diagram as before.

## Flowchart labels

A file that does not set `flowchart.wrappingWidth` now wraps node labels at 480px. Nodes with long labels can be wider than they were on 1.5.0. A file that already sets that width keeps it, and a style preset still does not change it.

## Public schema routes

`GET /api/v1/openapi.json`, `GET /api/v1/schema/network.json`, and `GET /api/v1/schema/graph.json` do not require a token. Host checks still apply. The network route serves the same document as `docs/schema/network.schema.json`. The repository file keeps `$id` `http://127.0.0.1:8787/api/v1/schema/network.json`. The served copy sets `$id` from the request host and port. On the default port, with Host `127.0.0.1:8787`, the bytes still match. No network fields were added, so a file that validated on 1.5.1 still validates.

## Translators

1.7.5 is the first Navigator release. It includes the 1.7.0 translator framework. There was no separate 1.7.0 release. `nerdgram convert` and `POST /api/v1/convert/<source>` turn a saved export into canonical network JSON. The translators store no credentials and make no outbound calls. Diagrams you already have are left as they are.

A link can set optional `inferred`. `true` draws a dashed edge. A file that omits `inferred` stays on `schemaVersion` 1 and draws the same solid edges as before. The translator list and the per-source notes are in [Translators](translators.md).

## Design exports

1.8.5 is the first Meridian release. It includes the 1.8.0 export framework. There was no separate 1.8.0 release. **Export** can write a lab or inventory file from a diagram that has network JSON beside it. The exporters store no credentials and do not connect to a device. Diagrams you already have are left as they are.

## See also

- [Versioning and releases](releases.md)
- [Translators](translators.md)
- [Install](install.md)
- [Data and backups](data-and-backups.md)
- [Troubleshooting](troubleshooting.md)
