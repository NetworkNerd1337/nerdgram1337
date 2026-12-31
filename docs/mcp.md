# MCP server

An MCP client can list, read, lint, render, create, and update diagrams through NerdGram.

[Back to the documentation index](README.md)

## Contents

- [What it is](#what-it-is)
- [Transports](#transports)
- [Tokens](#tokens)
- [NetClaw](#netclaw)
- [Tools](#tools)
- [Tool documents](#tool-documents)
- [Diagram tags and linked documents](#diagram-tags-and-linked-documents)
- [Resources and prompts](#resources-and-prompts)
- [Use cases](#use-cases)
- [What does not work](#what-does-not-work)
- [Troubleshooting](#troubleshooting)
- [Security](#security)

## What it is

`/mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server on the same port as the app, normally `8787`. It calls the same diagram and tool document services as [`/api/v1`](api.md). It does not keep a second copy of the files, and it does not call the browser routes under `/api`.

Writes go through the same save path as the API. A change keeps a revision, respects an editor lock, and repairs click links on rename and move. A lock blocks save, rename, move, and trash. `nerdgram_baseline` still saves, names, and removes a baseline while another client holds the lock, and it does not change the `.mmd` file. The MCP server does not write a `.mmd` file on its own.

NetClaw is one client. Any MCP client that speaks streamable HTTP, or stdio, can use the same tools.

## Transports

### Streamable HTTP

The app serves streamable HTTP at `/mcp`. That is the current MCP transport. The older SSE transport is not served. Point the client at `http://127.0.0.1:8787/mcp` and send the automation token in `Authorization`.

```bash
netclaw mcp add --transport http nerdgram http://127.0.0.1:8787/mcp \
  --header "Authorization: Bearer ng_your_token"
```

`--header` stores the token in NetClaw's encrypted secrets. It is not written into `netclaw.json`.

### stdio

`nerdgram mcp` speaks MCP on stdin and stdout. It is a proxy to a NerdGram that is already running. When `NERDGRAM_URL` is unset, the URL is `http://127.0.0.1` and the `PORT` environment variable. When `PORT` is unset, it is the port saved in Settings, or `8787`. `--url` overrides that. `NERDGRAM_TOKEN` is required. `--token` overrides it. stdout is the protocol. Do not pass `--json`.

```bash
export NERDGRAM_URL=http://127.0.0.1:8787
export NERDGRAM_TOKEN=ng_your_token
nerdgram mcp
```

NetClaw defaults to stdio:

```bash
netclaw mcp add --transport stdio \
  --env NERDGRAM_URL=http://127.0.0.1:8787 \
  --env NERDGRAM_TOKEN=ng_your_token \
  nerdgram -- nerdgram mcp
```

That example needs a `nerdgram` command on the host. A Docker install can run the command that is already in the container:

```bash
netclaw mcp add --transport stdio nerdgram -- docker exec -i \
  -e NERDGRAM_URL=http://127.0.0.1:8787 \
  -e NERDGRAM_TOKEN=ng_your_token \
  nerdgram1337 nerdgram mcp
```

`NERDGRAM_TOKEN` is passed through to the container. It is visible to local processes in the process list. The HTTP example above stores the token in NetClaw's encrypted secrets instead.

Inside the running container:

```bash
docker exec -i -e NERDGRAM_TOKEN=ng_your_token nerdgram1337 nerdgram mcp
```

The container reaches the app at `http://127.0.0.1:8787`, which is the default.

## Tokens

Create the token on the machine that runs NerdGram. On Node.js, open [http://127.0.0.1:8787/settings#tokens](http://127.0.0.1:8787/settings#tokens). It is shown once. In Docker, the browser arrives from the bridge, so Settings shows this command instead. The token is printed once, in that terminal:

```bash
docker exec nerdgram1337 nerdgram token create --name ci --scope read-write
```

The server stores a SHA-256 hash in `<data>/.meta/api-tokens.json` and does not store the token again for MCP. Revoke and rotate are [Revoke or rotate a token](#6-revoke-or-rotate-a-token).

A **read** token can list, search, get, export, lint, render, read history, and diff. For tool documents it can also list, read, check, export CSV, list templates, draw a rack elevation, trace a cable, and read IP plan use. A **read-write** token can also create, overwrite, rename, move, duplicate, trash, generate, refresh, replace, and save a baseline, and create, replace, import, and retag tool documents. `tools/list` returns only the tools that token can call. A read token that calls a write tool is refused.

Use a read-write token when the client should create and update diagrams. Use a read token when it should only look.

## NetClaw

Run `netclaw init` and choose the Personal posture before you add this server. Personal can see every MCP server. Team and Public start with an empty grant list.

NetClaw may warn that the server exposes N tool(s) not granted to any audience. Personal allows every tool. That warning is expected.

After the server is connected:

```bash
netclaw mcp list
```

`connected` and a tool count means the handshake worked. The same row appears in `netclaw status` as `mcp:nerdgram`.

Personal allows every tool and runs them without asking. To keep create and update free, and to ask before trash or a bulk replace, set tool overrides. The key is `server/tool`:

```json
{
  "Tools": {
    "AudienceProfiles": {
      "Personal": {
        "ApprovalPolicy": {
          "ToolOverrides": {
            "nerdgram/nerdgram_trash": "Approval",
            "nerdgram/nerdgram_replace_apply": "Approval"
          }
        }
      }
    }
  }
}
```

`netclaw mcp permissions` edits the same grants. A key with a colon is ignored. `nerdgram/nerdgram_put` and `nerdgram/nerdgram_document_put` are also marked destructive, so add them to `ToolOverrides` when an overwrite should ask first.

Prompts from this server show up as skills named `mcp__nerdgram__diagram_from_lldp` and `mcp__nerdgram__lint_and_fix`. `netclaw skill list` needs the daemon running to show them.

## Tools

Every tool name starts with `nerdgram_`. A path is a workspace path such as `Sites/Campus.mmd`. It stays inside the data directory. Hidden paths and `.meta` are rejected. Diagram files end in `.mmd`.

Lint with `nerdgram_lint` before `nerdgram_create` or `nerdgram_put`. `content` is Mermaid source. `nerdgram_create` fails when the path exists. `nerdgram_put` overwrites. Pass `expectedHash` from `nerdgram_get`. A hash that does not match is a conflict and the file is left as it was. Omitting `expectedHash` overwrites the current file. The previous text is a revision.

`nerdgram_generate`, `nerdgram_upsert`, and `nerdgram_refresh` take raw data in `data`. That is CSV, JSON, Cisco CDP, LLDP, routing table, ARP and MAC, or network JSON text, not a path on the client's disk. `format` is `csv`, `json`, `cdp`, `lldp`, `route`, `arpmac`, or `network`. `route` is Cisco `show ip route` text. `arpmac` is `show ip arp` or `show arp` plus `show mac address-table`. `hosts` is `ports`, `port-counts`, or `vlan-counts` for `route` and `arpmac`. `view` is `l3`, `l2`, or `layered` and is required for `network`. `layered` draws both layers and writes element tags. `groupBy` `none` is accepted with `layered`.

Any other `groupBy` and `vlan` are not. Generate fails when the path exists. Upsert creates the diagram or updates the generated block and the data file beside it. Notes outside the generated markers stay. Refresh uses the format and view already stored in the diagram. It does not take a new view.

`nerdgram_render` returns JSON in `content` and the same object as `structuredContent`. `format` `svg` is `{format, svg}`. `format` `png` is `{format, path, uri}` plus a resource link. It does not return a base64 image. A PNG is drawn on the diagram theme's own page color, the same as [`/api/v1/render`](api.md#png-page-color), unless `background` sets one. On `/mcp` the file is on the machine running NerdGram. With `nerdgram mcp` the file is on the machine running the command. Render is limited to 30 calls a minute for each token, the same limit as `POST /api/v1/render`. A diagram with [IP labels](features.md#ip-labels), [cable labels](features.md#link-a-diagram-to-a-cable-map), or [circuit labels](features.md#link-a-diagram-to-a-circuit-inventory) on is drawn with them, from the documents it links in the library.

`lens` and `view` on `nerdgram_render` draw one lens or view of a flowchart with layers on, the same as `lens` and `view` on [`/api/v1/render`](api.md#render-a-lens-or-view): the nodes and links outside it are dimmed, a lens draws only its own labels, and the SVG `<desc>` names the view. A lens or view the diagram has nothing tagged for is an error that lists the ones it has. `nerdgram_tags` shows the tags that views come from.

`nerdgram_duplicate` copies to `Name (copy)` when `to` is omitted, then `Name (copy 2)`. `to` is an optional workspace path for the copy. A path that already exists is a conflict and nothing is written.

`nerdgram_replace_preview` writes nothing. `nerdgram_replace_apply` saves each selected diagram, so the previous text is a revision. `nerdgram_trash` moves a diagram, a tool document, or a folder to the trash.

`nerdgram_find_value` looks for one value in every document kind: an address, a prefix, a VLAN, a circuit ID, a serial number, or a device name. An address matches the subnets that hold it, and a prefix matches the subnets and hosts inside it. Each match says where it is and which field holds it, and its `target` names the diagram line, the cable map part, or the tab, row, and field ids. It reads the library on each call and keeps no index.

`nerdgram_list`, `nerdgram_search`, and `nerdgram_history` accept optional `limit` and `cursor`. Omit both and list and history return the full list. Omit both and search returns the same capped list as before, at most 40 hits. Pass `limit` to page every search match. `total` is then the full match count, and `nextCursor` is null on the last page. `limit` is a whole number from 1 to 500. `cursor` is the previous `nextCursor` and requires `limit`. `nerdgram_history` lists revisions. Each one includes `instanceName`, the configured instance name that saved it, or null when none was set. A diagram keeps the last 100 unnamed revisions, and up to 100 named baselines.

| Tool | Token | Annotation |
| --- | --- | --- |
| `nerdgram_list` | read | `readOnlyHint` |
| `nerdgram_find_value` | read | `readOnlyHint` |
| `nerdgram_search` | read | `readOnlyHint` |
| `nerdgram_get` | read | `readOnlyHint` |
| `nerdgram_export` | read | `readOnlyHint` |
| `nerdgram_lint` | read | `readOnlyHint` |
| `nerdgram_render` | read | `readOnlyHint` |
| `nerdgram_history` | read | `readOnlyHint` |
| `nerdgram_diff` | read | `readOnlyHint` |
| `nerdgram_create` | read-write | |
| `nerdgram_put` | read-write | `destructiveHint` |
| `nerdgram_mkdir` | read-write | |
| `nerdgram_rename` | read-write | |
| `nerdgram_move` | read-write | |
| `nerdgram_duplicate` | read-write | |
| `nerdgram_trash` | read-write | `destructiveHint` |
| `nerdgram_generate` | read-write | |
| `nerdgram_upsert` | read-write | |
| `nerdgram_refresh` | read-write | |
| `nerdgram_replace_preview` | read | `readOnlyHint` |
| `nerdgram_replace_apply` | read-write | `destructiveHint` |
| `nerdgram_baseline` | read-write | |
| `nerdgram_documents` | read | `readOnlyHint` |
| `nerdgram_document_get` | read | `readOnlyHint` |
| `nerdgram_document_check` | read | `readOnlyHint` |
| `nerdgram_document_csv` | read | `readOnlyHint` |
| `nerdgram_document_templates` | read | `readOnlyHint` |
| `nerdgram_rack_elevation` | read | `readOnlyHint` |
| `nerdgram_cable_trace` | read | `readOnlyHint` |
| `nerdgram_cablemap_usage` | read | `readOnlyHint` |
| `nerdgram_cablemap_check_neighbors` | read | `readOnlyHint` |
| `nerdgram_circuit_usage` | read | `readOnlyHint` |
| `nerdgram_device_usage` | read | `readOnlyHint` |
| `nerdgram_impact` | read | `readOnlyHint` |
| `nerdgram_impact_runbook` | read-write | |
| `nerdgram_port_usage` | read | `readOnlyHint` |
| `nerdgram_free_ports` | read | `readOnlyHint` |
| `nerdgram_rack_space` | read | `readOnlyHint` |
| `nerdgram_ipplan_usage` | read | `readOnlyHint` |
| `nerdgram_ipplan_next_free` | read | `readOnlyHint` |
| `nerdgram_ipplan_config` | read | `readOnlyHint` |
| `nerdgram_ipplan_check_config` | read | `readOnlyHint` |
| `nerdgram_document_create` | read-write | |
| `nerdgram_document_put` | read-write | `destructiveHint` |
| `nerdgram_document_import` | read-write | |
| `nerdgram_ipplan_retag` | read-write | |
| `nerdgram_cablemap_retag` | read-write | |
| `nerdgram_circuit_retag` | read-write | |
| `nerdgram_device_rename` | read-write | |
| `nerdgram_tags` | read | `readOnlyHint` |
| `nerdgram_inspect` | read | `readOnlyHint` |
| `nerdgram_tags_update` | read-write | `destructiveHint` |
| `nerdgram_link_document` | read-write | |
| `nerdgram_unlink_document` | read-write | `destructiveHint` |

`readOnlyHint` means the tool does not change a diagram or a tool document. `destructiveHint` means a client should be able to ask before it runs. The other write tools are not marked destructive. `idempotentHint` is true on the read tools and on `nerdgram_replace_preview`. Calling those again does not change a diagram. It is false on the write tools. `openWorldHint` is false on every tool. None of them call out to the network.

Exporters, translators, baseline rename or delete, and saved template create or delete are not tools. Use `/api/v1` or the browser for those.

These are the arguments of the diagram tools. A name in **bold** is required. The tool document tools are in [Tool documents](#tool-documents).

| Tool | Arguments | Result |
| --- | --- | --- |
| `nerdgram_list` | `path` (empty is the root), `limit`, `cursor` | `folders` and `files` in that folder, plus `total` and `nextCursor` when paged |
| `nerdgram_find_value` | **`q`**, `kinds` (any of `diagram`, `cablemap`, `circuits`, `runbook`, `racks`, `ipplan`) | `query`, `as` (`address`, `prefix`, `vlan`, or `text`), `documents` with `kind`, `path`, `name`, `matches`, and `more`, and `truncated`. The same body as `GET /api/v1/find` |
| `nerdgram_search` | **`q`**, `names`, `contents` (default true), `regex`, `limit`, `cursor` | `hits` and `truncated`, plus `total` and `nextCursor` when paged |
| `nerdgram_get` | **`path`**, `bakeLabels` | `path`, `name`, `content`, `hash`, `mtimeMs`, and `size`. With `bakeLabels: true`, `content` has the diagram's IP, cable, and circuit labels written in and the label settings removed, and `labels` is `baked`. The file is not changed |
| `nerdgram_export` | `path` (omit for the whole workspace) | `files`: every diagram under the folder, with its source |
| `nerdgram_lint` | `path` or `source`, not both. Omit both to lint the workspace | `diagnostics` for one diagram or tool document. For the workspace, `diagrams`, `unreadable`, `muted`, `checked`, and `relinted`, and the tool documents under `documents` |
| `nerdgram_render` | `path` or `source`, **`format`** (`svg` or `png`), `background` (a hex color), `lens` (`physical`, `switching`, `routing`, `wan`, or `everything`), `view` (`l1`, `l2`, `l3`, `circuits`, `vlan:<id>`, `vrf:<name>`, `site:<name>`, or `subnet:<prefix>`) | `{format, svg}`, or `{format, path, uri}` and a resource link for PNG |
| `nerdgram_history` | **`path`**, `limit`, `cursor` | `revisions`, `retention`, `baselineCap`, and `baselineCount` |
| `nerdgram_diff` | **`path`**, **`from`**, **`to`** (a revision id, a baseline name, or `current`) | `summary`, `counts`, `nodes`, `edges`, `clicks`, `subgraphs`, `text`, and `markdown`. The file is not changed |
| `nerdgram_create` | **`path`**, **`content`** | `path`, `hash`, `mtimeMs`, `size`, and `revisionId` |
| `nerdgram_put` | **`path`**, **`content`**, `expectedHash` | `path`, `hash`, `mtimeMs`, `size`, and `revisionId` |
| `nerdgram_mkdir` | **`path`** | `path` of the new folder |
| `nerdgram_rename` | **`from`**, **`to`**, `updateLinks` (default true) | The new `path`, the diagrams whose links were `updated`, `skippedLocked`, and `dataFiles` |
| `nerdgram_move` | **`from`**, `toFolder` (empty is the root), `updateLinks` (default true) | The new `path`, `updated`, `skippedLocked`, and the `dataFiles` that moved |
| `nerdgram_duplicate` | **`path`**, `to`, `copyData` (required when a sibling data file exists) | The copy's `path`, its `type`, and `dataFiles` |
| `nerdgram_trash` | **`path`**, `deleteData` (required when a sibling data file exists), `confirmLinks` (default true) | `path` and `trashed` |
| `nerdgram_generate` | **`path`**, **`data`**, **`format`**, `view`, `includeDown`, `vlan`, `direction`, `groupBy`, `localDevice`, `lensTags` (CDP and LLDP), `hosts`, `title`, `edgesText`, `storeData` (default true) | `path`, `dataPath`, `mermaid`, `counts`, and `warnings` |
| `nerdgram_upsert` | The same as `nerdgram_generate` | The same as generate, and `created` true or false |
| `nerdgram_refresh` | **`path`**, `data` (omit to reread the stored file), `edgesText` | `path`, `mermaid`, the `diff`, `counts`, `warnings`, `saved`, and the new `hash` |
| `nerdgram_replace_preview` | **`find`**, **`replace`**, `matchCase`, `wholeWord`, `regex`, `includeFrontMatter`, `scope` (`folder`, `recursive`, `paths`) | `files`, each with `path`, `hash`, and `matches`, and `totals` |
| `nerdgram_replace_apply` | The preview arguments and **`files`** (`path`, `hash`, `skipMatchIds`) | `changed`, `skipped`, `errors`, `totals`, and `operationId` |
| `nerdgram_baseline` | **`path`**, `name` (required without `id`), `note`, `id` (an existing revision) | The revision: `id`, `name`, `note`, `namedAt`, and `hash` |

`nerdgram_lint` with neither `path` nor `source` checks every diagram and tool document in the workspace, the same as `GET /api/v1/lint`. A diagram that links an IP plan, cable map, or circuit inventory also gets the [linked-data warnings](features.md#linked-data-checks), whose `ruleId` starts with `linked-`. `nerdgram_generate` and `nerdgram_upsert` do not take `mapping`, `shape`, `split`, or `dataName`. CSV and JSON columns are matched from the headers. Use `/api/v1/generate` for those fields.

There is no undo tool for a replace. Send the `operationId` from `nerdgram_replace_apply` as `id` to `POST /api/v1/replace/undo`, or use **Undo** in the browser.

## Tool documents

Cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans have their own tools. The extension sets the kind: `.cablemap.json`, `.circuits.json`, `.runbook.json`, `.racks.json`, or `.ipplan.json`. The `nerdgram_document_*` tools work out the kind from `path`, so one tool covers all five, and [site packages](features.md#site-packages) (`.site.json`) too. `nerdgram_documents` and `nerdgram_document_templates` take `kind` instead: `cablemaps`, `circuits`, `runbooks`, `racks`, or `ipplans`. `nerdgram_documents` also takes `sites`. Site packages have no templates and no import. A `.mmd` path is refused. Use the diagram tools for those. An IP and VLAN plan `document` includes its `hosts` and its linked `rackElevations`, and `nerdgram_document_check` on a plan runs the host checks against those rack elevations. A cable map `document` can carry `rackElevations` the same way, and `nerdgram_document_check` on it adds the rack and RU warnings. On a circuit inventory, `nerdgram_document_check` also checks the A and Z ends against rack elevations and cable maps. On a rack elevation, `nerdgram_document_check` also checks device management addresses and port VLANs against the plans that link it, and device ports against the cable maps and circuits that name them. See [Hosts](features.md#hosts).

| Tool | Arguments | Result |
| --- | --- | --- |
| `nerdgram_documents` | `kind`, optional `q`, `folder`, `limit`, `cursor` | `documents` with `path`, `name`, counts, and search fields. No contents. |
| `nerdgram_document_get` | `path` | `kind`, `path`, `hash`, and `document` |
| `nerdgram_document_check` | `path` | `warnings`, the same list the editor shows |
| `nerdgram_document_csv` | `path` | `path` and `csv`, the editor's CSV export |
| `nerdgram_document_templates` | `kind` | `templates`, each with `id`, `title`, `description`, `tags`, `summary`, and `source` (`builtin` or `saved`) |
| `nerdgram_rack_elevation` | `path`, optional `face`, `row`, `rack`, `background` | `{path, format, svg}` |
| `nerdgram_cable_trace` | `path`, `cable`, optional `strand` | `steps` through the patch panels, and `warning`. With `strand`, `cable` is a fiber cable's name or row id, and it returns `hops` through every splice, `splices`, `totalLoss`, `lossCount`, and `warning` |
| `nerdgram_cablemap_usage` | `path` | Linked `diagrams` with their tagged `elements`, `ids`: each Cable ID with the diagrams that tag it, and `runbooks`: the change runbooks with a step that targets the map |
| `nerdgram_cablemap_check_neighbors` | `path`, `output` (CDP or LLDP neighbor detail as text, up to 5 MB), optional `localDevice` when the text has no prompt | `protocol`, `devices`, `neighbors`, `matched`, `differences`, `unseen`, `findings` (each with `kind`, `line`, `cable`, `message`, and both ends), `more`, `notes`, and `summary`. The text is not saved or logged. See [the check](features.md#check-a-cable-map-against-cdp-or-lldp-output) |
| `nerdgram_circuit_usage` | `path` | Linked `diagrams` with their tagged `elements`, `ids`: each circuit ID with the diagrams that tag it, and `strands`: the fiber strands in the library's cable maps that carry one of its circuit IDs, each with its `route`, `runs`: the cable runs that carry one, directly or with `via` a strand, and `runbooks`: the change runbooks with a step that targets the inventory |
| `nerdgram_device_usage` | `path`, optional `device` | `devices`: each named device in the rack elevation with its `rack`, `shared`, and the `documents` that use it, each with `count`, `uses`, and `suggested` |
| `nerdgram_impact` | **`kind`** (`device`, `cable`, `fiber`, `circuit`, or `pdu`), **`path`**, **`id`** (name or row id), `also` (up to 19 more `{kind, path, id}` out of service at the same time) | What depends on it: `power` (for a PDU), `devices`, `circuits`, `cabling`, `addresses`, `documents`, `totals`, and `notes`. The same body as `GET /api/v1/impact` |
| `nerdgram_impact_runbook` | **`path`** (new `.runbook.json`), **`items`** (1 to 20 of `{kind, path, id}`) | Creates a change runbook draft from the same report. `{path, hash, steps, totals, notes}`. Fails when the path is taken |
| `nerdgram_port_usage` | `path`, optional `device` | `ports`: each device port with its `rack`, `device`, `name`, and the cable runs and circuits on it in `links`, plus `warnings` |
| `nerdgram_free_ports` | `path`, optional `device`, `rack`, `type`, `speed`, `poe` | `ports` nothing recorded uses, `total`, `checks` (marked Free but in use), and the counts left out in `inUse`, `leftOut`, and `unchecked`, with `notes` |
| `nerdgram_rack_space` | `path`, `height`, optional `face`, `fullDepth`, `power`, `weight`, `supplies`, `row`, `rack` | `gaps` that hold the device, each with its rack, units, `position`, and what is left of power, feeds, weight, and outlets. `left` is null when the limit is not recorded |
| `nerdgram_site` | `path` | The [site page](features.md#site-page) of a site package: `items`, `circuits`, `subnets`, `vlans`, `changes`, `suggestions` with `reasons`, and `unlinked`, the [missing links](features.md#link-the-documents-to-each-other) between its documents. A document included in part gives only its rows of the site |
| `nerdgram_site_export` | `path`, optional `format` (`zip` or `tar.gz`), `originals`, `includeData` | `{format, path, uri, bytes, problems}`. The [archive](features.md#export-a-site-package) is a file in the temp directory of the computer that runs the MCP server. `problems` counts documents that have no copy or were left out |
| `nerdgram_ipplan_usage` | `path` | Linked `diagrams`, `vlans` and `subnets` with the diagrams that tag each one, and `runbooks`: the change runbooks with a step that targets the plan |
| `nerdgram_ipplan_next_free` | `path`, `block`, `length`, optional `vrf`, `count` | `block`, `vrf`, `length`, `prefixes` (each with `prefix`, `firstUsable`, `lastUsable`, `usable`), and `message` when fewer are free |
| `nerdgram_ipplan_config` | `path`, `vendor` (`ios`, `eos`, or `junos`), optional `vrf` (empty string for the global table), `includeDeprecated`, `sections` | `vendor`, `text`, and `notes` about skipped rows. Unknown values are `CHANGE_ME`, and no secret is written |
| `nerdgram_ipplan_check_config` | `path`, `config` (the text, up to 5 MB), optional `format` (`ios`, `nxos`, `eos`, `junos`, or `junos-set`) | `format`, `addresses`, `vlans`, `findings` (each with `kind`, `line`, `message`, `table`, `rowId`), and `summary`. The text is not saved or logged. Remove passwords and keys first, because the agent and its model see what you give them |
| `nerdgram_document_create` | `path`, `document` or `template`, optional `name` | `kind`, `path`, `hash`, `mtimeMs` |
| `nerdgram_document_put` | `path`, `document`, optional `expectedHash` | `kind`, `path`, `hash`, `mtimeMs` |
| `nerdgram_document_import` | `path`, `text`, optional `name`, `format`, `overlapNote`, `force` | `kind`, `path`, `hash`, `mtimeMs`, `ignored`, `warnings` |
| `nerdgram_ipplan_retag` | `path`, `changes` | `updated`, `skippedLocked`, `skippedChanged`, and `skippedInvalid` with `paths` |
| `nerdgram_cablemap_retag` | `path`, `changes` | `updated`, `skippedLocked`, `skippedChanged`, and `skippedInvalid` with `paths` |
| `nerdgram_circuit_retag` | `path`, `changes` | `updated`, `skippedLocked`, `skippedChanged`, and `skippedInvalid` with `paths` |
| `nerdgram_device_rename` | `path`, `changes` | `updated`, `skippedLocked`, `skippedChanged`, `skippedInvalid` |

`nerdgram_document_create` fails when the path exists. With `template`, the copy is named after the file unless `name` is set. `nerdgram_document_put` works like `nerdgram_put`. Pass `expectedHash` from `nerdgram_document_get`. A hash that does not match is a conflict and nothing is written. Omitting it replaces the current file. To change one field, read the document, edit it, and send the whole document back.

`document` is the JSON the editor saves. Read one first to see its shape. Unknown fields are dropped and missing fields get defaults. A save keeps the previous file as a revision, respects an edit lock, and is refused over 8 MB. An IP and VLAN plan with a subnet overlap that has no approval is refused with `code` `overlap`.

To add a document to a site package, put the package back with the path in `links`. The shape is in [Site packages](api.md#site-packages). `nerdgram_site` suggests documents and never adds one. To make the documents in a package check each other, pass pairs from its `unlinked` to `nerdgram_site_link`.

`nerdgram_document_import` reads CSV or tab-separated text with a header row, the same way the editor's Import does. `text` is the table itself, not a file path. `ignored` lists header cells that matched no column. It fails when the path exists unless `force` is true. `format` is for cable maps: `csv` (a cable schedule, the default) or `netbox`. `overlapNote` is for IP and VLAN plans. It approves every overlap in the imported table with that note.

`nerdgram_ipplan_usage` shows which diagrams tag a VLAN or subnet before you change it. After a VLAN ID or prefix changes in the plan, `nerdgram_ipplan_retag` rewrites those tags. Each change is `{"kind":"vlan","from":10,"to":110}` or `{"kind":"subnet","from":"10.20.10.0/24","to":"10.20.110.0/24"}`. A locked diagram, or one that changed during the call, is skipped and listed.

`nerdgram_cablemap_usage` and `nerdgram_circuit_usage` show which diagrams tag a Cable ID or circuit ID. After an ID changes in the document, `nerdgram_cablemap_retag` and `nerdgram_circuit_retag` rewrite the `cable:` or `circuit:` tags in each diagram that links it. Each change is `{"from":"B1-01","to":"B2-01"}`, and the old ID matches with case ignored. A locked diagram, or one that changed during the call, is skipped and listed.

A retag changes linked diagrams and nothing else, unless a change has `paths`. Then it covers only the documents named there, and it can also reach a cable map, for a circuit ID on its runs and strands, or a rack elevation the plan links, for a VLAN on its ports. `nerdgram_circuit_usage` and `nerdgram_ipplan_usage` list those in `documents`. `suggested` is `false`, with a `reason`, when the ID could be another document's.

`nerdgram_device_usage` shows which documents name a rack elevation's devices. `nerdgram_device_rename` renames a device in the rack elevation and in those documents. Each change is `{"from":"core-sw1","to":"core-sw9"}`, with `rack` when more than one rack holds the name. Without `paths` it covers the rack elevation and every document marked `suggested`. With `paths` it covers only those. Notes, node labels, and hostnames are not changed. See [Where a rack device is used](features.md#where-a-rack-device-is-used).

`nerdgram_rename`, `nerdgram_move`, `nerdgram_duplicate`, `nerdgram_trash`, `nerdgram_history`, `nerdgram_diff`, and `nerdgram_baseline` also take a tool document path. A tool document keeps its extension when renamed. Renaming or moving an IP and VLAN plan updates the diagrams that link it. `nerdgram_list`, `nerdgram_search`, `nerdgram_get`, `nerdgram_export`, and the diagram resources still cover diagrams only.

The same routes for scripts are in [Tool documents](api.md#tool-documents).

## Diagram tags and linked documents

These tools read and edit a diagram's `%% nerdgram:tag` lines and the documents it links, with the same edits as the editor's [inspector](features.md#inspector) and Link dialogs. An agent does not need to parse or rewrite the Mermaid source.

| Tool | Arguments | Returns |
| --- | --- | --- |
| `nerdgram_tags` | `path` | `hash`, `layers`, `linked` (`ipPlans`, `cableMaps`, `circuitInventories`, `rackElevations`), and `elements`: each node, then each link, with `ref`, `kind`, `label`, `tags`, and `found` |
| `nerdgram_tags_update` | `path`, `changes`, optional `expectedHash` | `added`, `removed`, the changed `elements`, the new `hash`, and `revisionId`, or `unchanged: true` |
| `nerdgram_inspect` | `path`, `ref` | `tags`, `entries` (each with `kind`, `tag`, `lines`, `known`, and the `path` of the document that defines it), `linked`, and `unavailable` |
| `nerdgram_link_document` | `path`, `document`, optional `expectedHash` | `document`, `source` (the front matter list), `linked`, `hash`, or `unchanged: true` |
| `nerdgram_unlink_document` | `path`, `document`, optional `expectedHash` | `document`, `source`, `linked`, `hash`, or `unchanged: true` |

A node `ref` is its Mermaid id. A link `ref` is `from>to#n`, where `n` counts links between that pair from 0, and `from>to` means `#0`. Read refs from `nerdgram_tags` first. Each change is `{"ref":"core>idf1","add":["cable:B1-07"],"remove":["l2"]}`, and `remove` runs before `add`. A tag has no spaces. A ref the diagram does not draw or tag is refused. `document` ends in `.ipplan.json`, `.cablemap.json`, `.circuits.json`, or `.racks.json`, and linking turns layers on. Unlinking keeps the tags. A write to a diagram open in an editor is refused as locked, and a stale `expectedHash` is a conflict. In both cases nothing is written.

The same routes for scripts are in [Diagram tags and linked documents](api.md#diagram-tags-and-linked-documents).

## Resources and prompts

A saved diagram can be read as the resource `nerdgram://diagram/<path>`. The body is the Mermaid source, `text/plain`. `nerdgram://contract` is JSON with the tool contract version. `resources/list` returns at most 100 resources and `nextCursor` when more remain. The cursor is the last URI of the page.

Prompt names stay without the `nerdgram_` prefix so NetClaw skills stay `mcp__nerdgram__diagram_from_lldp` and `mcp__nerdgram__lint_and_fix`. A read-write token sees both. A read token does not see `diagram_from_lldp`. Its `lint_and_fix` prompt only lints. `diagram_from_lldp` takes `path`, `data`, and an optional `localDevice`, the same names as `nerdgram_upsert`. `text` is an alias for `data`. `local_device` is an alias for `localDevice`. A `path` with a newline or other control character is rejected.

## Sessions

An MCP session stays open for 30 minutes after its last request, then the next request with that id is **404** `not_found`. The client initializes again. A process holds at most 32 sessions. The 33rd initialize is **429** `session_limit`. `NERDGRAM_MCP_IDLE_MS` and `NERDGRAM_MCP_MAX_SESSIONS` override those numbers. Revoking a token closes that token's sessions. `initialize` advertises `resources.listChanged`. The server sends `notifications/resources/list_changed` after create, mkdir, rename, move, duplicate, trash, generate, and upsert. Tools and prompts do not advertise `listChanged`.

## Errors

Three layers:

- Before a session exists, `/mcp` answers HTTP JSON `{error, code}`. **401** `unauthorized`, **400** `invalid` when the session header is missing, **404** `not_found` for an unknown or expired session, **403** `forbidden` for a forbidden origin, **415** `unsupported_media`, **429** `session_limit`.
- A JSON-RPC error is for a bad request. Malformed params are **-32602**. A missing diagram resource is **-32002**. An unknown method is **-32601**.
- A tool that ran and failed is `isError` with JSON text `{error, status, code, ...}`. `status` is an HTTP status. `code` is always set. `errors` and `lock` match the HTTP API. The diagram body from a conflict is left out. A read token that calls a write tool gets `code` `forbidden`. No error text contains the data directory.

## Compatibility and deprecation

Supported protocol versions are `2024-11-05`, `2025-03-26`, `2025-06-18`, and `2025-11-25`. `serverInfo.version` is the app version. The tool contract is `1`, in `nerdgram://contract` and in the server instructions. The 33 tool names and their argument names are that contract.

A breaking change is a renamed or removed tool, a removed or newly required argument, or a removed result field. A new tool, a new optional argument, and a new result field are not breaking. Extra arguments such as `_rationale` are ignored. A deprecated tool keeps its name for one minor release, starts its description with `Deprecated.`, and an alias tool stays registered for that window. Prompt aliases `text` and `local_device` follow that window.

## Client config

Use a synthetic folder and a token you create in Settings. Do not commit the token.

Claude Desktop, `~/Library/Application Support/Claude/claude_desktop_config.json`, stdio:

```json
{
  "mcpServers": {
    "nerdgram": {
      "command": "nerdgram",
      "args": ["mcp"],
      "env": {
        "NERDGRAM_URL": "http://127.0.0.1:8787",
        "NERDGRAM_TOKEN": "ng_example"
      }
    }
  }
}
```

Cursor, `.cursor/mcp.json`, HTTP:

```json
{
  "mcpServers": {
    "nerdgram": {
      "url": "http://127.0.0.1:8787/mcp",
      "headers": { "Authorization": "Bearer ng_example" }
    }
  }
}
```

VS Code, `.vscode/mcp.json`, stdio:

```json
{
  "servers": {
    "nerdgram": {
      "type": "stdio",
      "command": "nerdgram",
      "args": ["mcp"],
      "env": {
        "NERDGRAM_URL": "http://127.0.0.1:8787",
        "NERDGRAM_TOKEN": "ng_example"
      }
    }
  }
}
```

## Use cases

`/mcp` uses the same Host and Origin checks as [`/api/v1`](api.md). The default bind is loopback. A client on another machine works only after the same opt-in you would use for the API. The image tag in [Install](install.md) stays `:latest`.

Every HTTP example below sends the token in a header. Do not put it in the URL.

```json
{
  "mcpServers": {
    "nerdgram": {
      "url": "http://127.0.0.1:8787/mcp",
      "headers": {
        "Authorization": "Bearer ng_your_token"
      }
    }
  }
}
```

Replace the URL and the token for the case you are in. NetClaw's HTTP form is `netclaw mcp add --transport http nerdgram <url> --header "Authorization: Bearer ng_your_token"`.

### 1. MCP client on the same machine

The app is already running on this computer. Leave `HOST` unset. Do not set `NERDGRAM_ALLOWED_HOSTS`.

1. On Node.js, open [http://127.0.0.1:8787/settings#tokens](http://127.0.0.1:8787/settings#tokens) and copy the token. In Docker, run `docker exec nerdgram1337 nerdgram token create --name local --scope read-write` and copy the line it prints.
2. For stdio, point `nerdgram mcp` at loopback:

```bash
export NERDGRAM_URL=http://127.0.0.1:8787
export NERDGRAM_TOKEN=ng_your_token
nerdgram mcp
```

A Docker install can keep the command inside the container. The default URL inside the container is `http://127.0.0.1:8787`:

```bash
docker exec -i -e NERDGRAM_TOKEN=ng_your_token nerdgram1337 nerdgram mcp
```

3. For HTTP from a client on this same machine, use `http://127.0.0.1:8787/mcp` and the Bearer header in the config above. `localhost` is also an allowed Host.

### 2. Node install, MCP client on another LAN device

1. On the NerdGram machine, open Settings on `http://127.0.0.1:8787/settings#tokens` and copy the token. Do this before you open the port. A browser on the other device cannot create the token.
2. Stop NerdGram. Start it again with `HOST=0.0.0.0` (Command Prompt: `set HOST=0.0.0.0` then `npm start`; PowerShell: `$env:HOST = "0.0.0.0"`). The process allows the machine's detected addresses as Host and as Origin. You do not set `NERDGRAM_ALLOWED_HOSTS` for those addresses.
3. Set `NERDGRAM_ALLOWED_HOSTS` only when the client uses a DNS name, or an address this process did not discover. A star, `0.0.0.0`, and `::` in that list are ignored.
4. On the other device, set the client URL to `http://<lan-ip>:8787/mcp` and send `Authorization: Bearer ng_your_token`.

`nerdgram mcp` on the other device is the stdio form of the same call. Set `NERDGRAM_URL=http://<lan-ip>:8787` and `NERDGRAM_TOKEN` there. `--url` and `--token` override those.

With a certificate, use `https://` in both, such as `https://<lan-ip>:8787/mcp`. The certificate has to list that address. When it is signed by your own CA, set `NODE_EXTRA_CA_CERTS` to the CA certificate file on the other device for `nerdgram mcp` and other Node.js clients. When NerdGram made the certificate, use the file from **Download the certificate** under **HTTPS for NerdGram**. See [Clients](https.md#clients).

### 3. Docker install, MCP client on the LAN

The image already sets `HOST=0.0.0.0`. The published image in [Install](install.md) is `ghcr.io/networknerd1337/nerdgram1337:latest`.

1. On the host, create the token. Settings cannot do this, because the browser arrives from the Docker bridge:

```bash
docker exec nerdgram1337 nerdgram token create --name lan --scope read-write
```

2. Publish `<lan-ip>:8787:8787`. Do not publish `8787:8787` or `0.0.0.0:8787`.
3. Set `NERDGRAM_ALLOWED_HOSTS` to that same address. The container does not see the host's interfaces, so a request whose Host is the LAN address is **403** until this is set.
4. On the other device, set the client URL to `http://<lan-ip>:8787/mcp` and send the Bearer header. With [HTTPS in Docker](https.md#docker), the URL starts with `https://`.

Leave `NERDGRAM_CORS_ORIGINS` unset unless the client sends `Origin`. [When a CORS origin is needed](#7-when-a-cors-origin-is-needed) is that case.

### 4. Docker install, host only

Publish `127.0.0.1:8787:8787`, as `compose.yaml` does. Do not set `NERDGRAM_ALLOWED_HOSTS`. Another machine cannot open the port.

1. Create the token with `docker exec nerdgram1337 nerdgram token create --name local --scope read-write`.
2. From this computer, use stdio with `docker exec -i` as in [the same-machine case](#1-mcp-client-on-the-same-machine), or HTTP to `http://127.0.0.1:8787/mcp` with the Bearer header.

The browser on this computer can edit diagrams. It still cannot create the token. The published port is the bridge, not loopback inside the container.

### 5. Read and read-write scopes

`tools/list` returns only the tools that token can call. A read token that calls a write tool is refused. The tool is not in that token's list.

Read tools: `nerdgram_list`, `nerdgram_find_value`, `nerdgram_search`, `nerdgram_get`, `nerdgram_export`, `nerdgram_lint`, `nerdgram_render`, `nerdgram_history`, `nerdgram_diff`, `nerdgram_replace_preview`, `nerdgram_documents`, `nerdgram_document_get`, `nerdgram_document_check`, `nerdgram_document_csv`, `nerdgram_document_templates`, `nerdgram_rack_elevation`, `nerdgram_cable_trace`, `nerdgram_cablemap_usage`, `nerdgram_cablemap_check_neighbors`, `nerdgram_circuit_usage`, `nerdgram_device_usage`, `nerdgram_impact`, `nerdgram_port_usage`, `nerdgram_free_ports`, `nerdgram_rack_space`, `nerdgram_ipplan_usage`, `nerdgram_ipplan_next_free`, `nerdgram_ipplan_config`, `nerdgram_ipplan_check_config`, `nerdgram_tags`, `nerdgram_inspect`, `nerdgram_site`, `nerdgram_site_export`.

Read-write tools, in addition to those: `nerdgram_create`, `nerdgram_put`, `nerdgram_mkdir`, `nerdgram_rename`, `nerdgram_move`, `nerdgram_duplicate`, `nerdgram_trash`, `nerdgram_generate`, `nerdgram_upsert`, `nerdgram_refresh`, `nerdgram_replace_apply`, `nerdgram_baseline`, `nerdgram_document_create`, `nerdgram_document_put`, `nerdgram_document_import`, `nerdgram_ipplan_retag`, `nerdgram_cablemap_retag`, `nerdgram_circuit_retag`, `nerdgram_device_rename`, `nerdgram_tags_update`, `nerdgram_link_document`, `nerdgram_unlink_document`, `nerdgram_site_link`, `nerdgram_impact_runbook`. `nerdgram_replace_preview` is read, matching `POST /api/v1/replace/preview`.

Create a read token with `--scope read`, or choose **Read** on the settings page. Create a read-write token with `--scope read-write`.

### 6. Revoke or rotate a token

Revoking stops that token immediately. It cannot be turned back on. The hash stays in the list until you delete the revoked row. Create a new token before you revoke the one a client is using, then put the new value in the client config.

On Node.js, open Settings on `http://127.0.0.1:8787/settings#tokens` and choose **Revoke**.

In Docker:

```bash
docker exec nerdgram1337 nerdgram token list
docker exec nerdgram1337 nerdgram token revoke <id>
docker exec nerdgram1337 nerdgram token create --name ci --scope read-write
```

`nerdgram token list` prints the id, the scope, the state, the token prefix, and the name. The state is `active` or `revoked`. It does not print the token again.

### 7. When a CORS origin is needed

Set `NERDGRAM_CORS_ORIGINS` when the client sends an `Origin` header that this process would not already allow.

You need it for a Docker LAN browser, including `http://<lan-ip>:8787`, because the container did not discover that address and `NERDGRAM_ALLOWED_HOSTS` does not add an origin. You need it for a DNS name on either install.

You do not need it for curl, NetClaw's HTTP transport, or a typical MCP client. Those send no `Origin`. You do not need it on Node.js for an address the process discovered after `HOST=0.0.0.0`, because that address is already an allowed origin.

`/mcp` checks Origin on GET, POST, and DELETE. A missing Origin is allowed. An Origin the API rejects is **403** with `Forbidden origin`.

### 8. A port other than 8787

The image and a normal Node install use `8787`. On Node.js, save another port in **Settings**, **Address and port**, or set `PORT`. In Docker, set `PORT` and publish the same number. `nerdgram` then uses that port on `127.0.0.1` when `NERDGRAM_URL` is unset. `--url` overrides `NERDGRAM_URL` and `PORT`.

Inside a container whose `PORT` is `8790`:

```bash
docker exec nerdgram1337 nerdgram token create --name ci --scope read-write
```

That command follows `PORT`. From the host, `http://127.0.0.1:8790/mcp`. From another device, `http://<lan-ip>:8790/mcp`. A stdio client on another device uses `--url http://<lan-ip>:8790`.

## What does not work

Token management and GitHub sign-in accept only a TCP connection from the machine that runs NerdGram. The check is the socket address. A `Host: 127.0.0.1` header from another machine does not pass, and a different case or a trailing slash does not skip the route. In Docker, both a browser on the host and a browser on the LAN arrive from the bridge, so Settings cannot create a token or start the device flow. Use `docker exec nerdgram1337 nerdgram token create`. Sign in with `docker exec nerdgram1337 nerdgram sync login --client-id <id>`.

Creating the repository does not take or return a token, so **Create repository and sync** works in that browser after sign-in. `nerdgram sync connect --name <repo>` is the same call from the terminal. Disconnect deletes the saved token, so that stays on `docker exec nerdgram1337 nerdgram sync disconnect`. The steps are also in [Git sync](github-sync.md).

`/mcp` uses plain HTTP until you add a certificate, and then HTTPS only, the same as the rest of this tool port. See [HTTPS](https.md). Do not put it on the public internet either way. A reverse proxy can also handle HTTPS in front of NerdGram and forward to `127.0.0.1:8787`. NerdGram does not take a caller's address from `X-Forwarded-For`, but that header does mark the caller as not local. The Host the proxy sends still has to be allowed.

The older SSE transport is not served. A client that only speaks SSE cannot connect.

`GET /api/sync/status` is readable from the LAN. It does not include the GitHub access token. A remote caller does not receive the device user code. That code is printed by `nerdgram sync login` on the NerdGram machine.

## Troubleshooting

**401.** The `Authorization: Bearer` value is missing, unknown, or revoked. Create a new token on the NerdGram machine and put that value in the client. A read token that calls a write tool is not a 401. That call is refused because the tool is not in the read list.

**403, code `local_only`.** The request hit a token route, the GitHub client ID, the device flow, or disconnect, from another machine. Create the token, run `nerdgram sync login`, or run `nerdgram sync disconnect` on the NerdGram machine, or with `docker exec`. In Docker, the Git sync steps can also work [in the browser](github-sync.md#sign-in-with-a-browser-in-docker). Creating the repository is not this error. Diagram edits through `/api` are not this error.

**403, code `https_required`.** NerdGram has a certificate, and the client still uses `http://`. Change the URL to `https://`. A client on another machine also has to trust the CA. See [Clients](https.md#clients).

**403, `Forbidden host`.** The Host header is not a loopback name, not a discovered address, and not in `NERDGRAM_ALLOWED_HOSTS`. On Docker, set `NERDGRAM_ALLOWED_HOSTS` to the address in the client's URL. On Node.js, `HOST=0.0.0.0` already allows discovered addresses. A browser page with this error is HTML. `/mcp` stays JSON.

**403, `Forbidden origin`.** The client sent an `Origin` that `/api/v1` would reject. This applies to GET `/mcp` as well as POST and DELETE. Add that origin to `NERDGRAM_CORS_ORIGINS`, or use a client that does not send `Origin`. A missing Origin is allowed.

## Security

`/mcp` requires `Authorization: Bearer <token>`. A missing, unknown, or revoked token is **401**. Each client address and token can make 600 requests a minute. Past that, the response is **429** with code `rate_limited`. `NERDGRAM_MCP_LIMIT` and `NERDGRAM_MCP_WINDOW_MS` change that budget. The browser routes under `/api` stay open on the machine and are not a fallback for a failed MCP call. The token does not stop someone who can reach those browser routes. It also does not let another machine create a token. See [Security model](security.md).

Host and Origin are the checks `/api/v1` already uses, on every `/mcp` method, including GET. A missing `Origin` is allowed, which is what curl and NetClaw send. An `Origin` that is present has to be one the API allows. A Host or Origin the API rejects is **403**. The token is not written to the log.

The listen address is unchanged. The host default is `127.0.0.1` and `::1`. Docker still publishes `127.0.0.1:8787:8787` unless you publish a LAN address. Copy-paste install examples stay on `:latest`. MCP stores no new credential. The only secret is the automation token you already created, and only its hash is on disk. The server does not call out.

## See also

- [Automation API](api.md)
- [Install](install.md)
- [Command-line tool](cli.md)
- [Git sync](github-sync.md)
- [Security model](security.md)
- [NetClaw MCP servers](https://netclaw.dev/configuration/mcp-servers/)
