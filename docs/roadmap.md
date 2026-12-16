# Roadmap

3.0.5 Horizon is the current release. It is the CLI, API, and schema stability line. 3.1.0 Latitude is next. 3.0.4 Horizon is the previous release. This is a plan, not a commitment. Scope and order can change.

[Back to the documentation index](README.md)

## Contents

- [Where we are](#where-we-are)
- [Releases and support](#releases-and-support)
- [Milestones](#milestones)
- [2.5.0 Crossstaff](#250-crossstaff)
- [2.5.5 Theodolite](#255-theodolite)
- [2.6.0 Astrolabe](#260-astrolabe)
- [2.6.5 Quadrant](#265-quadrant)
- [2.7.0 Octant](#270-octant)
- [2.7.1 Octant](#271-octant)
- [2.7.5 Chronometer](#275-chronometer)
- [2.7.6 Chronometer](#276-chronometer)
- [2.7.7 Chronometer](#277-chronometer)
- [2.7.19 Chronometer](#2719-chronometer)
- [2.7.18 Chronometer](#2718-chronometer)
- [2.7.17 Chronometer](#2717-chronometer)
- [2.7.16 Chronometer](#2716-chronometer)
- [2.7.15 Chronometer](#2715-chronometer)
- [2.7.14 Chronometer](#2714-chronometer)
- [2.7.13 Chronometer](#2713-chronometer)
- [2.7.11 Chronometer](#2711-chronometer)
- [2.7.10 Chronometer](#2710-chronometer)
- [2.7.9 Chronometer](#279-chronometer)
- [2.7.8 Chronometer](#278-chronometer)
- [3.0.5 Horizon](#305-horizon)
- [3.0.4 Horizon](#304-horizon)
- [3.0.3 Horizon](#303-horizon)
- [3.0.2 Horizon](#302-horizon)
- [3.0.1 Horizon](#301-horizon)
- [3.0.0 Horizon](#300-horizon)
- [Later milestones](#later-milestones)
- [Future ideas (not committed)](#future-ideas-not-committed)

## Where we are

The current release is 3.0.5, code name Horizon. **Cable map** under Tools keeps a cable schedule in its own file and does not change `.mmd` files. **Config explorer** under Tools shows a pasted Cisco, Arista EOS, or Junos configuration as a Markmap, and it can switch to a policy reference tree. About lists the Markmap and three.js versions and credits John Capobianco's mind_nmap. **Who's editing** lists open diagrams from the locks this library already stores. A CDP or LLDP diagram can open an opt-in 3-D or 2-D topology view. A node can still open another diagram in this library.

**Link to diagram…** picks that diagram from a folder tree. **Links** lists outgoing links and backlinks. Diagram health names a missing target. **From data** can split one import into an overview and child diagrams after a plan you confirm. Settings can show dates and times as the browser default, 24-hour, 12-hour, or ISO. It is published to npm, Docker and GHCR, and the GitHub Release. 3.0.4 is the previous release. It was deprecated on 2026-12-16, and its npm version and GHCR tag stay through 2027-01-14. 3.0.3 was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14. 3.0.2 was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14. 3.0.1 was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14. 3.0.0 was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14. 2.7.19 was deprecated on 2026-12-13, and its npm version and GHCR tag stay through 2027-01-12. 2.7.12 was deprecated on 2026-12-10, and its npm version and GHCR tag stay through 2027-01-09. 2.7.11 was deprecated on 2026-12-10, and its npm version and GHCR tag stay through 2027-01-09. 2.7.10 was deprecated on 2026-12-09, and its npm version and GHCR tag stay through 2027-01-08. 2.7.9 was deprecated on 2026-12-08, and its npm version and GHCR tag stay through 2027-01-07. 2.7.8 was deprecated on 2026-12-07, and its npm version and GHCR tag stay through 2027-01-06. 2.7.7 was deprecated on 2026-12-07, and its npm version and GHCR tag stay through 2027-01-06. 2.7.6 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.7.5 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05.

2.7.1 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.7.0 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.6.9 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.6.8 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05. 2.6.7 was deprecated on 2026-12-04, and its npm version and GHCR tag stay through 2027-01-03. 2.6.6 was deprecated on 2026-12-04, and its npm version and GHCR tag stay through 2027-01-03.

2.6.5 was deprecated on 2026-12-03, and its npm version and GHCR tag stay through 2027-01-02. 2.6.4 was deprecated on 2026-12-03, and its npm version and GHCR tag stay through 2027-01-02. 2.1.22, 2.1.23, and 2.1.24 were Docker and GHCR only and were never published to npm. Shipped work stays in the changelog and on the [releases page](https://github.com/NetworkNerd1337/NerdGram1337/releases). The next milestone is 3.1.0 Latitude.

NerdGram stays a local, on-demand, code-first diagram tool. It does not discover the network, poll devices, or store device credentials. How data gets into a diagram today is [Generate from data](generate-from-data.md) and [Translators](translators.md).

## Releases and support

Ryan calls a milestone release. Until that call, changes start as issues, fold into pull requests, and merge to `main` after testing. Those changes stay under `## Unreleased`. The version, the code name, the git tag, npm, and the container image move only at a milestone. That path is the [release policy](releases.md#release-policy).

Support covers the life of a major.minor line. When a milestone is published, the previous release is deprecated that day and keeps a 30-day grace period. The table and the wording are under [Supported versions](releases.md#supported-versions). How to move an install is in [Upgrading](upgrading.md).

The code names below are the names planned for those milestones. A name goes into the `codenames` map when that milestone is cut. 2.5.0 Crossstaff, 2.5.5 Theodolite, 2.5.6 Theodolite, 2.5.7 Theodolite, 2.6 Astrolabe, 2.6.5 Quadrant, 2.6.6 Quadrant, 2.6.7 Quadrant, 2.6.8 Quadrant, 2.6.9 Quadrant, and 2.7 Octant are in the map. 2.6.0, 2.6.1, 2.6.2, 2.6.3, and 2.6.4 use Astrolabe. 2.6.5 through 2.6.9 are Quadrant. 2.7.0 and 2.7.1 are Octant. 2.7.5, 2.7.6, 2.7.7, 2.7.8, 2.7.9, 2.7.10, 2.7.11, 2.7.12, 2.7.13, and 2.7.14, 2.7.15, 2.7.16, 2.7.17, 2.7.18, and 2.7.19 are Chronometer. 3.0 Horizon is in the map. Later names are not, until those milestones are cut. The map, and the names already shipped, are in [Version numbers and code names](releases.md#version-numbers-and-code-names).

## Milestones

| Version | Code name | Planned features |
| --- | --- | --- |
| 2.5.0 | Crossstaff | Released. Layered views. Editor path tracing. |
| 2.5.5 | Theodolite | Released. Better sharing. Automatic clustering. |
| 2.6.0 | Astrolabe | Released. Linked diagrams. Generate-from-data split. Date and time format. |
| 2.6.5 | Quadrant | Released. Who's editing. 3-D and 2-D topology view. |
| 2.7.0 | Octant | Released. Markmap integration: Config explorer and policy reference tree. |
| 2.7.1 | Octant | Released. Arista EOS, Workspace and Tools sidebar, local fonts, and fail-safe secret masking. |
| 2.7.5 | Chronometer | Released. Cable maps: From data and a cable schedule grid, visual views, CSV export (#490). |
| 2.7.6 | Chronometer | Released. Config explorer hides the remaining SNMP, NTP, RADIUS, WLAN, HSRP, OSPFv3, and Junos secrets (#508). |
| 2.7.7 | Chronometer | Released. Config explorer hides a password by its position, and the docs pass covers the current tools (#510, #511). |
| 3.0.0 | Horizon | Released. CLI, API, and schema stability. |
| 3.0.1 | Horizon | Released. Cable map start screen and From data upload types. |
| 3.0.2 | Horizon | Released. Cable map header, empty Diagrams gallery link, and /mcp rate limit. |
| 3.0.3 | Horizon | Released. TeemIP speed, management IP, and OS family. |
| 3.0.4 | Horizon | Released. Cable map screen consistency, and folder-tree drag and drop. |
| 3.0.5 | Horizon | Current patch. Cable map editor tag field stays a compact width. |
| 3.1.0 | Latitude | Planned after Horizon. |
| 3.1.5 | Longitude | Planned after Latitude. |
| 3.2.0 | Equator | Planned after Longitude. |
| 3.2.5 | Sextant | Planned after Equator. |

## 2.5.0 Crossstaff

Released as v2.5.0.

### Layered views

A flowchart can turn layered views on in the editor. The toggle, the picker, the lock, and clear are there (#357/#360). Generate from data can build a layered network diagram and write those tags (#359/#362). An L1, L2, or L3 view shows a link that is tagged for a layer only when the link carries that view's tag (#363/#364).

### Path tracing

The editor can trace a path between two nodes (#358/#361). Path tracing stays in the editor. CLI and MCP path tracing was dropped by decision and is not planned.

## 2.5.5 Theodolite

Released as v2.5.5.

### Better sharing

A diagram can be shared as one HTML file. The editor export menu, the dashboard Share button, and `nerdgram render -o file.html` write it. The file is read-only, works offline, and includes pan and zoom. The picture is an inline SVG. MCP stays on SVG and PNG (#377/#379).

### Automatic clustering

Suggest groups is a preview. Nothing is written until the person accepts. Accepted groups are ordinary Mermaid subgraphs. A node that is already in a subgraph stays there. `nerdgram cluster` prints the same preview (#378/#379).

## 2.6.0 Astrolabe

Released as v2.6.0. The current published release on this line is 2.6.9.

**Date and time format** (#395). Settings has Browser default, 24-hour, 12-hour, and ISO. The choice is in this browser and updates the clocks already on screen. A lock from another instance names the holder and formats the open time with that choice. The server sends the time as an ISO timestamp.

**Diagram links** (#399). A Mermaid `click` line with a path relative to the current diagram opens that file in this window. The trail keeps Back and Forward. The link mark says the diagram is in this library. A path that leaves the library, or a file that is not there, is a quieter mark and a short note. Links stay inside one library.

**Link picker** (#400). **Link to diagram…** searches with the same finder as the dashboard and lists the library as a folder tree. Arrow keys, Home, and End move through it. Enter picks a diagram. Escape closes the picker. The link mark follows Light, Dark, and Match system.

**Link awareness** (#401). **Links** lists **Links to** and **Linked from**, including when Diagram info is closed. Diagram health names a missing target and how to fix it. Renaming or moving asks first, lists the files that would change, and skips a diagram that is open in an editor.

**Generate from data split** (#398). An optional diagram column puts each device in a child diagram. The same name is one file. The overview links to every child, and a link that crosses files becomes a click to the other diagram. The plan lists the files, the links, and any problem with the exact fix. Nothing is written until you confirm. Without the column, a device with 50 or more neighbors only proposes a split. A sample CSV is on the generate page and in [docs/samples/split/campus-split.csv](samples/split/campus-split.csv).

## 2.6.5 Quadrant

Released as v2.6.5. The current published release on this line is 2.6.9.

### Who's editing

In Mode B, several instances share one library, and a read-only view lists who is editing which diagram from the editor locks that library already stores (#445). On one instance the same list shows that copy's open edits. Each row names the diagram, the instance, when the lock was taken, and whether the lock looks stale. It does not take or break a lock, and it does not add accounts or a presence server.

### 3-D and 2-D topology visualizer

A diagram generated from CDP or LLDP data can open a 3-D or a 2-D topology view built on Three.js (#455). **3-D view** and **2-D view** are in **Diagram tools**, and only for those diagrams. The feature is opt-in per diagram: nothing is generated until the person picks one. The view opens in its own browser tab and never changes the Mermaid diagram. Once it exists it is kept beside the diagram, like the data file, and **Refresh from data** refreshes it too. It uses the app's own themes and colours. Three.js is bundled, so it works offline, and a browser without WebGL gets the 2-D view.

## 2.7.0 Octant

Released as v2.7.0.

The feature follows the style and themes the rest of the app already uses. Light mode and dark mode are supported equally for every visual element. Every modal, pop-up, and confirm uses the app's existing styled, themed dialogs, never the browser's default alert, confirm, or prompt.

Markmap is a standalone complementary feature. It is not an overlay on a generated diagram. The home is a **Tools** section in the left sidebar. The Markmap engine is bundled with the app, the same way Mermaid is, and it does not load from a CDN. **About** shows the Markmap version and the three.js version the same way it shows the Mermaid engine.

### Config explorer (phase 1)

**Tools** in the sidebar opens the Config explorer (#487). A pasted Cisco, Arista EOS, or Junos configuration becomes a collapsible Markmap. The engine is bundled, and **About** shows the Markmap and three.js versions with the Mermaid engine. The explorer credits John Capobianco's mind_nmap. The config stays on this computer. It is not written into a diagram.

### Policy reference tree (phase 2)

**References** on the same Config explorer page shows what a configuration uses and where an object is used (#488). Missing and orphaned objects are named in the map and in a list. `class-default` is not treated as either. It uses the phase 1 page and engine.

## 2.7.1 Octant

Released as v2.7.1. 2.7.0 is the previous release on the same Octant line.

Fraunces, IBM Plex Sans, and IBM Plex Mono are bundled, so a page does not request Google Fonts (#501). The sidebar is Workspace, then Tools, then Folders (#502). Config explorer reads Arista EOS as well as Cisco IOS, IOS-XE, NX-OS, and Junos (#502, #503). Auto-detect uses EOS-only commands and the `! device:` header, and **Platform** can override that. Secrets are masked before they are drawn, copied, or exported. The paste stays in the browser.

## 2.7.5 Chronometer

Released as v2.7.5. 2.7.1 is the previous release on the line before this one.

Cable maps are a standalone tool beside standard diagrams. **Tools → Cable map** opens From data, a blank schedule, the cable map templates in the gallery, or a saved map. A map is a `.cablemap.json` file. It does not change `.mmd` files. From data reads cable labels, CDP or LLDP with interface descriptions, a NetBox cable export, or a cable schedule CSV. The schedule grid is the source of truth. Connection, trace, rack and panel, and hierarchy views follow the theme. CSV is the primary export, with JSON, a new Mermaid file, SVG, PNG, PDF, print, and label CSV beside it. See [Cable maps](features.md#cable-maps).

## 2.7.6 Chronometer

Released as v2.7.6. 2.7.5 is the previous release on the line before this one. 2.7.6 was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05.

## 2.7.7 Chronometer

Released as v2.7.7. It ships the Config explorer secret-masking fixes and the docs pass (#510, #511). 2.7.6 is the release before it. It was deprecated on 2026-12-06, and its npm version and GHCR tag stay through 2027-01-05.

## 2.7.19 Chronometer

Released as v2.7.19. Preview selectors fit their labels, dashboard sections and tag chips follow the folder you are viewing, and page headings share one size. A translator reads a saved iTop or TeemIP export, requested by @Hipska. Dialogs, editor toolbars, and theme colors line up in light and dark mode. Settings, the Template gallery, and Syntax reference keep the library sidebar. The topology header matches the other pages, and Config explorer keeps the map in view beside a scrolling configuration pane. 2.7.18 is the previous release. It was deprecated on 2026-12-12, and its npm version and GHCR tag stay through 2027-01-11.

## 2.7.18 Chronometer

Released as v2.7.18. Version history names the summary Change Summary and can copy it, and cable map history includes a Merged comparison. Bookmark folders in the dialog read as chips, and dashboard warnings clear on the next auto-refresh or from a close button. 2.7.17 is the release before it. It was deprecated on 2026-12-12, and its npm version and GHCR tag stay through 2027-01-11.

## 2.7.17 Chronometer

Released as v2.7.17. The Bookmarks dialog lists folders, diagrams, and New folder under its own heading, without a second Bookmarks collapse, and Manage stays clear of Actions and Close. 2.7.16 is the release before it. It was deprecated on 2026-12-11, and its npm version and GHCR tag stay through 2027-01-11.

## 2.7.16 Chronometer

Released as v2.7.16. In the Bookmarks dialog, New folder is a normal button and the Actions menu opens above the dialog. 2.7.15 is the release before it. It was deprecated on 2026-12-11, and its npm version and GHCR tag stay through 2027-01-10.

## 2.7.15 Chronometer

Released as v2.7.15. Recent and Bookmarks dialogs default to Clear all with per-item removal and real thumbnails, template gallery categories link to their sections, and Settings uses worded Expand all and Collapse all. The server now typechecks with TypeScript 7, renders with Puppeteer 26, and runs Express 5. 2.7.14 is the release before it. It was deprecated on 2026-12-11, and its npm version and GHCR tag stay through 2027-01-10.

## 2.7.14 Chronometer

Released as v2.7.14. Server dependencies were updated and Node.js 22+ is required. 2.7.13 is the release before it. It was deprecated on 2026-12-11, and its npm version and GHCR tag stay through 2027-01-10.

## 2.7.13 Chronometer

Released as v2.7.13. Cable maps now write `.cablemap.json` to disk right after you confirm the name and folder, autosave from the first edit, and the Save button, the "Not saved yet" hint, and the sessionStorage draft path are gone; cable map templates open from the gallery. Recent and Bookmarks open roomy dialogs, and the config explorer structure map fits its panel on load and resize. 2.7.12 is the release before it.

## 2.7.11 Chronometer

Released as v2.7.11. A narrow editor header keeps the file name readable, including a shortened name that ends in an ellipsis, and the Read-only pill stays visible. 2.7.10 is the release before it. It was deprecated on 2026-12-09, and its npm version and GHCR tag stay through 2027-01-08.

## 2.7.10 Chronometer

Released as v2.7.10. Cable maps match the diagram editor for the dashboard, Present, templates, and history compare. 2.7.9 is the release before it. It was deprecated on 2026-12-08, and its npm version and GHCR tag stay through 2027-01-07.

## 2.7.9 Chronometer

Released as v2.7.9. The guides ship with a git clone and the Docker image, and Docs opens that copy in the app (#516, #518). 2.7.8 is the release before it. It was deprecated on 2026-12-07, and its npm version and GHCR tag stay through 2027-01-06.

## 2.7.8 Chronometer

Released as v2.7.8. It ships the Config explorer masking gaps, the docs pass, and the hooks lint cleanup (#513, #514). 2.7.7 is the release before it. It was deprecated on 2026-12-07, and its npm version and GHCR tag stay through 2027-01-06.

Config explorer hides the remaining SNMP, NTP, RADIUS, TACACS, WLAN, HSRP, OSPFv3, and Junos secrets before they are drawn, copied, or exported (#508). Public keys and a bare key-chain id stay visible.

## 3.0.5 Horizon

Released as v3.0.5. This is the current release. The cable map editor tag field stays a compact width, with Add beside it, and it shrinks on a narrow window. 3.0.4 is the previous release. It was deprecated on 2026-12-16, and its npm version and GHCR tag stay through 2027-01-14.

## 3.0.4 Horizon

Released as v3.0.4. The cable map start screen matches the diagram dashboard for loading, errors, undo, rename, an empty library, Present, search, and diagram health, and it stays its own screen. A cable map card can be dropped on a folder in the tree. Releasing it on a folder that already has that name shows the red banner. 3.0.3 is the release before it. It was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14.

## 3.0.3 Horizon

Released as v3.0.3. The iTop and TeemIP translator reads TeemIP interface speed, management IP, and OS family. The translator guide has a copy-paste export recipe. 3.0.2 is the release before it. It was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14.

## 3.0.2 Horizon

Released as v3.0.2. The cable map editor header returns to the cable map start screen. An empty Diagrams section links **templates** to the gallery. `/mcp` is rate limited, and user-supplied trailing slashes are trimmed without a backtracking pattern. 3.0.1 is the release before it. It was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14.

## 3.0.1 Horizon

Released as v3.0.1. The Cable map start screen matches the dashboard for Auto-refresh, Filter by tag, and tag sections, and **templates** opens the Cable maps gallery. From data names the file types each source accepts. 3.0.0 is the release before it. It was deprecated on 2026-12-15, and its npm version and GHCR tag stay through 2027-01-14.

## 3.0.0 Horizon

Released as v3.0.0. Unknown flags and extra arguments are usage errors. `--json` reports `ok` only when the exit code is 0. A missing folder or diagram is not an empty success. `/api` errors are JSON with `error` and `code`. `X-API-Version` is `1`. A newer `schemaVersion` stays untouched. 2.7.19 is the release before it. It was deprecated on 2026-12-13, and its npm version and GHCR tag stay through 2027-01-12.

## Later milestones

3.1.0 Latitude is next. 3.1.5 Longitude, 3.2.0 Equator, and 3.2.5 Sextant follow it. Their features are not chosen yet.

## Future ideas (not committed)

These are possibilities after the milestones above, or beside them if a later plan picks one up. They are unscheduled and unpromised. Each one stays local: no discovery, no polling, no stored device credentials, and no login to a device.

### Failure what-if simulator

A person could mark devices or links as failed and see the likely impact, with layer 2 and layer 3 awareness (#447). It might cover spanning tree and first-hop redundancy such as VRRP, and potentially OSPF and BGP. The tiers and the scope would be set by a research spike. It is unscheduled. Inputs stay bring-your-own-output: no discovery, no polling, no SSH, and no stored credentials.

### Network snapshot diff for change windows

Compare two canonical network JSON documents by their fields. Report devices, interfaces, links, VLANs, and subnets that were added, removed, or changed. This is not a diff of the Mermaid text. A Markdown or JSON report can go in a change ticket, and an optional overlay can use the compare colours from [History](features.md#trash-and-history). NerdGram does not collect the two files. The person exports before and after, and the command reads those local files.

### Design rules as code

An optional rules file next to the diagrams states design intent. A check compares canonical network JSON with that file, and a non-zero exit code can fail a Git hook or a CI job. Examples are two uplinks from an access role to a distribution role, matching trunk VLANs, no duplicate addresses, and a site and management address on every device. Each rule kind is one module. There is no general-purpose policy language. This idea waits until snapshot diff proves useful.

### Bring your own output

NerdGram parses device output that the person's own tooling already collected. A watched folder or an API receives that output and uses it for drift detection. NerdGram will not store device credentials or log into devices. That is a non-goal.

### Produce-this-file examples

A docs page that shows how to build the file `nerdgram convert` reads, including caller-side NAPALM or Genie scripts. Those scripts are not bundled, and NerdGram does not run them. [Generate from data](generate-from-data.md) already names those tools.

### Auto-detect the translator

`nerdgram convert --source auto` reads a file, detects which installed translator it came from, and runs that translator. A file that matches none of them is reported, and nothing is added. Detection reads the local file. It does not call the source tool.

### Mobile companion app

A separate phone or tablet app reads a GitHub repository of Mermaid diagrams and can view and lightly edit them, with a live preview, pinch zoom, and present. GitHub is the shared copy. There is no NerdGram cloud, and the desktop app stays local. This comes only after the planned milestones are done and the product is mature.

### Considered and left out

- Cloud storage connectors are not added.
- Failure simulation is an unscheduled idea (#447). Live traffic generation, packet-level emulation, and convergence timing stay out.
- A general-purpose policy or query language is not added. Design rules, if they are built, stay a small closed set.