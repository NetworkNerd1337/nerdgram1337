# Roadmap

3.5.1 Lodestar is the current release, a maintenance release on the 3.5 line. 3.5.0 moved the diagram engine to Mermaid 13 and joined the library's tools through linked-data checks. The next milestone is not chosen yet. This is a plan, not a commitment. Scope and order can change.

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
- [2.7.5 Chronometer](#275-chronometer)
- [3.0.0 Horizon](#300-horizon)
- [3.1.0 Latitude](#310-latitude)
- [3.1.5 Longitude](#315-longitude)
- [3.2.0 Equator](#320-equator)
- [3.2.5 Sextant](#325-sextant)
- [3.5.0 Lodestar](#350-lodestar)
- [Later milestones](#later-milestones)
- [Future ideas (not committed)](#future-ideas-not-committed)

## Where we are

The current release is 3.5.1 Lodestar, a maintenance release on the 3.5 line. 3.5.0 Lodestar is the previous release. There was no 3.3 or 3.4 release. 3.1.0 Latitude, 3.1.5 Longitude, 3.2.0 Equator, and 3.2.5 Sextant were built in order and published together as v3.2.5. There was no separate 3.1.0, 3.1.5, or 3.2.0 release. The next milestone is not chosen yet. Which versions are supported, when a release was deprecated, and the code names are in [Versioning and releases](releases.md). Patch notes are in the changelog.

NerdGram stays a local, on-demand, code-first diagram tool. It does not discover the network, poll devices, or store device credentials. How data gets into a diagram today is [Generate from data](generate-from-data.md) and [Translators](translators.md).

## Releases and support

A maintenance release updates the current-release lines on this page. It does not add a section or a table row. Patch notes stay in the changelog.

Support, the grace period, and the code-name list are in [Supported versions](releases.md#supported-versions) and [Version numbers and code names](releases.md#version-numbers-and-code-names). How to move an install is in [Upgrading](upgrading.md). The version, the code name, the git tag, npm, and the container image move only when a release is cut. That path is the [release policy](releases.md#release-policy).

## Milestones

| Version | Code name | Planned features |
| --- | --- | --- |
| 2.5.0 | Crossstaff | Released. Layered views. Editor path tracing. |
| 2.5.5 | Theodolite | Released. Better sharing. Automatic clustering. |
| 2.6.0 | Astrolabe | Released. Linked diagrams. Generate-from-data split. Date and time format. |
| 2.6.5 | Quadrant | Released. Who's editing. 3-D and 2-D topology view. |
| 2.7.0 | Octant | Released. Markmap integration: Config explorer and policy reference tree. |
| 2.7.5 | Chronometer | Released. Cable maps, plus the rest of the Octant line. |
| 3.0.0 | Horizon | Released. CLI, API, and schema stability. 3.0.x is maintenance on this line. |
| 3.1.0 | Latitude | Released in v3.2.5. Carrier circuit inventory. |
| 3.1.5 | Longitude | Released in v3.2.5. Change runbooks for CAB review. |
| 3.2.0 | Equator | Released in v3.2.5. Rack elevations with power. |
| 3.2.5 | Sextant | Released. Fiber strands and splices inside Cable maps. Also ships 3.1.0, 3.1.5, and 3.2.0. 3.2.10 is the last 3.2 release. |
| 3.5.0 | Lodestar | Released. Mermaid 13. Linked-data checks and Where used across the library's tools. Mixed-release warning on a shared folder. 3.5.1 is the current release. |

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

Released as v2.6.0.

**Date and time format** (#395). Settings has Browser default, 24-hour, 12-hour, and ISO. The choice is in this browser and updates the clocks already on screen. A lock from another instance names the holder and formats the open time with that choice. The server sends the time as an ISO timestamp.

**Diagram links** (#399). A Mermaid `click` line with a path relative to the current diagram opens that file in this window. The trail keeps Back and Forward. The link mark says the diagram is in this library. A path that leaves the library, or a file that is not there, is a quieter mark and a short note. Links stay inside one library.

**Link picker** (#400). **Link to diagram** searches with the same finder as the dashboard and lists the library as a folder tree. Arrow keys, Home, and End move through it. Enter picks a diagram. Escape closes the picker. The link mark follows Light, Dark, and Match system.

**Link awareness** (#401). **Links** lists **Links to** and **Linked from**, including when Diagram info is closed. Diagram health names a missing target and how to fix it. Renaming or moving asks first, lists the files that would change, and skips a diagram that is open in an editor.

**Generate from data split** (#398). An optional diagram column puts each device in a child diagram. The same name is one file. The overview links to every child, and a link that crosses files becomes a click to the other diagram. The plan lists the files, the links, and any problem with the exact fix. Nothing is written until you confirm. Without the column, a device with 50 or more neighbors only proposes a split. A sample CSV is on the generate page and in [docs/samples/split/campus-split.csv](samples/split/campus-split.csv).

## 2.6.5 Quadrant

Released as v2.6.5.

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

## 2.7.5 Chronometer

Released as v2.7.5. This is what the Octant line had become by the time cable maps shipped.

Fraunces, IBM Plex Sans, and IBM Plex Mono are bundled, so a page does not request Google Fonts. The sidebar is Workspace, then Tools, then Folders. Config explorer reads Arista EOS as well as Cisco IOS, IOS-XE, NX-OS, and Junos. Auto-detect uses EOS-only commands and the `! device:` header, and **Platform** can override that. Secrets are masked before they are drawn, copied, or exported. The paste stays in the browser.

Cable maps are a standalone tool beside standard diagrams. **Tools → Cable map** opens From data, a blank schedule, the cable map templates in the gallery, or a saved map. A map is a `.cablemap.json` file. It does not change `.mmd` files. From data reads cable labels, CDP or LLDP with interface descriptions, a NetBox cable export, or a cable schedule CSV. The schedule grid is the source of truth. Connection, trace, rack and panel, and hierarchy views follow the theme. CSV is the primary export, with JSON, a new Mermaid file, SVG, PNG, PDF, print, and label CSV beside it. See [Cable maps](features.md#cable-maps).

## 3.0.0 Horizon

Released as v3.0.0. This is what is available on the Horizon line, including the Chronometer patches that landed before it and the 3.0.x maintenance that followed.

Unknown flags and extra arguments are usage errors. `--json` reports `ok` only when the exit code is 0. A missing folder or diagram is not an empty success. `/api` errors are JSON with `error` and `code`. `X-API-Version` is `1`. A newer `schemaVersion` stays untouched.

By Horizon, Config explorer also hides the remaining SNMP, NTP, RADIUS, TACACS, WLAN, HSRP, OSPFv3, and Junos secrets, and masks a password by its position. Public keys and a bare key-chain id stay visible. The guides ship with a git clone and the Docker image, and Docs opens that copy. Cable maps match the diagram editor for the dashboard, Present, templates, and history, write the file when the name is confirmed, and autosave. A narrow editor header keeps the file name readable. Recent and Bookmarks open roomy dialogs. The template gallery links a category to its section. Settings uses Expand all and Collapse all. The server requires Node.js 22 or newer, typechecks with TypeScript 7, renders with Puppeteer 26, and runs Express 5. A translator reads a saved iTop or TeemIP export. Dialogs, toolbars, and theme colors follow light and dark mode. Settings, the Template gallery, and Syntax reference keep the library sidebar. The topology header matches the other pages, and Config explorer keeps the map beside a scrolling configuration. History names the summary Change Summary and can copy it. Cable map history includes a Merged comparison.

### 3.0.x maintenance

Later 3.0 patches stay on Horizon. 3.0.5 was the last 3.0 patch. The cable map start screen matches the dashboard for auto-refresh, tag filters, and the gallery, and From data names the file types each source accepts. The cable editor header returns to the cable maps screen. An empty Diagrams section links to templates. `/mcp` is rate limited. The iTop and TeemIP translator reads interface speed, management IP, and OS family. The cable map screen stays its own page and matches the dashboard for loading, errors, undo, rename, search, and diagram health. A card can be dropped on a folder, a refused drop shows the red banner, and the tag field stays a compact width with Add beside it.

## 3.1.0 Latitude

Released in v3.2.5. It was not published on its own. [Circuit inventories](features.md#circuit-inventories) describes it, and the 3.1.0 section of the changelog lists the changes. A companion tool, like Cable maps: its own screen under Tools in the shared left pane. You create many circuit inventory documents. Each one opens in its own editor. They are stored in the existing library, next to diagrams and cable maps, and they use the same dashboard items, drag and drop, folders, rename, move, delete, search, and export. There is no separate store and no login.

### Circuits

The editor lists carrier circuits. Typical fields are circuit ID, carrier, service type, bandwidth, A and Z locations, demarc, contract term and dates, support contacts, and notes.

### Export

A document exports with the standard export function and its types and targets.

## 3.1.5 Longitude

Released in v3.2.5. It was not published on its own. [Change runbooks](features.md#change-runbooks) describes it, and the 3.1.5 section of the changelog lists the changes. A companion tool, like Cable maps: its own screen under Tools in the shared left pane. You create many change runbook documents. Each one opens in its own editor. They are stored in the existing library, next to diagrams and cable maps, and they use the same dashboard items, drag and drop, folders, rename, move, delete, search, and export. There is no separate store and no login.

### Change runbooks

A runbook is a method-of-procedure checklist written so it can be attached in an ITSM platform, for example ServiceNow, for a Change Approval Board review. It covers summary, scope, risk and impact, schedule and window, pre-checks, implementation steps, validation, rollback, and communications.

### Export

A document exports with the standard export function and its types and targets.

## 3.2.0 Equator

Released in v3.2.5. It was not published on its own. [Rack elevations](features.md#rack-elevations) describes it, and the 3.2.0 section of the changelog lists the changes. A companion tool, like Cable maps: its own screen under Tools in the shared left pane. You create many rack elevation documents. Each one opens in its own editor. They are stored in the existing library, next to diagrams and cable maps, and they use the same dashboard items, drag and drop, folders, rename, move, delete, search, and export. There is no separate store and no login. Cable maps already draw a Rack and panel view of a schedule. This tool is the official elevation record.

### Elevations

A document is one data center, or one tenant in a data center. Inside it you define rows, racks, rack units, and devices, including weight and power draw. It also records PDUs and outlets, A and B power feeds, and power totals per rack.

### Export

A document exports with the standard export function and its types and targets.

## 3.2.5 Sextant

Released as v3.2.5. It also ships 3.1.0 Latitude, 3.1.5 Longitude, and 3.2.0 Equator. 3.2.10 is the last release on this line. [Fiber strands and splices](features.md#fiber-strands-and-splices) describes it. This is not a separate tool, and it does not add a document type. It extends cable map documents that are already in the library. It is a polished part of the fiber side of Cable maps, on the cables, endpoints, and nodes already on the map. There is no login.

### Strands

Selecting a fiber cable opens a strands view that fits the Cable maps screen. It shows buffer tubes and strands in the TIA-598 colors, drawn so they stay readable in light and dark themes, plus the strand count, the fiber type, and each strand's status or assignment, such as lit, dark, spare, reserved, or assigned to a circuit or service.

### Splices

A splice closure, and optionally a patch or termination panel, is a node on the map. Opening one shows a strand-to-strand splice table for the fiber cables that enter it, with optional loss.

### Tracing and export

You can follow one strand across splices from end to end on that map. Strand and splice details export with the standard export function and its types and targets, for example a splice report or a splice matrix, beside the exports Cable maps already has.

## 3.5.0 Lodestar

Released as v3.5.0, after 3.2.10. 3.5.1 is the current release on this line. There was no 3.3 or 3.4 release. The minor number moved to 5 because the diagram engine changed. [Upgrading to 3.5.0 Lodestar](upgrading.md#upgrading-to-350-lodestar) has what changes for an existing install. This adds no document type and no login.

### Mermaid 13

NerdGram bundles Mermaid 13 with its ELK, grid, tidy-tree, hand-drawn, and math plugins, in the app, the server, the CLI, and MCP. It still works with no network. The Theme, Look, and Layout menus list Mermaid 13's choices. A file with no theme keeps the Mermaid 12 look. The syntax reference covers all of Mermaid 13.

### Linked data across the tools

Diagrams, cable maps, circuit inventories, rack elevations, IP and VLAN plans, and change runbooks check each other. Linked-data checks warn about IDs, circuits, VLANs, subnets, devices, and management addresses that a linked document does not know. **Where used** lists what links a document and can rewrite tags when an ID changes. **Escalate to change runbook** works from every tool's history. The Config explorer checks a pasted configuration against an IP plan.

### Lenses and automation

**Present this lens** and **Use current lens** take a lens out of the editor. The topology view has the same lens row. `/api/v1`, the CLI, and MCP render a lens and read and edit tags and linked documents.

### Shared folders

Each install on a shared folder records its release. The data folder banner, Settings, and `nerdgram doctor` warn when installs run different releases, and **Who's editing** shows each install's release.

## Later milestones

3.1.0 Latitude through 3.2.5 Sextant are released in v3.2.5. 3.5.0 Lodestar is released in v3.5.0. Later milestones are not chosen yet.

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
