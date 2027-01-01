# Documentation

Guides for installing NerdGram1337, using it, and working on it. These pages ship with a git clone and the Docker image. The Docs button opens this copy in a new tab, and it does not load them from the internet. The npm package does not include the guides.

[Back to the README](../README.md)

## Pages

- [Install](install.md). Run NerdGram with Docker, or with Node.js on the machine.
- [Features](features.md). The dashboard lists folders and diagrams in a tree, with search and grid or list view. Settings on that page includes appearance and [date and time format](features.md#date-and-time-format). A node can open another diagram with [linked diagrams](features.md#linked-diagrams), and a [site package](features.md#site-packages) puts one site's documents on one page.
- [Generate from data](generate-from-data.md). A CSV, JSON, network JSON, routing table, or ARP and MAC paste can build the diagram. Cable maps have their own From data flow in [Features](features.md#cable-maps).
- [Translators](translators.md). A saved export becomes network JSON. The command does not log in.
- [Design exports](exports.md). A diagram and its network JSON can be written as a pyATS testbed, a lab file, or an inventory. Credentials are placeholders.
- [Schema compatibility](schema/README.md). Network JSON stays on schemaVersion 1 when a change only adds optional fields, and moves to 2 when a field's meaning changes.
- [Git sync](github-sync.md). Keep a copy of the library in a repository you own, on GitHub or another Git server. It is off until you connect it.
- [Configuration](configuration.md). Set a variable in the same terminal before `npm run dev` or `npm start`, so the process inherits it.
- [Team use](team-use.md). Git sync to one repository (recommended), several instances on one shared folder, or one instance on a trusted LAN. There are no accounts.
- [Automation API](api.md). `/api/v1` is for scripts, CI, and other tools.
- [MCP server](mcp.md). `/mcp` and `nerdgram mcp` let an MCP client use those tools on this machine, or from another machine on the LAN with the same Host rules as `/api/v1`. The setups are [Use cases](mcp.md#use-cases).
- [Command-line tool](cli.md). `nerdgram` is the command-line client for NerdGram1337.
- [FAQ](faq.md). Short answers to the questions that come up first, with a link to the page that has the detail.
- [Security model](security.md). NerdGram1337 is a local, single-user personal tool. Principles are the short list at the top. How to report a vulnerability is in the [security policy](../SECURITY.md). Actions pins and the owner settings are in that security page.
- [Questions and ideas](https://github.com/NetworkNerd1337/NerdGram1337/discussions). Discussions is where questions and ideas go. Issues stay bugs and features.
- [HTTPS](https.md). Optional. Encrypt the web UI, the API, and MCP with a certificate you supply or one NerdGram makes, and trust the certificates of other servers.
- [Data and backups](data-and-backups.md). Where your library is, and how to keep and restore copies of it.
- [Upgrading](upgrading.md). Stop the app before you replace it.
- [Versioning and releases](releases.md). Releases are semantic versions: `vX.Y.Z`, three numbers with no prerelease suffix. A pull request adds to Unreleased and does not bump the version. Support is in [Supported versions](releases.md#supported-versions).
- [Roadmap](roadmap.md). 3.5.10 Lodestar is the current release, a maintenance release on the 3.5 line. 3.5.0 moved the diagram engine to Mermaid 13. 3.5.9 is the previous release. Future ideas at the end are not committed.
- [Troubleshooting](troubleshooting.md). If the API port is taken, the server exits and prints the listen error.
- [Developing](developing.md). The project folders, the npm scripts, and what CI runs.
- [Acceptance checklist](acceptance.md). What must work in the app, and the browser test for each row.

## Adding documentation

A new feature gets a section in the right page, or a new page when it is a whole topic, and a link from this index. The README only gets a one-line feature bullet and a link, never the reference detail.

A pull request does not bump the version or set a code name. Add the change under `## Unreleased` in `CHANGELOG.md`. The version, the code name, the git tag, npm, and the container image move only at a milestone release. See [Release policy](releases.md#release-policy).

### Page template

Every page starts with an H1 and a one-line summary, then a link back to this index. A page with more than about four sections has a Contents list. Sections are H2. Subsections are H3. The page ends with See also, a list of related pages. This index links back to the README. The other pages link here. Keep the heading marks, code fences, tables, and wording already used in these pages. Do not add front matter or HTML wrappers.

```text
# Title

One sentence that says what the page is.

[Back to the documentation index](README.md)

## Contents

- [Section](#section)

## Section

### Subsection

## See also

- [Related page](related.md)
```

Leave out Contents when the page has fewer than about four sections. See also stays.

### Where a new topic goes

Put the section on the page a reader would open for that topic. Install steps go in [Install](install.md). Something you do in the editor or on the dashboard goes in [Features](features.md). A whole topic, the way [Generate from data](generate-from-data.md) and [Git sync](github-sync.md) are, gets its own page and a line in Pages above. The README feature list gets one line and a link. It does not get the tables, the flags, or the steps.

## See also

- [NerdGram1337](../README.md)
- [License](../LICENSE)
