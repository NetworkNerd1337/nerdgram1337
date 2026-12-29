![NerdGram1337 demo: dashboard and live Mermaid editor](docs/demo.gif)

# NerdGram1337

[![Ko-fi: Support the developer](https://img.shields.io/badge/Ko--fi-Support%20the%20developer-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/networknerd1337)

NerdGram1337 is a local, code-first app for network diagrams in [Mermaid](https://mermaid.js.org/). It is [MIT](LICENSE) licensed, © Ryan Thomas Huff.

You edit a diagram, preview it live, and keep it as a real `.mmd` file on disk. Generate a diagram from CSV, JSON, network JSON, CDP and LLDP, a routing table, or ARP and MAC tables you already have, and keep hand edits outside the generated block. Exports use the diagram theme and background. Export **SVG**, **PNG**, **JPG**, or **PDF**. JPG and PDF are exports from the browser. The API and the CLI render SVG or PNG. Optional Git sync can copy those diagrams to a private repository you own.

There is no account, no hosted service, no AI generation, and no paywall.

The **client** is a React app: the dashboard, the paste page, and the split editor. The **server** is an Express API that reads and writes the files. In development they run side by side. A production build, including the Docker image, serves the built client and the API from one process.

You start with sample diagrams: `Welcome.mmd`, `NetworkMap.mmd`, `Examples/Sequence.mmd`, and a linked pair, `WAN.mmd` and `Sites/Atlanta.mmd`. Anything you create is another file in that same folder. The sidebar is Workspace, then Tools, then Folders. What each tool does is in [Features](docs/features.md). Display fonts are bundled, so the app does not request them from the internet.

![Dashboard listing the sample diagrams](docs/images/dashboard.png)

![Editor open on NetworkMap, with the live preview](docs/images/editor.png)

![Config explorer with a pasted configuration. The map hides the password.](docs/images/config-explorer.png)

The full-quality recording is [screenshots/nerdgram1337_dashboard_editor_demo.mp4](screenshots/nerdgram1337_dashboard_editor_demo.mp4).

## Support the project

NerdGram1337 is free and open source, built and maintained by NetworkNerd1337. If the app is useful to you, a donation on [Ko-fi](https://ko-fi.com/networknerd1337) helps support continued development and feature prioritization. A star on this repository, and an issue when something breaks, really help as well. NerdGram1337 is a gift to the open-source community, and I am committed to keeping it free.

The same page is in the app. **Support** is in the header on the dashboard, the paste page, the editor, and the other screens. It opens Ko-fi in a new tab and is hidden while a diagram is presented. **About** in the top-right header, next to **Support**, and **About NerdGram1337** in the command palette, open a dialog with the running version, the author, help links, the MIT license, and a **Support on Ko-fi** button. Nothing donation-related opens on its own.

## Questions and ideas

Questions and ideas go to [Discussions](https://github.com/NetworkNerd1337/NerdGram1337/discussions). A bug or a feature request uses the forms on the [issue page](https://github.com/NetworkNerd1337/NerdGram1337/issues/new/choose). A vulnerability is reported in private, as [SECURITY.md](SECURITY.md) describes.

## Quick start

Run NerdGram with Docker, or with Node.js on the machine. Docker needs no build and updates with one pull. Node.js is a full install too, and it is how you develop NerdGram. Use one of them at a time. Both want port **8787**.

The full install is in [Install](docs/install.md).

### Docker

The command uses `:latest`, the same tag as [`compose.yaml`](compose.yaml). A cached `:latest` stays put until you pull again. To stay on one release, see [Pin a version](docs/upgrading.md#pin-a-version). How long an older tag stays is in [Supported versions](docs/releases.md#supported-versions).

```bash
docker pull ghcr.io/networknerd1337/nerdgram1337:latest
```

```bash
docker run -d \
  --name nerdgram1337 \
  --restart unless-stopped \
  -p 127.0.0.1:8787:8787 \
  -e NERDGRAM_DATA_DIR=/data \
  -e NERDGRAM_INSTALL=docker \
  -v nerdgram-data:/data \
  ghcr.io/networknerd1337/nerdgram1337:latest
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787) or [http://localhost:8787](http://localhost:8787).

Compose, a local image build, and the rest of the Docker install are in [Install](docs/install.md#docker). A proxy that re-signs HTTPS is [Corporate TLS inspection](docs/troubleshooting.md#corporate-tls-inspection).

### Install the CLI from npm

The package name on npm is `nerdgram1337`. The command it installs is `nerdgram`. Node.js 22 or newer and npm 10 or newer are the same versions [the app uses](docs/install.md#nodejs).

```bash
npm install -g nerdgram1337
```

```bash
npx nerdgram1337 --help
```

`npm install -g` puts `nerdgram` on your `PATH`. `npx` runs the command without a global install. The package is public. Point `NERDGRAM_URL` at the running app. The default is `http://127.0.0.1:8787`, which is right when the app is on the same computer. npm 11 can warn that Puppeteer's postinstall is not covered by `allowScripts`. Chrome still installs. See [Command-line tool](docs/cli.md#install).

The full command list is in [the command-line tool](docs/cli.md).

### Node.js

A full install without Docker, on Linux, macOS or Windows. It needs Node.js 22 or later and npm 10 or later.

**1. Get the code and build.** After you update the code, run the last three lines again.

```bash
git clone https://github.com/NetworkNerd1337/NerdGram1337.git
cd NerdGram1337
npm ci --prefix server
npm ci --prefix client
npm run build
```

**2. Start it.**

```bash
npm start
```

**3. Open [http://127.0.0.1:8787](http://127.0.0.1:8787).** NerdGram runs in the foreground, so leave that terminal open. To stop or restart it, use a second terminal in the same folder.

Stop it:

```bash
npm stop
```

Restart it:

```bash
npm restart
```

Updating, custom settings, and working on the code with `npm run dev` are in [Install](docs/install.md#nodejs).

## Features

The dashboard lists folders and diagrams in a tree, with search and grid or list view.

- **[Preview](docs/features.md#preview).** Drag the preview to pan, and use the wheel to zoom toward the pointer. **Fit** keeps a readable zoom on a very tall or wide diagram.
- **[Editing](docs/features.md#editing).** Opening a diagram takes a lock for that browser tab. A lock from another instance shows the open time with [Date and time format](docs/features.md#date-and-time-format). The server sends that time as an ISO timestamp.
- **[Layered views](docs/features.md#layered-views).** A flowchart can opt in to L1, L2, L3, VLAN, VRF, and site views. The preview dims in place.
- **[Files](docs/features.md#files).** The sidebar is Workspace, then Tools, then Folders. Drag the edge to widen it, and **Move to folder** sits next to Rename and Delete.
- **[Select](docs/features.md#select).** Select folders, diagrams, cable maps, and circuit inventories, then move, tag, or trash them together. **Select all** includes other pages. A toast offers **Undo**, and Ctrl+Z does the same.
- **[Cable maps](docs/features.md#cable-maps).** A `.cablemap.json` schedule with its own views and export. It does not change `.mmd` files.
- **[Fiber strands and splices](docs/features.md#fiber-strands-and-splices).** Fiber cables in a cable map show their tubes and strands in TIA-598 colors, with splice points, splice tables, and a strand trace through every splice.
- **[Circuit inventory](docs/features.md#circuit-inventories).** A `.circuits.json` list of carrier circuits, with sites, demarcs, contracts, and support contacts. It does not change `.mmd` files or cable maps.
- **[Change runbook](docs/features.md#change-runbooks).** A `.runbook.json` method of procedure for one change: the ITSM change record, risk, schedule, test and backout plans, and numbered steps by phase. It exports a Markdown MOP to attach to a change request.
- **[Rack elevation](docs/features.md#rack-elevations).** A `.racks.json` record of racks, devices at their rack units, and A and B power. It draws and exports the racks as you would see them standing in the aisle.
- **[IP and VLAN plan](docs/features.md#ip-and-vlan-plans).** A `.ipplan.json` plan of subnets, VLANs, VRFs, DHCP scopes, and address blocks, with overlap checks and approvals. Diagrams link a plan and tag nodes and links with its VLANs and subnets, and the plan shows where each one is used.
- **[Config explorer](docs/features.md#config-explorer).** Paste a Cisco, Arista EOS, or Junos configuration. The map stays in this browser, and passwords are hidden before they are drawn, copied, or exported.
- **[Who's editing](docs/features.md#whos-editing).** Lists every diagram, cable map, and circuit inventory open in this library, including other instances on a shared folder.
- **[Import](docs/features.md#files).** Lucid CSV or JSON and Visio `.vsdx` become Mermaid diagrams. CSV, JSON, CDP, LLDP, routing tables, ARP and MAC tables, and network JSON open in From data.
- **[Trash and history](docs/features.md#trash-and-history).** Delete moves a diagram or a folder into the trash. Compare stays on screen, and those times follow [Date and time format](docs/features.md#date-and-time-format).
- **[Titles, themes, and notes](docs/features.md#titles-themes-and-notes).** A diagram can start with [Mermaid's YAML front matter](https://mermaid.js.org/config/configuration.html). Cards show the file name, and a different title on a second line.
- **[Style presets](docs/features.md#style-presets).** Save a diagram's theme, colors, and font as a named preset, and copy it onto another diagram or a new one.
- **[Appearance](docs/features.md#appearance).** Light, Dark, or Match system. The choice stays in this browser. It does not change a diagram's theme.
- **[Date and time format](docs/features.md#date-and-time-format).** Browser default, 24-hour, 12-hour, or ISO. The choice stays in this browser and uses its time zone. A lock from another instance shows that open time.
- **[Diagram checks](docs/features.md#diagram-checks).** The code pane checks the diagram while you type. Mute warnings for one diagram from the editor. Errors stay. A link to a subgraph id is not reported as a typo.
- **[Impact](docs/features.md#impact-view).** Choose a device, PDU, cable, or circuit and see what goes with it if it is out of service. For power, that is Loses power, Stays up on the other PDU, or Check when the record can't say. The network side stops at recorded cabling and says so.
- **[Config check](docs/cli.md).** `nerdgram check-config` compares an actual device config — IOS, NX-OS, EOS, Junos — against the IP/VLAN plan and exits 1 on any difference, so CI can fail on it. `check` exits 1 on a warning and `trace` when no cable matches. `impact` prints its report and does not fail the job.
- **[Linked diagrams](docs/features.md#linked-diagrams).** A node opens another diagram in this window. The link is a relative `click` path, and **Links** lists both directions.
- **[Generate from data](docs/generate-from-data.md).** A CSV, JSON, network JSON, CDP, LLDP, Cisco `show ip route`, or ARP and MAC paste can build the diagram. The plan is shown before anything is written.
- **[Translators](docs/translators.md).** `nerdgram convert` turns a saved export into network JSON. It does not log in or call out.
- **[Design exports](docs/exports.md).** **Export** can write a pyATS testbed, a containerlab or CML or GNS3 or EVE-NG lab, or an Ansible or Nornir inventory. Passwords and images are placeholders. NerdGram does not connect.
- **[Thumbnails, find, and shortcuts](docs/features.md#thumbnails-find-and-shortcuts).** Dashboard cards keep a thumbnail of each diagram.
- **[Search](docs/features.md#search).** The sidebar search box matches file names and paths, titles, tags, descriptions, notes, and the visible text in a diagram: node and edge labels, subgraph titles, sequence messages, and similar labels.
- **[Presentation](docs/features.md#presentation).** **Present** shows the diagram on its own, using the theme, look, and layout stored in the file.
- **[Path tracing](docs/features.md#path-tracing).** Pick two nodes in the editor and highlight the path. Routing data is used when the diagram has it.
- **[Share a diagram](docs/features.md#share-a-diagram).** **Share** and **HTML** download one file. It opens in a browser with no network and no editor.
- **[Suggest groups](docs/features.md#suggest-groups).** On a flowchart, **Suggest groups** previews site, tier, zone, or name groups. Nothing is written until you accept.
- **[Dashboard refresh](docs/features.md#dashboard-refresh).** Auto-refresh re-reads the diagram list while the dashboard is open. Off is the default. It does not check for a new release.
- **[Template gallery](docs/features.md#template-gallery).** Templates are grouped by category. **Create as template** saves the open diagram under User created.
- **[Git sync](docs/github-sync.md).** Keep a copy of the library in a Git repository you own, on any Git server. It is off until you connect it.
- **[Backups](docs/data-and-backups.md#scheduled-backups).** Scheduled backups of the library, with a guided restore.
- **[In-app updates](docs/upgrading.md#in-app-updates).** The running version is the **About** button in the top-right header, next to **Support**, and **About NerdGram1337** in the command palette.
- **[New release notice](docs/features.md#new-release-notice).** When this install is behind the latest release, the side pane shows **New release available!** and opens About.
- **[Syntax reference](docs/features.md#syntax-reference).** NerdGram1337 ships a local mirror of the Mermaid diagram syntax docs. **Syntax reference** under Workspace opens it in a new tab.
- **[Topology view](docs/features.md#topology-view).** A CDP, LLDP, MAC, or Routing (L3) diagram can open a 2-D or 3-D view in its own tab. The Mermaid file is not changed.
- **[MCP server](docs/mcp.md).** An MCP client can list, read, lint, render, and update diagrams on this machine or from the LAN. The setups are [Use cases](docs/mcp.md#use-cases).

## Documentation

- **[Documentation index](docs/README.md).** The guides ship with a git clone and the Docker image. The Docs button opens the copy for this version, on this computer, in a new tab. The npm package does not include the guides.
- **[FAQ](docs/faq.md).** Short answers, with a link to the page that has the detail.
- **[Security policy](SECURITY.md).** How to report a vulnerability in private.
- **[Install](docs/install.md).** Run NerdGram with Docker, or with Node.js on the machine.
- **[Features](docs/features.md).** The dashboard lists folders and diagrams in a tree, with search and grid or list view.
- **[Generate from data](docs/generate-from-data.md).** A CSV, JSON, network JSON, CDP, LLDP, Cisco `show ip route`, or ARP and MAC paste can build the diagram. Network JSON can draw Layer 2 and Layer 3 together and tag them for the layer picker.
- **[Translators](docs/translators.md).** A saved export becomes network JSON. The command does not log in.
- **[Design exports](docs/exports.md).** A diagram and its network JSON can be written as a pyATS testbed, a lab file, or an inventory. Credentials are placeholders.
- **[Schema compatibility](docs/schema/README.md).** Network JSON stays on schemaVersion 1 when a change only adds optional fields, and moves to 2 when a field's meaning changes.
- **[Git sync](docs/github-sync.md).** Keep a copy of the library in a Git repository you own, on any Git server. It is off until you connect it.
- **[Configuration](docs/configuration.md).** Set a variable in the same terminal before `npm run dev` or `npm start`, so the process inherits it.
- **[Team use](docs/team-use.md).** Git sync to one repository (recommended), several instances on one shared folder, or one instance on a trusted LAN. There are no accounts.
- **[Automation API](docs/api.md).** `/api/v1` is for scripts, CI, and other tools.
- **[MCP server](docs/mcp.md).** An MCP client can list, read, lint, render, and update diagrams. `/mcp` is streamable HTTP. `nerdgram mcp` is the stdio proxy. Same-machine, Docker, and LAN setups are [Use cases](docs/mcp.md#use-cases).
- **[Command-line tool](docs/cli.md).** `nerdgram` is the command-line client for NerdGram1337.
- **[Security model](docs/security.md).** NerdGram1337 is a local, single-user personal tool.
- **[HTTPS](docs/https.md).** Optional. Encrypt the web UI, the API, and MCP with a certificate you supply, or a self-signed one NerdGram makes. [Trust other servers](docs/https.md#trust-another-server) with private or self-signed certificates.
- **[Data and backups](docs/data-and-backups.md).** Where your library is, and how to keep and restore copies of it.
- **[Upgrading](docs/upgrading.md).** Stop the app before you replace it.
- **[Versioning and releases](docs/releases.md).** Releases are semantic versions: `vX.Y.Z`, three numbers with no prerelease suffix. Which release is supported is in [Supported versions](docs/releases.md#supported-versions).
- **[Roadmap](docs/roadmap.md).** 3.5.7 Lodestar is the current release, a maintenance release on the 3.5 line. 3.5.0 moved the diagram engine to Mermaid 13. 3.5.6 is the previous release. Future ideas at the end are not committed.
- **[Troubleshooting](docs/troubleshooting.md).** If the API port is taken, the server exits and prints the listen error.
- **[Developing](docs/developing.md).** The project folders, the npm scripts, and what CI runs.

## License

MIT © Ryan Thomas Huff
