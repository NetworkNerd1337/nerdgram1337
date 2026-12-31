# FAQ

Short answers to the questions that come up first, with a link to the page that has the detail.

[Back to the documentation index](README.md)

## Contents

- [Where are the docs?](#where-are-the-docs)
- [What is NerdGram?](#what-is-nerdgram)
- [Does my data leave this machine?](#does-my-data-leave-this-machine)
- [Does a pasted configuration leave this browser?](#does-a-pasted-configuration-leave-this-browser)
- [What is a cable map?](#what-is-a-cable-map)
- [Can I use another port or host?](#can-i-use-another-port-or-host)
- [Can I use HTTPS?](#can-i-use-https)
- [How does NerdGram trust another server?](#how-does-nerdgram-trust-another-server)
- [Docker or npm, and how do I upgrade?](#docker-or-npm-and-how-do-i-upgrade)
- [Where are my files stored?](#where-are-my-files-stored)
- [How do I feed it from other tools?](#how-do-i-feed-it-from-other-tools)
- [Why is a lab export disabled?](#why-is-a-lab-export-disabled)
- [Will a refresh overwrite hand edits?](#will-a-refresh-overwrite-hand-edits)
- [How does Git sync work?](#how-does-git-sync-work)
- [Can a team share it?](#can-a-team-share-it)
- [How do I change how times are shown?](#how-do-i-change-how-times-are-shown)
- [How does a node open another diagram?](#how-does-a-node-open-another-diagram)
- [Is there a mobile app?](#is-there-a-mobile-app)
- [Where do I ask a question or report a problem?](#where-do-i-ask-a-question-or-report-a-problem)

## Where are the docs?

They ship with a git clone and the Docker image. The Docs button in the header opens the copy for this version in a new tab. It does not load them from the internet, and there is no separate refresh. The npm package does not include the guides. See [Documentation](README.md).

## What is NerdGram?

NerdGram is a local, code-first app for network diagrams in [Mermaid](https://mermaid.js.org/). You edit a `.mmd` file, preview it, and keep that file. It is not a drawing canvas like draw.io or Visio. The picture comes from the text. See [Features](features.md).

## Does my data leave this machine?

No, unless you turn on Git sync. There is no account and no hosted service. The app does not need the internet to edit, preview, or export. An update check is the call that reaches GitHub, and only when you use it. A configuration pasted into Config explorer stays in this browser. It is not saved, uploaded, or added to a diagram. See [Security model](security.md).

## Does a pasted configuration leave this browser?

No. Config explorer keeps the paste in this browser. It is not written to a diagram, sent to the server, or uploaded.

The map, a copy of the shown lines, and **Export SVG** and **Export HTML** use the masked text. Passwords and keys are replaced with a hidden marker, and the panel says **Secret hidden**. Which commands stay visible is in [Config explorer](features.md#config-explorer).

## What is a cable map?

A cable map is a schedule for a cable plant, stored as a `.cablemap.json` file. It is not a Mermaid diagram, and it does not change `.mmd` files.

**Tools → Cable map** starts it from data or from a grid. The file stays in the library folder, so [Mode A and Mode B](team-use.md) both open it. An open map shows in Who's editing. A map in the trash leaves Recent. See [Cable maps](features.md#cable-maps).

## Can I use another port or host?

Yes. On Node.js, save a port in **Settings**, **Address and port**, or set `PORT`, which wins. In Docker, that card shows the lines to change. Leave `HOST` unset to keep the bind on `127.0.0.1` and `::1`. The Host check still applies: a request whose Host header is not allowed is **403**. The schema `$id` the server returns uses the host and port of that request. The copy in the repository keeps the default port 8787. See [Configuration](configuration.md) and [Security model](security.md).

## Can I use HTTPS?

Yes. It is optional. Add a certificate, its private key, and the CA certificate in Settings, HTTPS. From then on the web UI, the API, and MCP use HTTPS only. Without one, NerdGram uses plain HTTP. If you have no certificate, NerdGram can make a self-signed one, and each browser asks you to accept it. Or it can create a [signing request](https.md#have-an-authority-sign-one) for an authority and install the certificate that comes back. A guide also shows how to make one that devices trust, with macOS, Windows, or Linux. See [HTTPS](https.md).

## How does NerdGram trust another server?

Add its certificate, or the CA that signed it, in Settings, **Servers NerdGram trusts**. This is for a server NerdGram connects to, such as a company Git server with a private or self-signed certificate. It works at once. The CA certificate box under HTTPS for NerdGram is only for NerdGram's own certificate. See [Trust another server](https.md#trust-another-server).

## Docker or npm, and how do I upgrade?

Docker is the install to use when you want the app. npm installs the `nerdgram` command. Node.js from a clone is a full install and is also how you develop. Use one of them at a time.

Upgrade with `npm i -g nerdgram1337@latest`, or pull `ghcr.io/networknerd1337/nerdgram1337:latest`. Which release is supported is in [Supported versions](releases.md#supported-versions). Upgrade steps are in [Install](install.md) and [Upgrading](upgrading.md).

## Where are my files stored?

Diagrams are `.mmd` files in the data directory. By default that is `diagrams/` inside the project. Docker uses the `nerdgram-data` volume. To keep copies, turn on [scheduled backups](data-and-backups.md#scheduled-backups).

## How do I feed it from other tools?

You produce the file. **From data** accepts CSV, JSON, network JSON, and CDP or LLDP text. NerdGram does not call NetBox, LibreNMS, or pyATS, and it does not ship those tools. A script or cron job can POST the JSON you already have. See [Generate from data](generate-from-data.md).

## Why is a lab export disabled?

**Export** lists **Lab and automation** for every installed exporter. The entries are disabled when the open diagram has no sibling `.network.json`. A note under that section says the files are available for diagrams built from network data, and **Generate from data** opens **From data** at `/generate` without discarding unsaved edits. A diagram that has network JSON keeps the entries enabled and hides that note. See [Design exports](exports.md).

## Will a refresh overwrite hand edits?

No. Generated lines sit between `%% nerdgram:generated` and `%% nerdgram:generated end`. Refresh rewrites that block. Notes, the theme, and anything outside the markers stay, including a node you added by hand. See [Generate from data](generate-from-data.md).

## How does Git sync work?

It is off until you connect it. It sends your diagrams, and your tool documents if you include them, to a repository you own, on GitHub or [another Git server](github-sync.md#another-git-server). Changes made there come in when you select **Pull**, or on their own with [automatic pull](github-sync.md#automatic-pull). Tokens, Trash, and history are never sent. See [Git sync](github-sync.md).

## Can a team share it?

Yes. The recommended way is [Git sync](github-sync.md#share-a-repository-with-a-team): everyone runs NerdGram on their own computer and connects to one repository. A shared SMB or NFS folder, or one instance on a trusted LAN, also works. There are no accounts in NerdGram. See [Team use](team-use.md).

## Can I put NerdGram on my desktop, Dock, or phone?

Yes. **Add shortcut** is in Settings, About, and the command palette. It adds a NerdGram1337 icon that opens the address you are using. The default is `http://localhost:8787`, so create the shortcut again after you change the host or port, or turn HTTPS on or off. NerdGram still has to be running. See [Add a shortcut](features.md#add-a-shortcut).

## How do I change how times are shown?

**Date and time format** on Settings is Browser default, 24-hour, 12-hour, or ISO. The choice stays in this browser and uses its time zone.

Browser default follows this browser. The others keep a fixed shape. A lock time from another instance uses that same choice. The server sends the lock time as an ISO timestamp and does not format a clock. See [Date and time format](features.md#date-and-time-format).

## How does a node open another diagram?

**Link to diagram** in Diagram tools, or the same command in the command palette, inserts `click <nodeId> "<path>.mmd"`. The path is relative to the diagram you are editing and stays in this library. The picker says **Diagrams in this library**.

A linked node shows a small link mark. Hovering it names the diagram it opens. Clicking it opens that diagram in this window, and the trail keeps Back and Forward. A link that leaves the library, uses an address, or names a file that is not there shows a quieter mark and a short note.

Links stay in one library so the folder stays portable when it is shared, on one process ([Mode A](team-use.md#mode-a-one-instance-on-the-lan)) or across installs ([Mode B](team-use.md#mode-b-several-instances-on-one-library)). A click cannot open something outside that folder.

**Links** in Diagram tools lists **Links to** and **Linked from**. Diagram health names a missing file and suggests **Link to diagram** or **Repair links**. Renaming or moving asks before those links change, and skips a diagram that is open in an editor. The panel, the finding, and that confirmation follow Light, Dark, and Match system. See [Linked diagrams](features.md#linked-diagrams).

## Is there a mobile app?

Not yet. A narrow window stacks the editor panes and hides the dividers. **Present** fills the window. See [Preview](features.md#preview) and [Presentation](features.md#presentation).

## Where do I ask a question or report a problem?

Questions and ideas go to [Discussions](https://github.com/NetworkNerd1337/NerdGram1337/discussions). A bug or a feature request uses the forms on the issue page. A vulnerability goes through the [security policy](../SECURITY.md), not a public issue.

## See also

- [Install](install.md)
- [Security model](security.md)
- [Generate from data](generate-from-data.md)
- [Design exports](exports.md)
- [Team use](team-use.md)
