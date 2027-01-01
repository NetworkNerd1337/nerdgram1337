# Automation API

`/api/v1` is for scripts, CI, and other tools.

[Back to the documentation index](README.md)

## Contents

- [Tokens](#tokens)
- [Scopes](#scopes)
- [MCP](#mcp)
- [Schemas](#schemas)
- [Status codes](#status-codes)
- [Endpoints](#endpoints)
- [Tool documents](#tool-documents)
- [Site packages](#site-packages)
- [Diagram tags and linked documents](#diagram-tags-and-linked-documents)
- [Generate and refresh](#generate-and-refresh)
- [One call builds the whole diagram](#one-call-builds-the-whole-diagram)

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags. `<data>` is the data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. `<repo>` is the project folder, the git clone or the extracted ZIP.

## Tokens

`/api/v1` is for scripts, CI, and other tools. The browser UI keeps using `/api` and does not send a token.

On Node.js, create a token under **Automation tokens** on the settings page (`/settings`). The new token is shown once, in a highlighted panel with **Copy**. **Done** dismisses it. In Docker, Settings cannot create the token, because the browser arrives from the bridge. Run `docker exec nerdgram1337 nerdgram token create --name <name> --scope read-write` on the host. The token is printed once, in that terminal.

The server stores a SHA-256 hash in `<data>/.meta/api-tokens.json` (mode `0600`) and compares it in constant time. It does not keep the token, and it does not write the token to the log. The list shows when a token was created and last used. Those times follow [Date and time format](features.md#date-and-time-format).

On Node.js, revoke a token on that same page. In Docker, revoke it with `docker exec nerdgram1337 nerdgram token revoke <id>`. A revoked token stops working immediately and cannot be turned back on. **Delete** removes one revoked token from the list. **Clear revoked** removes all of them after you confirm. An active token has to be revoked before it can be deleted. Deleting a revoked token does not make it work again.

## Scopes

A token is `read` or `read-write`.

- **Read** can list, search, fetch source, export, lint, render, preview link repairs, list translators, and convert an export.
- **Read-write** can also create, update, rename, move, duplicate, trash, generate, refresh, apply link repairs, and upsert a converted document.

The same scopes apply to cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans. A read token can list, read, check, export CSV, and list templates. A read-write token can also create, replace, import, trash, and retag.

A read token that tries to write gets **403**. A missing, wrong, or revoked token gets **401**.

## MCP

`/mcp` is the MCP server on this same port. It requires the same bearer token. A missing, unknown, or revoked token is **401**. It does not fall back to `/api`. Streamable HTTP is the transport.

`tools/list` returns the tools that token can call. A read token does not see write tools. Host and Origin checks are the same ones `/api/v1` uses, on every method, including GET. With a loopback bind and no `NERDGRAM_ALLOWED_HOSTS`, that is a loopback Host and either no Origin or a loopback Origin. A Host or Origin the API allows is allowed here too.

Creating a token stays on the machine that runs NerdGram. PNG render from a tool writes a file instead of returning base64. The tool list, both transports, and each setup are in [MCP server](mcp.md#use-cases).

## Schemas

The OpenAPI document is `GET /api/v1/openapi.json`. The network JSON Schema is `GET /api/v1/schema/network.json`. The generic nodes, edges, and links schema is `GET /api/v1/schema/graph.json`. Those three routes do not require a token. Every other `/api/v1` route does.

The repository files keep `$id` `http://127.0.0.1:8787/api/v1/schema/network.json` and `http://127.0.0.1:8787/api/v1/schema/graph.json`. The server rewrites `$id` to the host and port on the request, so a server on port 8816 answers with `http://127.0.0.1:8816/api/v1/schema/network.json` when that is the Host header. On the default port, with Host `127.0.0.1:8787`, the served bytes match the repository file.

Host and Origin checks still apply, to all three and to token routes. A token does not turn them off.

- A `Host` that is not allowed, or a foreign `Origin`, is **403**, and does not receive a schema.
- Every `POST`, `PUT`, and `PATCH` needs `Content-Type: application/json`. A mutation with the wrong type is **415** and `{"error":"Content-Type must be application/json","code":"unsupported_media"}`.
- `DELETE /api/v1/diagrams?path=`, `DELETE /api/v1/diagrams/links?path=&document=`, and the tool document deletes, such as `DELETE /api/v1/runbooks?path=`, do not need that header.

The same header is required on the browser routes under `/api`. See [Security model](security.md#security-model). Full request schemas are in `GET /api/v1/openapi.json`.

## Versioning

`/api/v1` is contract 1. `X-API-Version: 1` is on every `/api/v1` response. OpenAPI `info.version` stays the app version. `info.x-contract-version` is `1`. `Accept-Version` other than `1` or `v1` is **400** `unsupported_version`. Browser routes under `/api` are unversioned and are not this contract. A breaking change to `/api/v1` waits for a new major and is announced in the changelog. Contract 1 stays for the 3.x line.

`GET /api/search` and `GET /api/v1/search` share one pager. The `limit` and `cursor` rules in the list below this one apply to both.

- **With `limit`**, the response pages every match, in a stable order, and adds `nextCursor` and `total`. `total` is the full match count, not the page length. `truncated` is false, because following `nextCursor` reaches every match.
- **With neither `limit` nor `cursor`**, the body has at most 40 hits, `truncated` when more matches exist, and no `nextCursor` or `total` fields.

`nerdgram search` and `nerdgram_search` use that same route. `nerdgram search --all` follows `nextCursor` until the last page.

`limit` and `cursor` are optional on `GET /api/v1/diagrams`, `GET /api/v1/folders`, `GET /api/v1/search`, `GET /api/v1/history`, `GET /api/v1/translators`, and `GET /api/v1/exporters`, and follow the same rules on each:

- `limit` is a whole number from 1 to 500. The paged response adds `nextCursor` (`null` only on the last page) and `total`.
- `cursor` is the previous `nextCursor`, and requires `limit`.
- A bad `limit` or `cursor` is **400** `invalid`.
- Omit both and, except for search, the response is the full list, in the same shape as before. Contract 1 stays valid.

These statuses mean the same thing on every route:

- **400** is a malformed request or content that fails validation. Generate and preview routes return **200** with an `errors` array when the document is well formed enough to answer and still has field errors.
- **404** `not_found` is a missing path. Unknown `/api` paths are JSON **404**.
- **409** is a conflict with existing data.
- **415** `unsupported_media` is a bad content type.
- **422** is not used.

## Status codes

**401** is a missing, unknown, or revoked token, on every route except the OpenAPI document and the two schema routes. **403** is a read token calling a read-write route, a `Host` that is not allowed, or an `Origin` that is not allowed.

**409** is a conflict: the path already exists, a sibling data file needs `copyData` or `deleteData`, `expectedHash` or `expectedMtimeMs` does not match, or a link-repair choice is not in the preview. **415** is a mutation without `Content-Type: application/json`. **423** is an editor lock on a write that changes the diagram or tool document: save, rename, move, trash, and restore. Creating, renaming, and removing a baseline are not locked, and they do not change the `.mmd` file or the tool document.

The JSON `lock` object includes `instanceName`, `hostname`, `acquiredAt`, `heartbeatAt`, and `sameInstance`. `acquiredAt` and `heartbeatAt` are ISO timestamps, and the editor formats `acquiredAt` with [Date and time format](features.md#date-and-time-format). When another instance holds the diagram, `error` names that instance and does not include a clock time, and `nerdgram` prints that same sentence. A lock on this computer still says the diagram is open in another window.

**429** is the render limit, with `Retry-After`. **400** is a rejected body or query. The table below is every route. The purpose is the success response.

The fields are the main query parameters or JSON body.

## Endpoints

The browser editor uses these `/api/cablemaps` routes, and the trash and lock routes after them. Scripts use the token routes in [Tool documents](#tool-documents).

- `GET /api/cablemaps` lists `.cablemap.json` files.
- `GET /api/cablemaps/file` reads one (`path`).
- `PUT /api/cablemaps/file` writes one (`path`, `document`, optional `expectedHash`, optional `force`). The body is compact JSON.

The `PUT` route accepts up to 8 MB, and a larger map is **413** `too_large`. Other JSON routes stay at 5 MB. A new name that already exists is **409** `exists` with `suggestedPath`, and that call does not replace the file. `force` moves the previous file to the trash, then writes. A stale `expectedHash` is **409** `conflict`.

`GET /api/trash` returns `{ items }`. Each item has `id`, `originalPath`, `name`, `type` (`file` or `folder`), `deletedAt`, and `favorites`. A cable map also has `kind: "cablemap"`. A folder may include `itemCount`, the number of `.mmd` and `.cablemap.json` files inside it. Files omit `itemCount`. Older clients can ignore the field. `POST /api/trash/restore` with `{ id }` puts the item back at `originalPath`, creating any missing parent folders. `DELETE /api/trash/item?id=` deletes one item permanently. `POST /api/trash/empty` deletes every item.

`DELETE /api/cablemaps/file` moves one map to the trash. `POST /api/cablemaps/diagram` writes the connection view as a new `.mmd` file and does not replace an existing diagram. These routes do not read or write a `.mmd` file except that last export, which only creates a new one. The same lock routes used by diagrams accept a `.cablemap.json` path, and Who's editing includes those locks.

These routes are used by the settings page, not by `nerdgram`:

- `GET` and `POST /api/host`: the listen address, stored in the instance config and not in the diagram folder.
- `GET` and `POST /api/data-dir`: sets `NERDGRAM_DATA_DIR`. The JSON field is `path`.
- `GET` and `POST /api/instance`: the instance name, at most 32 characters. Blank clears it and the hostname stays the fallback.

A token name is 1 to 40 characters. A style preset name you create or rename is at most 40 characters. A stored or imported name longer than that still loads.

The Storage page uses browser routes too: `GET /api/storage` (add `?fresh=1` to measure again), `GET /api/storage/remote` (the size GitHub reports, or null), `POST /api/storage/previews/clear`, and `POST /api/storage/history/preview` and `/thin` with `keep`, a whole number from 1 to 99.

Style presets are also browser routes, not `/api/v1`: `GET` and `POST /api/style-presets`, `PUT` and `DELETE /api/style-presets/<id>`, and `POST /api/style-presets/import`. `GET /api/fonts` and `GET /api/colors` are read-only lists for the font box and the color swatches. The fields and the file format are in [Style presets](features.md#style-presets). Host and Diagram folder each report `saved` and `running`. The restart notice is shown only while those two differ. `POST /api/host` answers **409** in Docker, where `HOST` stays the bind.

`POST /api/data-dir` answers **400** when the path is not absolute, is not a writable folder, or cannot be created, and **409** when Docker, an external `NERDGRAM_DATA_DIR`, or Git sync makes the field read-only. A relative diagram folder, such as `relative/path`, answers **400** with `An absolute path is required.`

`GET /api/host` and `POST /api/host` use these fields:

- `saved` is the Host setting for the next start. A missing file is shown as `127.0.0.1`.
- `savedHosts` is the bind that setting will use on the next start. A saved `127.0.0.1`, or a missing save, is `127.0.0.1` and `::1`.
- `effectiveHosts` is the bind of the process that is running now. It does not change when you save a new Host. Compare it with `savedHosts` to see whether a restart is still waiting.
- `port` has the same for the port: `saved`, `running`, `envPort` when `PORT` is set, and `restartNotice`.

`POST` takes `host`, `port`, or both, and keeps the saved value of the one you leave out. A port that another program uses answers **409** with code `port_in_use`, unless you also send `allowTaken: true`. In Docker, `POST` answers **409** with code `read_only`.

`source` is how that bind is chosen, and it follows the saved value immediately: `env` when `HOST` is set, `saved` when the saved address is not `127.0.0.1`, and `default` when `HOST` is unset and the saved Host is missing or `127.0.0.1`. Saving `127.0.0.1` reports `source: "default"` because that value is the loopback pair, not a custom address. `running` is the Host value this process started with, and the restart note compares it with `saved`.

- **Names.** A workspace name cannot be only spaces, and it cannot include a drive letter or `:`, `\`, `*`, `?`, `"`, `<`, `>`, or `|`. `  .mmd` and `C:\evil.mmd` are **400**.
- **New folder.** `POST /api/v1/folders` answers **201** when the folder is created, and **409** with code `exists` when it is already there.
- **Move.** `POST /api/v1/diagrams/move` into the folder the item is already in answers **409** with code `same` and `That item is already in this folder.`
- **Generated description.** Renaming or moving a generated diagram updates `nerdgram.description` when that text is still the automatic `Generated from <path>` line. A description you wrote stays as it is.

<!-- v1-route-table -->
| Method | Path | Scope | Purpose | Fields |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/openapi.json` | `public` | Returns this OpenAPI document. No token. | none |
| GET | `/api/v1/schema/network.json` | `public` | Returns the network JSON Schema. Same document as `docs/schema/network.schema.json`, with `$id` set from this request. No token. | none |
| GET | `/api/v1/schema/graph.json` | `public` | Returns the generic nodes, edges, and links JSON Schema, with `$id` set from this request. No token. | none |
| GET | `/api/v1/whoami` | `read` | Returns the current token `name` and `scope`. `nerdgram mcp` uses this. It does not write. | none |
| GET | `/api/v1/diagrams` | `read` | Lists folders and diagrams in one folder. Each diagram has `layers`: true when that flowchart has layered views turned on, and false otherwise. Omit `limit` and `cursor` for the full list. | query `path` (empty is the root), optional `limit`, `cursor` |
| GET | `/api/v1/search` | `read` | Searches diagram names and text. Omit `limit` and `cursor` for the capped list of at most 40 hits. Pass `limit` to page every match. `total` is then the full match count, and `nextCursor` is null on the last page. | query `q` (required), `names`, `contents`, `regex` (`0` or `1`), optional `limit`, `cursor` |
| GET | `/api/v1/impact` | `read` | Lists what depends on a rack device, PDU, cable, fiber cable, or circuit. Repeat `kind`, `path`, and `id`, in the same order, for up to 20 items, which are worked out as one outage. `subjects` is what was found, and `subject` is the first of them. `locations` lists the sites and racks involved. For a PDU, `power` lists the devices it feeds, each with its `supplies` (and their `pdu` when several PDUs are given) and an `outcome` of `down`, `stays`, or `check`, and the rest follows the devices that are `down`. `devices` are the devices that lose a connection, with `lost` and `keeps` (their other recorded cables). `circuits`, `cabling`, `addresses`, and `documents` list the rest, each with a `place` or `uses` and a `target` as in `/api/v1/find`. At most 500 rows each, with full counts in `totals`, and limits on the answer in `notes`. It covers recorded cabling only, not routing or failover. **404** when nothing has that name. **400** `ambiguous` when more than one does. See [Impact view](features.md#impact-view). | query `kind` (`device`, `cable`, `fiber`, `circuit`, or `pdu`), `path` (the document that holds it), and `id` (its name or row id), all required and repeatable |
| POST | `/api/v1/impact/runbook` | `read-write` | Creates a change runbook draft from the same report, for work that takes `items` out of service together. It fills the short description, configuration items, affected services, locations, and analysis, and adds pre-check and validation steps. The rest stays blank. **201** with `path`, `hash`, `steps`, `totals`, and `notes`. **409** `exists` when the path is taken. See [Create a runbook from Impact view](features.md#create-a-runbook-from-impact-view). | JSON `path` (ends in `.runbook.json`) and `items` (1 to 20 of `{kind, path, id}`), both required |
| GET | `/api/v1/find` | `read` | Lists every document that holds one value: diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages. An address matches the subnets that hold it. A prefix matches the subnets and hosts inside it. `VLAN 30`, `vlan:30`, and a bare `30` match VLAN fields. Other text matches with case ignored. Each document lists at most 20 `matches` with `where`, `field`, `value`, `relation`, and an optional `target`, plus a `more` count. `target` is `line` in a diagram, `cable`, `fiberCable`, or `splicePoint` in a cable map, and `view`, `row`, and `field` ids in the other documents. At most 200 documents, with `truncated`. | query `q` (required, 2 to 200 characters), optional `kinds` (comma list of `diagram`, `cablemap`, `circuits`, `runbook`, `racks`, `ipplan`) |
| GET | `/api/v1/diagrams/content` | `read` | Reads one diagram's source and metadata. `labels=bake` returns the source with its labels written in and the label settings removed, and adds `"labels": "baked"`. The file is not changed. | query `path` (required), `labels` (`bake`) |
| POST | `/api/v1/diagrams` | `read-write` | Creates a diagram. **409** when the path already exists. **400** when the text is empty or has no Mermaid diagram type. **201** on success. | body `path`, `content` |
| PUT | `/api/v1/diagrams` | `read-write` | Creates or overwrites a diagram. `expectedHash` and `expectedMtimeMs` return **409** when the file changed. `force` overwrites. **400** when the text is empty or has no Mermaid diagram type. | body `path`, `content`, `force`, `expectedHash`, `expectedMtimeMs` |
| POST | `/api/v1/diagrams/rename` | `read-write` | Renames a diagram, a tool document, or a folder and updates click links. **409** when `updateLinks` is false and another diagram links here. | body `from`, `to`, `updateLinks` (default true) |
| POST | `/api/v1/diagrams/move` | `read-write` | Moves a diagram, a tool document, or a folder, updates click links, and moves a sibling data file. **409** `same` when the item is already in `toFolder`. | body `from`, `toFolder` (empty is the root), `updateLinks` |
| POST | `/api/v1/diagrams/duplicate` | `read-write` | Duplicates a diagram, a tool document, or a folder. **409** with `files` when a sibling data file exists and `copyData` is omitted. **409** when `to` already exists. | body `path`, optional `to`, `copyData` |
| DELETE | `/api/v1/diagrams` | `read-write` | Moves a diagram, a tool document, or a folder to the trash. **200** with `path` and `trashed`. **409** with `files` when a sibling data file exists and `deleteData` is omitted. | query or body `path`; body `confirmLinks` (default true), `deleteData` |
| GET | `/api/v1/diagrams/tags` | `read` | Lists every node, then every link, with its tags, and the documents the diagram links in `linked` (`ipPlans`, `cableMaps`, `circuitInventories`, `rackElevations`). A link `ref` is `from>to#n`. `found` is false for a tagged ref the diagram does not draw. Returns `hash` and `layers`. See [Diagram tags and linked documents](#diagram-tags-and-linked-documents). | query `path` (required) |
| PATCH | `/api/v1/diagrams/tags` | `read-write` | Adds and removes tags on nodes and links, with the same edits as the editor's inspector chips. In each change `remove` runs before `add`. A tag the element already has is skipped, and a tag line left empty is removed. **400** `unknown_ref` when the diagram has no such node or link. **409** `conflict` for a stale `expectedHash`. **423** when an editor holds the lock. Returns `added`, `removed`, the changed `elements`, the new `hash`, and `revisionId`, or `unchanged: true`. | body `path`, `changes` (`ref`, `add`, `remove`, at most 500), `expectedHash` |
| GET | `/api/v1/diagrams/inspect` | `read` | What the editor's inspector shows for one node or link: `tags`, and `entries` for each VLAN, subnet, VRF, cable, circuit, or rack device, with the lines from the first linked document that defines it, its `path`, and `known`. `unavailable` lists linked documents not in the library. **404** `unknown_ref` when the diagram has no such node or link. | query `path`, `ref` |
| POST | `/api/v1/diagrams/links` | `read-write` | Links an IP and VLAN plan, cable map, circuit inventory, or rack elevation, and turns layers on, as the editor's Link dialogs do. The extension picks the front matter list. **404** `document_not_found` when the document is not in the library. **400** for a change runbook or any other file. **409** and **423** as for tags. | body `path`, `document`, `expectedHash` |
| DELETE | `/api/v1/diagrams/links` | `read-write` | Unlinks a document. Its tags stay. Unlinking the last document of a kind also turns that kind's labels off. A document the diagram does not link returns `unchanged: true`. | query or body `path`, `document`; body `expectedHash` |
| GET | `/api/v1/folders` | `read` | Lists folders in one folder. Omit `limit` and `cursor` for the full list. | query `path` (empty is the root), optional `limit`, `cursor` |
| POST | `/api/v1/folders` | `read-write` | Creates a folder. **409** when that folder already exists. **201** on success. | body `path` |
| GET | `/api/v1/export` | `read` | Reads every diagram under a folder. | query `path` |
| GET | `/api/v1/exporters` | `read` | Lists installed design exporters. Each item has `id`, `name`, `extension`, `mimeType`, and `description`. Omit `limit` and `cursor` for the full list. | optional query `limit`, `cursor` |
| POST | `/api/v1/export/{target}` | `read` | Writes a design-export file from network JSON. `{target}` is an exporter id. **404** when it is not installed. **400** when the diagram has no network JSON or the document fails the schema. **413** when the body is over 4 MiB or the document has too many devices or links. The result holds placeholders, not secrets, and the call does not connect anywhere. | body is the document, or `input`, or `path` (a `.mmd` or `.network.json` file); optional `label` (the name used in the file), `mapping` (rows for this target, or a document keyed by exporter id) |
| GET | `/api/v1/link-repairs` | `read` | Previews click-link repairs. Nothing is written. | none |
| POST | `/api/v1/link-repairs` | `read-write` | Previews, or applies when `dryRun` is false and `confirm` is true. **409** when a pair is not in the preview. | body `dryRun` (default true), `confirm`, `lockToken`, `choices` (`from`, `to`) |
| GET | `/api/v1/lint` | `read` | Lints one saved diagram or tool document, or the whole library when `path` is omitted. A file that cannot be read is returned under `unreadable`, and the others are still checked. For a tool document, `path` returns `path`, `kind`, `diagnostics` (`severity`, `message`, `where`, and `target`), and `muted`. The workspace result has the tool documents under `documents`: `checked`, `relinted`, `items`, `unreadable`, and `muted`. The other fields are for diagrams. Warnings are omitted when the file contains `%% nerdgram: warnings=muted`, or when a tool document has `warningsMuted`. Errors stay. The workspace result lists muted paths in `muted`, with no warning text. A workspace pass also returns `relinted` (files parsed this pass), `durationMs`, and `cachedAt`. An unchanged library reports `relinted: 0`. A diagram that links an IP plan, cable map, or circuit inventory also gets the [linked-data warnings](features.md#linked-data-checks), whose `ruleId` starts with `linked-`. | query `path` |
| POST | `/api/v1/lint` | `read` | Lints Mermaid source that is not necessarily saved. Use this to check a paste before writing it. Documents the source links in its front matter are read from the library for the linked-data warnings. | body `source`, `sourcePath`, `diagramPaths`, `rules` |
| GET | `/api/v1/render` | `read` | Renders a saved diagram to SVG or PNG, whole or as one [lens or view](#render-a-lens-or-view). **429** over 30 calls a minute per token. | query `path`, `format` (`svg` or `png`), `background`, `lens`, `view` |
| POST | `/api/v1/render` | `read` | Renders a saved diagram or posted source, whole or as one lens or view. Send `path` or `source`, not both. Same **429** limit. | body `path` or `source`, `format`, `background`, `lens`, `view` |
| POST | `/api/v1/generate/preview` | `read` | Builds a diagram from CSV, JSON, CDP, LLDP, network JSON, a routing table, or ARP and MAC tables and writes nothing. | body `text`, `format` (`csv`, `json`, `cdp`, `lldp`, `network`, `route`, `arpmac`), `view` (`l3`, `l2`, or `layered`, required for network), `includeDown`, `vlan`, `direction` (`TD`, `TB`, `LR`, `RL`, or `BT`), `groupBy` (`platform` or `capability`; network `vrf`, `site`, `role`, or `platform`; `none` with layered), `localDevice`, `lensTags` (CDP and LLDP), `hosts` (`ports`, `port-counts`, or `vlan-counts`), `title`, `description`, `edgesText`, `edgesFormat`, `edgesMapping`, `mapping`, `grouping`, `shape` (`auto`, `links`, `nodes`, `edges`, or `graph`), `sourceFile`, `edgesFile` |
| POST | `/api/v1/generate` | `read-write` | Creates the complete diagram from that same data and stores the data file beside it. **409** when the path exists. **201** on success. This is the create-only call. `split` writes an overview and one child diagram per name in the data's diagram column, as in [Generate from data](generate-from-data.md). | body `text`, `path`, `format` (`csv`, `json`, `cdp`, `lldp`, `network`, `route`, `arpmac`), `view` (`l3`, `l2`, or `layered`, required for network), `includeDown`, `vlan`, `direction` (`TD`, `TB`, `LR`, `RL`, or `BT`), `groupBy` (`platform` or `capability`; network `vrf`, `site`, `role`, or `platform`; `none` with layered), `localDevice`, `lensTags` (CDP and LLDP), `hosts` (`ports`, `port-counts`, or `vlan-counts`), `title`, `description`, `edgesText`, `edgesFormat`, `edgesMapping`, `storeData`, `dataName`, `mapping`, `grouping`, `shape`, `split`, `acceptProposal`, `childName` |
| POST | `/api/v1/generate/upsert` | `read-write` | Creates that diagram, or updates the generated block and the sibling data file when the path already exists. **201** on create, **200** on update. Notes outside the generated markers stay. **409** when the file was not generated from data. | body `text`, `path`, `format` (`csv`, `json`, `cdp`, `lldp`, `network`, `route`, `arpmac`), `view` (`l3`, `l2`, or `layered`, required for network), `includeDown`, `vlan`, `direction` (`TD`, `TB`, `LR`, `RL`, or `BT`), `groupBy` (`platform` or `capability`; network `vrf`, `site`, `role`, or `platform`; `none` with layered), `localDevice`, `lensTags` (CDP and LLDP), `hosts` (`ports`, `port-counts`, or `vlan-counts`), `title`, `description`, `edgesText`, `edgesFormat`, `edgesMapping`, `storeData`, `dataName`, `mapping`, `grouping`, `shape` |
| POST | `/api/v1/generate/refresh` | `read-write` | Replaces the generated block from the data in this call. Network view and options come from the diagram, not from this body. | body `path`, `text`, `edgesText`, `diagramText` (unsaved source; omitted reads the file), `writeData` (also overwrite the stored data files), `save` |
| GET | `/api/v1/translators` | `read` | Lists installed translators. Each item has `id`, `name`, `formatHint`, and `placeholder`. Omit `limit` and `cursor` for the full list. | optional query `limit`, `cursor` |
| POST | `/api/v1/convert/{source}` | `read` | Converts a saved export to canonical network JSON and writes nothing. `{source}` is a translator id from the list. **404** when the id is not installed. **413** when the body is larger than 4 MiB. `path` and `view` upsert the diagram and need a read-write token (**403** for a read token). **201** when that upsert creates the diagram, **200** when it updates one. | body is the export, or `input` / `text` plus `path` and `view` (`l3`, `l2`, or `layered`); with `path`, also `includeDown`, `vlan`, `groupBy`, `direction`, `title`, `storeData`, `dataName` |
| GET | `/api/v1/history` | `read` | Lists revisions for one diagram or tool document, including baseline name, note, and `instanceName` (null when none was set). The last 100 unnamed revisions are kept, plus up to 100 named baselines. Omit `limit` and `cursor` for that full list. | query `path`, optional `limit`, `cursor` |
| GET | `/api/v1/history/diff` | `read` | Diffs two revisions, or a revision and the current file, for a diagram or a tool document. The file is not modified. | query `path`, `from`, `to` (id, baseline name, or `current`) |
| POST | `/api/v1/history/baseline` | `read-write` | Names a revision, or saves the current diagram or tool document as a named baseline. **201** on success. | body `path`, `name`, `id`, `note` |
| PATCH | `/api/v1/history/baseline` | `read-write` | Renames a baseline or changes its note. An empty `note` clears it. | body `path`, `id`, `name`, `note` |
| DELETE | `/api/v1/history/baseline` | `read-write` | Removes a baseline name. The revision stays, and the 100-revision limit applies to it again. | body `path`, `id` |
| POST | `/api/v1/replace/preview` | `read` | Previews a find and replace. Nothing is written. | body `find`, `replace`, `matchCase`, `wholeWord`, `regex`, `includeFrontMatter`, `scope` |
| POST | `/api/v1/replace/apply` | `read-write` | Applies a previewed replace. Each saved diagram becomes a revision first. | body `find`, `replace`, `matchCase`, `wholeWord`, `regex`, `includeFrontMatter`, `files` (`path`, `hash`, `skipMatchIds`) |
| POST | `/api/v1/replace/undo` | `read-write` | Undoes one replace. Files edited since that replace are skipped. | body `id` |
| GET | `/api/v1/cablemaps` | `read` | Lists every cable map with `kind`, `path`, `name`, counts, and search fields, without the preview picture. `q` keeps documents whose fields contain that text. `folder` keeps that folder and its subfolders. Omit `limit` and `cursor` for the full list. | query `q`, `folder`, optional `limit`, `cursor` |
| GET | `/api/v1/cablemaps/content` | `read` | Reads one cable map: `kind`, `path`, `hash`, and the normalized `document`. **400** when the path does not end in `.cablemap.json`. | query `path` (required) |
| POST | `/api/v1/cablemaps` | `read-write` | Creates a cable map from `document`, or from a `template` id. A template copy is named after the file unless `name` is set. **409** `exists` when the path is taken. **404** for an unknown template. **201** on success. | body `path`, `document` or `template`, `name` |
| PUT | `/api/v1/cablemaps` | `read-write` | Creates or replaces a cable map. Replacing needs `expectedHash` from the content route, or `force`. A stale hash is **409** `conflict`. An existing file with neither is **409** `exists`. The previous file is kept as a revision. | body `path`, `document`, `expectedHash`, `force` |
| DELETE | `/api/v1/cablemaps` | `read-write` | Moves a cable map to the trash. **200** with `path`, `trashed`, and `trashId`. | query or body `path` |
| GET | `/api/v1/cablemaps/check` | `read` | Returns the warnings the editor shows, in `warnings`, with a circuit that no circuit inventory lists. An empty list means nothing to fix. | query `path` (required) |
| GET | `/api/v1/cablemaps/csv` | `read` | Returns the editor's CSV export as `text/csv`. The import route reads it back. | query `path` (required) |
| POST | `/api/v1/cablemaps/import` | `read-write` | Creates a cable map from CSV or tab-separated text with a header row, using the editor's importer. `ignored` lists header cells that matched no column. **409** `exists` unless `force` is true. **201** on success. | body `path`, `text`, `name`, `force`, `format` (`csv` or `netbox`) |
| GET | `/api/v1/cablemaps/templates` | `read` | Lists built-in and saved cable map templates. Each has `id`, `title`, `description`, `tags`, `summary`, and `source` (`builtin` or `saved`). | optional query `limit`, `cursor` |
| GET | `/api/v1/cablemaps/trace` | `read` | Follows one cable or port through the patch panels. `steps` lists each hop. `warning` explains a trace that stops early. With `strand`, it follows that strand of a fiber cable through every splice instead, and returns `cable`, `cableId`, `strand`, `hops` (each an `end`, `strand`, or `splice`, from the A end to the Z end), `splices`, `totalLoss` in dB (`null` when no splice has a loss), `lossCount`, and `warning`. A strand trace is **404** for an unknown fiber cable, and **400** for a strand the cable does not have or a name two cables share (`ambiguous`: send the row id). | query `path`, `cable` (a cable ID, run id, or end text; with `strand`, a fiber cable's name or row id), optional `strand` |
| GET | `/api/v1/cablemaps/usage` | `read` | Lists the diagrams that link the cable map in `nerdgram.cableMaps`, and for each Cable ID, a fiber trunk label included, the diagrams and elements whose `cable:` tags name it. Tags match with case ignored. `ids` keys use the map's spelling. `runbooks` lists the change runbooks with a step whose Target or CI names the document, with each step's number, label, and task. | query `path` |
| POST | `/api/v1/cablemaps/check-neighbors` | `read` | [Compares CDP or LLDP output with the cable map](features.md#check-a-cable-map-against-cdp-or-lldp-output). Returns the `protocol` read, the `devices` it came from, how many `neighbors` were read and `matched`, `differences`, `unseen`, `findings` (each with `kind`, `line`, `device`, `port`, `neighbor`, `neighborPort`, `cable`, `path`, and `message`), `more` past the first 500, `notes`, and a `summary`. `differences` leaves out the kinds `unnamed` and `unseen`. The text is not saved or logged, and an error does not repeat it. **400** `local_device` when nothing names the device. **400** `unsupported` when the text is not CDP or LLDP detail. **413** over 5 MB. Does not change the map. | JSON `path`, `output`, optional `localDevice` |
| POST | `/api/v1/cablemaps/retag` | `read-write` | Rewrites `cable:` tags in every diagram that links the map, after a Cable ID changed. The old ID matches with case ignored. With `paths`, a change covers only those diagrams. A locked diagram, or one that changed during the call, is skipped and listed. Each saved diagram keeps a revision. | body `path`, `changes` (`from`, `to`, optional `paths`, at most 500) |
| GET | `/api/v1/circuits` | `read` | Lists every circuit inventory with `kind`, `path`, `name`, counts, and search fields, without the preview picture. `q` keeps documents whose fields contain that text. `folder` keeps that folder and its subfolders. Omit `limit` and `cursor` for the full list. | query `q`, `folder`, optional `limit`, `cursor` |
| GET | `/api/v1/circuits/content` | `read` | Reads one circuit inventory: `kind`, `path`, `hash`, and the normalized `document`. **400** when the path does not end in `.circuits.json`. | query `path` (required) |
| POST | `/api/v1/circuits` | `read-write` | Creates a circuit inventory from `document`, or from a `template` id. A template copy is named after the file unless `name` is set. **409** `exists` when the path is taken. **404** for an unknown template. **201** on success. | body `path`, `document` or `template`, `name` |
| PUT | `/api/v1/circuits` | `read-write` | Creates or replaces a circuit inventory. Replacing needs `expectedHash` from the content route, or `force`. A stale hash is **409** `conflict`. An existing file with neither is **409** `exists`. The previous file is kept as a revision. | body `path`, `document`, `expectedHash`, `force` |
| DELETE | `/api/v1/circuits` | `read-write` | Moves a circuit inventory to the trash. **200** with `path`, `trashed`, and `trashId`. | query or body `path` |
| GET | `/api/v1/circuits/check` | `read` | Returns the warnings the editor shows, in `warnings`. An empty list means nothing to fix. | query `path` (required) |
| GET | `/api/v1/circuits/csv` | `read` | Returns the editor's CSV export as `text/csv`. The import route reads it back. | query `path` (required) |
| POST | `/api/v1/circuits/import` | `read-write` | Creates a circuit inventory from CSV or tab-separated text with a header row, using the editor's importer. `ignored` lists header cells that matched no column. **409** `exists` unless `force` is true. **201** on success. | body `path`, `text`, `name`, `force` |
| GET | `/api/v1/circuits/templates` | `read` | Lists built-in and saved circuit inventory templates. Each has `id`, `title`, `description`, `tags`, `summary`, and `source` (`builtin` or `saved`). | optional query `limit`, `cursor` |
| GET | `/api/v1/circuits/usage` | `read` | Lists the diagrams that link the circuit inventory in `nerdgram.circuitInventories`, and for each circuit ID the diagrams and elements whose `circuit:` tags name it. Tags match with case ignored. `strands` lists the fiber strands in the library's cable maps whose Circuit is one of its IDs, each with a `route`: `from`, `to`, the `splices` between them, and `totalLoss` in dB or `null`. `runs` lists the cable runs whose Circuit is one of its IDs, with the Cable ID, the `from` and `to` ends, and status. A run with a blank Circuit that is patched to such a strand is listed with `via`: the fiber cable and strand. `runbooks` lists the change runbooks with a step whose Target or CI names the document, with each step's number, label, and task. | query `path` |
| POST | `/api/v1/circuits/retag` | `read-write` | Rewrites `circuit:` tags in every diagram that links the inventory, after a circuit ID changed. The old ID matches with case ignored. With `paths`, a change covers only those documents, and a cable map named there has the ID changed on its runs and strands. A locked document, or one that changed during the call, is skipped and listed. Each saved document keeps a revision. | body `path`, `changes` (`from`, `to`, optional `paths`, at most 500) |
| GET | `/api/v1/runbooks` | `read` | Lists every change runbook with `kind`, `path`, `name`, counts, and search fields, without the preview picture. `q` keeps documents whose fields contain that text. `folder` keeps that folder and its subfolders. Omit `limit` and `cursor` for the full list. | query `q`, `folder`, optional `limit`, `cursor` |
| GET | `/api/v1/runbooks/content` | `read` | Reads one change runbook: `kind`, `path`, `hash`, and the normalized `document`. **400** when the path does not end in `.runbook.json`. | query `path` (required) |
| POST | `/api/v1/runbooks` | `read-write` | Creates a change runbook from `document`, or from a `template` id. A template copy is named after the file unless `name` is set. **409** `exists` when the path is taken. **404** for an unknown template. **201** on success. | body `path`, `document` or `template`, `name` |
| PUT | `/api/v1/runbooks` | `read-write` | Creates or replaces a change runbook. Replacing needs `expectedHash` from the content route, or `force`. A stale hash is **409** `conflict`. An existing file with neither is **409** `exists`. The previous file is kept as a revision. | body `path`, `document`, `expectedHash`, `force` |
| DELETE | `/api/v1/runbooks` | `read-write` | Moves a change runbook to the trash. **200** with `path`, `trashed`, and `trashId`. | query or body `path` |
| GET | `/api/v1/runbooks/check` | `read` | Returns the warnings the editor shows, in `warnings`. An empty list means nothing to fix. | query `path` (required) |
| GET | `/api/v1/runbooks/csv` | `read` | Returns the editor's CSV export as `text/csv`. The import route reads it back. | query `path` (required) |
| POST | `/api/v1/runbooks/import` | `read-write` | Creates a change runbook from CSV or tab-separated text with a header row, using the editor's importer. `ignored` lists header cells that matched no column. **409** `exists` unless `force` is true. **201** on success. | body `path`, `text`, `name`, `force` |
| GET | `/api/v1/runbooks/templates` | `read` | Lists built-in and saved change runbook templates. Each has `id`, `title`, `description`, `tags`, `summary`, and `source` (`builtin` or `saved`). | optional query `limit`, `cursor` |
| GET | `/api/v1/racks` | `read` | Lists every rack elevation with `kind`, `path`, `name`, counts, and search fields, without the preview picture. `q` keeps documents whose fields contain that text. `folder` keeps that folder and its subfolders. Omit `limit` and `cursor` for the full list. | query `q`, `folder`, optional `limit`, `cursor` |
| GET | `/api/v1/racks/content` | `read` | Reads one rack elevation: `kind`, `path`, `hash`, and the normalized `document`. **400** when the path does not end in `.racks.json`. | query `path` (required) |
| POST | `/api/v1/racks` | `read-write` | Creates a rack elevation from `document`, or from a `template` id. A template copy is named after the file unless `name` is set. **409** `exists` when the path is taken. **404** for an unknown template. **201** on success. | body `path`, `document` or `template`, `name` |
| PUT | `/api/v1/racks` | `read-write` | Creates or replaces a rack elevation. Replacing needs `expectedHash` from the content route, or `force`. A stale hash is **409** `conflict`. An existing file with neither is **409** `exists`. The previous file is kept as a revision. | body `path`, `document`, `expectedHash`, `force` |
| DELETE | `/api/v1/racks` | `read-write` | Moves a rack elevation to the trash. **200** with `path`, `trashed`, and `trashId`. | query or body `path` |
| GET | `/api/v1/racks/check` | `read` | Returns the warnings the editor shows, in `warnings`. Device management addresses are checked against the IP and VLAN plans that link the rack elevation. An empty list means nothing to fix. | query `path` (required) |
| GET | `/api/v1/racks/csv` | `read` | Returns the editor's CSV export as `text/csv`. The import route reads it back. | query `path` (required) |
| POST | `/api/v1/racks/import` | `read-write` | Creates a rack elevation from CSV or tab-separated text with a header row, using the editor's importer. `ignored` lists header cells that matched no column. **409** `exists` unless `force` is true. **201** on success. | body `path`, `text`, `name`, `force` |
| GET | `/api/v1/racks/templates` | `read` | Lists built-in and saved rack elevation templates. Each has `id`, `title`, `description`, `tags`, `summary`, and `source` (`builtin` or `saved`). | optional query `limit`, `cursor` |
| GET | `/api/v1/racks/elevation` | `read` | Returns the rack elevation picture as `image/svg+xml`, the same drawing the editor exports. The response sends `Content-Security-Policy: default-src 'none'`, so the picture runs no script when opened in a browser. | query `path`, `face` (`front`, the default, `rear`, or `both`), `row` (a row name), `rack` (a rack id), `background` (`#rgb`, `#rgba`, `#rrggbb`, or `#rrggbbaa`) |
| GET | `/api/v1/racks/ports` | `read` | Lists each device port in the rack elevation, in `ports`, with `portId`, `rack`, `device`, `name`, and `links`. Each link is a cable run or circuit that names the port: `kind`, `path`, `name`, `where`, `far` (the other end), and a `target` as in `/api/v1/find`. `warnings` has a `message` and a `link` for each port a document uses that the device does not list, each port with more than one cable, and each port marked Free that is in use. A link has `retired` when it is an abandoned run or a disconnected circuit. **404** when `device` names no device. See [Device ports](features.md#device-ports). | query `path` (required), `device` |
| GET | `/api/v1/racks/free-ports` | `read` | Device ports whose status is Free or blank with no cable in use and no active circuit, in `ports` (at most 500, `total` counts them all). `checks` lists ports marked Free that something is on, each with its `link`. `inUse`, `leftOut` (a count for each other status), and `unchecked` count the rest, and `notes` says the same in words. **404** when `device` or `rack` names nothing. Does not reserve a port. See [Find a free port](features.md#find-a-free-port). | query `path` (required), `device`, `rack`, `type`, `speed`, `poe` |
| GET | `/api/v1/racks/space` | `read` | Gaps that hold a device, best fit first and racks over a limit last, in `gaps` (at most 200, `total` counts them all). Each has `rack`, `row`, `first` and `last` in the rack's numbering, `units`, `position` for the device's Position (U), and `power`, `feeds`, `weight`, and `outlets` with `left` after the device is added and `over`. `left` is null when the limit is not recorded. `over` lists the limits passed, and `unplaced` the devices with no readable position. **400** for a height outside 1 to 60. Adds nothing. See [Find rack space](features.md#find-rack-space). | query `path` and `height` (required), `face` (`front` or `rear`), `fullDepth` (`true`), `power` in watts, `weight` in the document's unit, `supplies`, `row`, `rack` |
| GET | `/api/v1/racks/usage` | `read` | Lists each named device in the rack elevation, in `devices`, with `deviceId`, `name`, `rack`, `shared` (another rack holds a device with the same name), and `documents`. Each document has `kind`, `path`, `name`, `count`, the first 20 `uses` (`where`, `field`, and a `target` as in `/api/v1/find`), and `suggested`. The name matches with case ignored. `suggested` is `false` when the name could mean another device, or a runbook has an outcome. **404** when `device` names no device. See [Where a rack device is used](features.md#where-a-rack-device-is-used). | query `path` (required), `device` |
| POST | `/api/v1/racks/rename-devices` | `read-write` | Renames devices in the rack elevation, then in the documents that use them. Returns `updated`, `skippedLocked`, `skippedChanged`, and `skippedInvalid`. When the rack elevation cannot be saved, nothing is changed. **400** `ambiguous` when more than one rack holds the name and `rack` is missing. **404** when the rack elevation has no such device. Each saved document keeps a revision. | body `path`, `changes` (`from`, `to`, optional `rack` and `paths`, at most 500) |
| GET | `/api/v1/ipplans` | `read` | Lists every IP and VLAN plan with `kind`, `path`, `name`, counts, and search fields, without the preview picture. `q` keeps documents whose fields contain that text. `folder` keeps that folder and its subfolders. Omit `limit` and `cursor` for the full list. | query `q`, `folder`, optional `limit`, `cursor` |
| GET | `/api/v1/ipplans/content` | `read` | Reads one IP and VLAN plan: `kind`, `path`, `hash`, and the normalized `document`. **400** when the path does not end in `.ipplan.json`. | query `path` (required) |
| POST | `/api/v1/ipplans` | `read-write` | Creates an IP and VLAN plan from `document`, or from a `template` id. A template copy is named after the file unless `name` is set. **409** `exists` when the path is taken. **404** for an unknown template. **201** on success. An unapproved subnet overlap is **400** `overlap`. | body `path`, `document` or `template`, `name` |
| PUT | `/api/v1/ipplans` | `read-write` | Creates or replaces an IP and VLAN plan. Replacing needs `expectedHash` from the content route, or `force`. A stale hash is **409** `conflict`. An existing file with neither is **409** `exists`. The previous file is kept as a revision. An unapproved subnet overlap is **400** `overlap`. | body `path`, `document`, `expectedHash`, `force` |
| DELETE | `/api/v1/ipplans` | `read-write` | Moves an IP and VLAN plan to the trash. **200** with `path`, `trashed`, and `trashId`. | query or body `path` |
| GET | `/api/v1/ipplans/check` | `read` | Returns the warnings the editor shows, in `warnings`, host checks included. The host device and management address checks read the rack elevations the plan links in `rackElevations`. An empty list means nothing to fix. | query `path` (required) |
| GET | `/api/v1/ipplans/csv` | `read` | Returns the editor's CSV export as `text/csv`. The import route reads it back. | query `path` (required) |
| POST | `/api/v1/ipplans/import` | `read-write` | Creates an IP and VLAN plan from CSV or tab-separated text with a header row, using the editor's importer. `ignored` lists header cells that matched no column. **409** `exists` unless `force` is true. **201** on success. An unapproved subnet overlap is **400** `overlap`. | body `path`, `text`, `name`, `force`, `overlapNote` |
| GET | `/api/v1/ipplans/templates` | `read` | Lists built-in and saved IP and VLAN plan templates. Each has `id`, `title`, `description`, `tags`, `summary`, and `source` (`builtin` or `saved`). | optional query `limit`, `cursor` |
| GET | `/api/v1/ipplans/usage` | `read` | Lists the diagrams that link the plan, and for each VLAN ID and subnet the diagrams that tag it. `runbooks` lists the change runbooks with a step whose Target or CI names the document, with each step's number, label, and task. | query `path` |
| GET | `/api/v1/ipplans/next-free` | `read` | The lowest free prefixes of a size inside a block, in one VRF. Every subnet of the plan in that VRF counts as taken, so a result never overlaps one. **400** when the block does not parse or is smaller than the size. Does not write the plan. | query `path`, `block`, `length` (`24` or `/24`), optional `vrf` (omit for the global table), `count` (1 to 64) |
| GET | `/api/v1/ipplans/config` | `read` | [Config snippets](features.md#config-snippets): VLAN, gateway interface, and DHCP relay config for Cisco IOS or IOS XE, Arista EOS, or Junos. Returns `vendor`, `text`, and `notes` about skipped rows. No secret is written, and unknown values are `CHANGE_ME`. **400** for an unknown vendor or section. Does not write the plan. | query `path`, `vendor` (`ios`, `eos`, or `junos`), optional `vrf` (present keeps one VRF, blank keeps the global table), `includeDeprecated` (`true`), `sections` (comma-separated `vlans`, `interfaces`, `dhcp`) |
| POST | `/api/v1/ipplans/check-config` | `read` | [Check against an IP plan](features.md#check-against-an-ip-plan) for configuration text. Returns the `format` used, how many `addresses` and `vlans` it read, `findings` (each with `kind`, `line`, `message`, `table`, and `rowId`), and a `summary`. The text is not saved or logged, and an error does not repeat it. **400** `unsupported` when the format is not recognized. **413** over 5 MB. Does not write the plan. | JSON `path`, `config`, optional `format` (`ios`, `nxos`, `eos`, `junos`, or `junos-set`) |
| POST | `/api/v1/ipplans/retag` | `read-write` | Rewrites VLAN and subnet tags in every diagram that links the plan, after a VLAN ID or prefix changed. With `paths`, a change covers only those documents, and a linked rack elevation named there has the VLAN changed on its ports. A locked document, or one that changed during the call, is skipped and listed. Each saved document keeps a revision. | body `path`, `changes` (`kind` `vlan` or `subnet`, `from`, `to`, optional `paths`) |
| GET | `/api/v1/sites` | `read` | Lists every site package with `kind`, `path`, `name`, counts, and search fields, without the preview picture. `q` keeps documents whose fields contain that text. `folder` keeps that folder and its subfolders. Omit `limit` and `cursor` for the full list. | query `q`, `folder`, optional `limit`, `cursor` |
| GET | `/api/v1/sites/content` | `read` | Reads one site package: `kind`, `path`, `hash`, and the normalized `document`. **400** when the path does not end in `.site.json`. | query `path` (required) |
| POST | `/api/v1/sites` | `read-write` | Creates a site package from `document`. Without one, the package is empty and named after the file unless `name` is set. **409** `exists` when the path is taken. **201** on success. | body `path`, `document`, `name` |
| PUT | `/api/v1/sites` | `read-write` | Creates or replaces a site package. Replacing needs `expectedHash` from the content route, or `force`. A stale hash is **409** `conflict`. An existing file with neither is **409** `exists`. The previous file is kept as a revision. | body `path`, `document`, `expectedHash`, `force` |
| DELETE | `/api/v1/sites` | `read-write` | Moves a site package to the trash. **200** with `path`, `trashed`, and `trashId`. | query or body `path` |
| GET | `/api/v1/sites/check` | `read` | Returns the warnings the editor shows, in `warnings`. An empty list means nothing to fix. | query `path` (required) |
| GET | `/api/v1/sites/csv` | `read` | Returns the editor's CSV export as `text/csv`. It lists the linked documents by type, name, path, and what is included. | query `path` (required) |
| GET | `/api/v1/sites/overview` | `read` | The [site page](features.md#site-page), read from the saved documents now: `items` (each linked document with `status`, `detail`, and `rows` when it is included in part), `circuits`, `subnets`, and `vlans` (each with up to 500 `rows` and a `total`), `changes` (`running` is true between a change's actual start and end), `suggestions` with `reasons`, and `unlinked`, the [missing links](features.md#link-the-documents-to-each-other) between its documents, each with `from`, `to`, `checks`, `match`, `suggested`, and an optional `reason`. A document included in part gives only its rows of the site. | query `path` (required) |
| POST | `/api/v1/sites/link` | `read-write` | Links documents of a site package to each other. Each link is saved in its `from` document, which keeps a revision. The package is not changed. Returns `linked`, `skipped` with a `reason` for each document that was locked, changed meanwhile, missing, or could not be saved, and `problems`, the count of what the checks find now for each linked document. **400** when a document is not in the package, or the pair is not one that can be linked. | body `path`, and `links` (up to 500 pairs of `from` and `to`) or `suggested` (`true` makes every missing link that `unlinked` suggests) |
| GET | `/api/v1/sites/export` | `read` | The [exported archive](features.md#export-a-site-package), as `application/zip` or `application/gzip`. The header `X-NerdGram-Problems` is how many documents have no copy or were left out, and `manifest.json` in the archive names them. Exports run one at a time, and closing the connection cancels yours. **503** `renderer` when the server's browser or built client is not there. The library is not changed. | query `path` (required), `format` (`zip`, the default, or `tar.gz`), `originals` (`1`, the default, or `0`), `data` (`0`, the default, or `1` for the data files of generated diagrams) |
<!-- /v1-route-table -->

`nerdgram` calls these routes as listed in [docs/cli.md](cli.md#command-to-route-map). Routes with no command are API-only: create (as opposed to overwrite), folders, lint of unsaved source, GET render, generate preview, history list, baseline rename or delete, the translator list, convert, and every [tool document](#tool-documents) route. `nerdgram convert` does the same mapping on this computer and does not call the API.

`POST /api/v1/convert/<source>` reads a saved export and returns `{ "source", "document", "warnings" }`. `document` is network JSON, `schemaVersion` 1. The body is that export, at most 4 MiB. A read token can convert.

To upsert it onto a diagram, send `{ "input": <export>, "path": "Campus-L3.mmd", "view": "l3" }`, or pass `path` and `view` as query parameters and post the export as the body. Upsert needs a read-write token, and still has to fit the 4 MiB generate limit.

`POST /api/convert/<source>` is the same conversion with no token, for the page on this machine. It does not upsert.

The call does not store a token for the source tool and it does not call that tool. `GET /api/translators` is the same list with no token, for the browser. The field tables are in [Translators](translators.md).

`POST /api/export/<target>` is the same design export with no token, for the editor on this machine. `GET /api/exporters` is the list with no token. `GET /api/export/available?path=` says whether that diagram has a sibling `.network.json`. It does not return the file. A read token can call `POST /api/v1/export/<target>`. The body is at most 4 MiB. The call stores no credential and does not connect to a device. The field tables are in [Design exports](exports.md).

```bash
curl -fsS -X POST "http://127.0.0.1:8787/api/v1/convert/netbox" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d @docs/samples/translators/netbox/campus.json
```

```bash
curl -fsS "http://127.0.0.1:8787/api/v1/diagrams" \
  -H "Authorization: Bearer ng_your_token"

curl -fsS "http://127.0.0.1:8787/api/v1/diagrams/content?path=Welcome.mmd" \
  -H "Authorization: Bearer ng_your_token"

curl -fsS -X POST "http://127.0.0.1:8787/api/v1/render" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Welcome.mmd","format":"svg"}' \
  -o Welcome.svg
```

### PNG page color

A PNG is drawn on the diagram theme's own page color, the same color an editor export uses: `#333333` for `classic-dark`, `neo-dark`, and the app default, `#13141f` for `dark`, `#f4f4f4` for `classic`, and `#ffffff` for the light themes. A hex `themeVariables.background` in the diagram's front matter wins over the theme. `background` sets the page color instead, as a hex color such as `#ffffff`. Anything else is a **400**. `background` changes only a PNG. An SVG is returned as Mermaid draws it.

### Render a lens or view

`lens` and `view` on `GET` and `POST /api/v1/render` draw one [lens](features.md#lenses-and-the-layer-picker) of a flowchart with layers on, the way **Use current lens** exports it from the editor. The file is not changed.

- The nodes and links outside the view keep their place and get `opacity="0.22"`, link labels included. A lens draws only its own labels.
- The SVG starts with a `<desc>` caption such as `Switching lens. Parts outside it are dimmed.` A PNG is drawn from that SVG.
- The `X-NerdGram-View` response header carries the view's name, URL-encoded.

| Parameter | Values | What it draws |
| --- | --- | --- |
| `lens` | `physical` | `l1`, with cable labels |
| | `switching` | `l2`, with VLAN labels |
| | `routing` | `l3`, with IP labels |
| | `wan` | links with a `circuit:` tag and their ends, with circuit labels |
| | `everything` | the whole diagram, with every label the file turns on |
| `view` | `l1`, `l2`, `l3`, `circuits`, `vlan:<id>`, `vrf:<name>`, `site:<name>`, `subnet:<prefix>` | one layer or one finer view. With `lens`, a finer view inside that lens, with the lens's labels. Alone, the file's labels |

With neither parameter, the diagram renders as before. A diagram that is not a flowchart, or that has layers off, is **400**. So is a lens or view the diagram has nothing tagged for, and the message lists the ones it has, such as `No link has a circuit tag. Lenses this diagram has: physical, switching, routing, everything.` `GET /api/v1/diagrams/tags` lists the tags those views come from.

```bash
curl -fsS "http://127.0.0.1:8787/api/v1/render?path=Sites/Campus.mmd&format=svg&lens=routing" \
  -H "Authorization: Bearer ng_your_token" \
  -o Campus-routing.svg

curl -fsS -X POST "http://127.0.0.1:8787/api/v1/render" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Sites/Campus.mmd","format":"png","lens":"switching","view":"vlan:10"}' \
  -o Campus-vlan10.png
```

**Rename and move** update `click` links the same way the editor does after you confirm. Pass `"updateLinks": false` to refuse the change when another diagram links there (**409**, with the file list). A CSV, JSON, network JSON, CDP, LLDP, routing table (`.route`), or ARP and MAC (`.arpmac`) file in the same folder moves with the diagram. `nerdgram.source` is updated, and the response `dataFiles` list is the old path and the new path.

**Duplicate** is `POST /api/v1/diagrams/duplicate`. Optional `to` is the workspace path of the copy. Omit it and the name is `Name (copy)`, then `Name (copy 2)`. A `to` that already exists is **409** with code `collision`, and nothing is written.

When a sibling data file exists, omit `copyData` and the call returns **409** with `files`. `"copyData": true` copies the file and points the duplicate at the copy. `"copyData": false` shares the original file and does not change it.

**Delete** is `DELETE /api/v1/diagrams`. It answers **200** with `path` and `trashed`. The path can be a query parameter or a JSON field. A call with only `?path=` needs no body and no `Content-Type`. A JSON body, for `confirmLinks` or `deleteData`, needs `Content-Type: application/json`. When a sibling data file exists, omit `deleteData` and the call returns **409** with `files`. `"deleteData": true` moves that file to the trash with the diagram.

If another diagram still records the same file, the file stays and the **200** body includes `message` and `dataKept`. `message` names that diagram. `dataKept` lists the file and the diagrams. `"deleteData": false` leaves the file in the workspace. `nerdgram rename`, `nerdgram move`, `nerdgram duplicate` (`--copy-data` or `--share-data`), and `nerdgram delete` (`--with-data` or `--keep-data`) call those routes. An editor lock returns **423**. Paths stay inside the data directory.

```bash
curl -fsS -X DELETE "http://127.0.0.1:8787/api/v1/diagrams" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Notes.mmd"}'
```

`GET /api/v1/link-repairs` previews repairs after a diagram was renamed or moved outside the app, including by a sync pull. Nothing is written.

`POST /api/v1/link-repairs` writes only when the body is `{"dryRun":false,"confirm":true}`. Leave `dryRun` out, or set it true, and the response is the same preview. `choices` is the list of `from` and `to` paths you already previewed. Omit it to apply every suggestion that has one target. A suggestion with more than one target is never applied. A pair that is not in the current preview is **409**.

Lint reuses the same checks as the editor:

```bash
curl -fsS "http://127.0.0.1:8787/api/v1/lint?path=Welcome.mmd" \
  -H "Authorization: Bearer ng_your_token"
```

## Tool documents

Cable maps (`.cablemap.json`), circuit inventories (`.circuits.json`), change runbooks (`.runbook.json`), rack elevations (`.racks.json`), and IP and VLAN plans (`.ipplan.json`) each have the same nine routes. `{kind}` is `cablemaps`, `circuits`, `runbooks`, `racks`, or `ipplans`. Every route is in the [endpoint table](#endpoints).

| Route | What it does |
| --- | --- |
| `GET /api/v1/{kind}` | Lists documents, with `q` and `folder` filters |
| `GET /api/v1/{kind}/content` | Reads one document and its `hash` |
| `POST /api/v1/{kind}` | Creates from `document` or a `template` id |
| `PUT /api/v1/{kind}` | Creates or replaces, with `expectedHash` or `force` |
| `DELETE /api/v1/{kind}` | Moves to the trash |
| `GET /api/v1/{kind}/check` | The editor's warnings |
| `GET /api/v1/{kind}/csv` | The editor's CSV export |
| `POST /api/v1/{kind}/import` | Creates from CSV or tab-separated text |
| `GET /api/v1/{kind}/templates` | Built-in and saved templates |

Site packages (`.site.json`) have the first seven of these routes, with `sites` as the `{kind}`. They have no import and no templates. See [Site packages](#site-packages).

Seventeen routes belong to one of the five tools: `GET /api/v1/cablemaps/trace`, `GET /api/v1/cablemaps/usage`, `POST /api/v1/cablemaps/check-neighbors`, `POST /api/v1/cablemaps/retag`, `GET /api/v1/circuits/usage`, `POST /api/v1/circuits/retag`, `GET /api/v1/racks/elevation`, `GET /api/v1/racks/ports`, `GET /api/v1/racks/free-ports`, `GET /api/v1/racks/space`, `GET /api/v1/racks/usage`, `POST /api/v1/racks/rename-devices`, `GET /api/v1/ipplans/usage`, `GET /api/v1/ipplans/next-free`, `GET /api/v1/ipplans/config`, `POST /api/v1/ipplans/check-config`, and `POST /api/v1/ipplans/retag`.

These routes use the same stores as the editors. A save keeps the previous file as a revision, respects an edit lock (**423**), and is refused over 8 MB (**413**). The JSON body limit on these writes is 9 MB, the same as the cable map editor. A document is normalized on save: unknown fields are dropped and missing fields get their defaults. Saving identical bytes is a no-op, even with a stale `expectedHash`.

Some kinds carry extra fields:

- **IP and VLAN plan.** `hosts` holds the [host rows](features.md#hosts), and `rackElevations` the linked `.racks.json` paths. A plan with neither is written without those keys, as older versions wrote it. A subnet overlap that has no approval is **400** `overlap`, and the body lists `overlaps`.
- **Change runbook.** `actualStart` and `actualEnd`, and each step's `started` and `finished`, are `YYYY-MM-DD HH:MM` text on the runbook's `timeZone`, as the [Run tab](features.md#run-a-change) writes them.
- **Cable map.** `rackElevations` holds the rack elevations it links. `GET /api/v1/cablemaps/check` then adds the rack and RU warnings from them.

**Shared routes.** Rename, move, duplicate, trash, and history already take any library file. `POST /api/v1/diagrams/rename`, `POST /api/v1/diagrams/move`, `POST /api/v1/diagrams/duplicate`, `DELETE /api/v1/diagrams`, `GET /api/v1/history`, `GET /api/v1/history/diff`, and the baseline routes accept a tool document path. Renaming or moving an IP and VLAN plan updates the diagrams that link it. Renaming or moving a rack elevation, or a folder that holds one, updates the plans and cable maps that link it in `rackElevations`, after the same `409` `links` answer and `updateLinks`.

**Diagram-only routes.** `GET /api/v1/diagrams`, `GET /api/v1/search`, and `GET /api/v1/export` still list diagrams only. Contract 1 does not change their responses.

**Find.** `GET /api/v1/find` reads every document kind. It finds one value, such as `10.20.30.7`, `VLAN 30`, a circuit ID, or a serial number, and says where each match is.

To change one field, read the document, edit it, and send the whole document back with the hash you read:

```bash
TOKEN=ng_your_token
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8787/api/v1/runbooks/content?path=Changes/Core%20upgrade.runbook.json" > runbook.json
```

```bash
jq '{path: .path, expectedHash: .hash, document: (.document | .name = "Core upgrade (approved)")}' runbook.json |
  curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  --data-binary @- http://127.0.0.1:8787/api/v1/runbooks
```

Create a rack elevation from a built-in template, then fetch its picture:

```bash
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/api/v1/racks/templates
```

```bash
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"path":"Sites/Hall A.racks.json","template":"<id from the list>"}' \
  http://127.0.0.1:8787/api/v1/racks
```

```bash
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8787/api/v1/racks/elevation?path=Sites/Hall%20A.racks.json&face=both&background=%23ffffff" > hall-a.svg
```

Import a circuit inventory from a spreadsheet saved as CSV. The header names the columns the way the editor's Import does. `ignored` lists header cells that matched nothing:

```bash
jq -Rs '{path: "WAN/Carriers.circuits.json", text: .}' carriers.csv |
  curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  --data-binary @- http://127.0.0.1:8787/api/v1/circuits/import
```

**Import.** Cable map import reads a cable schedule (`format` `csv`, the default) or a NetBox cable export (`format` `netbox`). IP and VLAN plan import refuses overlapping subnets unless `overlapNote` is set. That note approves each overlap in the imported table, the way the editor's approval does.

**Find what uses an ID, then change it.** The usage routes change nothing. Call one before a change, then the retag route rewrites the tags:

| Kind | Usage | Change | `changes` example |
| --- | --- | --- | --- |
| VLAN or prefix | `GET /api/v1/ipplans/usage` | `POST /api/v1/ipplans/retag` | `[{"kind":"vlan","from":10,"to":110}]` |
| Cable ID | `GET /api/v1/cablemaps/usage` | `POST /api/v1/cablemaps/retag` | `[{"from":"B1-01","to":"B2-01"}]` |
| Circuit ID | `GET /api/v1/circuits/usage` | `POST /api/v1/circuits/retag` | `[{"from":"WAN-1","to":"WAN-2"}]` |
| Rack device | `GET /api/v1/racks/usage` | `POST /api/v1/racks/rename-devices` | `[{"from":"core-sw1","to":"core-sw9","rack":"A1"}]` |

**Retag and `paths`.** Without `paths`, a retag changes linked diagrams and nothing else. The circuit and IP plan usage routes list in `documents` the cable maps and rack elevations that hold an ID as text. `suggested` is `false`, with a `reason`, when the ID could be another document's. To change one, name it in `paths`, with every diagram you want changed too: `[{"from":"WAN-1","to":"WAN-2","paths":["Sites/HQ.cablemap.json","WAN.mmd"]}]`. A call with `paths` also returns `skippedInvalid`.

**Device renames and `paths`.** Without `paths`, a change covers the rack elevation and every document the usage route marks `suggested`. With `paths`, it covers only those, so include the rack elevation's own path to rename the device row too.

A deleted row is not a rename: the [linked-data checks](features.md#linked-data-checks) report its tags.

The MCP tools for these documents are in [MCP server](mcp.md#tool-documents).

## Site packages

A [site package](features.md#site-packages) is a `.site.json` document of links. Its `document` holds `name`, `fields` (`siteName`, `siteCode`, `address`, `contact`, `contactDetails`, and `notes`), and `links`. Each link has a library `path`, and `rows` when only one site's rows of a circuit inventory or IP and VLAN plan are included:

```json
{
  "kind": "nerdgram.site",
  "version": 1,
  "name": "Dallas DC",
  "fields": { "siteName": "Dallas DC", "siteCode": "DAL1" },
  "links": [
    { "path": "Dallas/Core network.mmd" },
    { "path": "Carriers.circuits.json", "rows": { "match": ["Dallas DC"], "add": [], "omit": [], "vlans": [] } }
  ]
}
```

- `match` holds site names. `add` and `omit` hold rows chosen by hand, each `{"id": "...", "label": "..."}`, where the label is the circuit ID or prefix the row had. `vlans` does the same for VLANs of a plan.
- A link that is not a library path to a diagram or one of the five tool documents is dropped on save. That covers an absolute path, `..`, and a hidden folder such as `.meta`.
- A `rows` that cannot be read counts as no rows, never as the whole document.
- To add a document, read the package, add a link, and send it back with `PUT` and the hash you read.
- `POST /api/v1/diagrams/rename` and the other library routes take a package path, and update the packages that link a renamed document after the same `409` `links` answer and `updateLinks`.

Create that package, then export it:

```bash
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"path":"Dallas/Dallas DC.site.json","document":{"kind":"nerdgram.site","version":1,"name":"Dallas DC","links":[{"path":"Dallas/Core network.mmd"}]}}' \
  http://127.0.0.1:8787/api/v1/sites
```

```bash
curl -s -H "Authorization: Bearer $TOKEN" -o "Dallas DC.zip" \
  "http://127.0.0.1:8787/api/v1/sites/export?path=Dallas/Dallas%20DC.site.json"
```

To make the documents check each other, read `unlinked` from the overview, then link the pairs you want:

```bash
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"path":"Dallas/Dallas DC.site.json","links":[{"from":"Dallas/Plan.ipplan.json","to":"Dallas/Hall A.racks.json"}]}' \
  http://127.0.0.1:8787/api/v1/sites/link
```

The export has the same files as **Export** in the app, because the server runs the same code in the browser it uses for PNG renders. Export routes answer to a `read` token, and an archive can hold costs, account numbers, serial numbers, and addresses.

## Diagram tags and linked documents

A node or link carries tags on `%% nerdgram:tag` lines, and a diagram names the documents it links in its front matter. See [Layered views](features.md#layered-views) and [Inspector](features.md#inspector). Five routes read and write both without parsing the file. Writes go through the same code as the editor and the same conflict check, editor lock, and revision as `PUT /api/v1/diagrams`. A read token can call the two `GET` routes only.

| Route | What it does |
| --- | --- |
| `GET /api/v1/diagrams/tags` | Every node and link with its tags, and the linked documents |
| `PATCH /api/v1/diagrams/tags` | Adds and removes tags |
| `GET /api/v1/diagrams/inspect` | The inspector view for one element |
| `POST /api/v1/diagrams/links` | Links a document |
| `DELETE /api/v1/diagrams/links` | Unlinks a document |

A node `ref` is its Mermaid id, such as `core1`. A link `ref` is `from>to#n`, where `n` counts the links between that pair from 0 in the order they are drawn. `from>to` means `from>to#0`. Read the refs from `GET /api/v1/diagrams/tags` before an edit. A tag has no spaces and is at most 200 characters. Tags that drive the lenses are `l1`, `l2`, `l3`, `vlan:<id>`, `subnet:<prefix>`, `vrf:<name>`, `site:<name>`, `cable:<id>`, `circuit:<id>`, and `device:<name>`. Any other tag is a free tag.

```bash
curl -s -H "Authorization: Bearer $NERDGRAM_TOKEN" \
  "http://127.0.0.1:8787/api/v1/diagrams/tags?path=Lab/Core.mmd"
```

```bash
curl -s -X PATCH -H "Authorization: Bearer $NERDGRAM_TOKEN" -H "Content-Type: application/json" \
  -d '{"path":"Lab/Core.mmd","expectedHash":"<hash>","changes":[{"ref":"core1>dist1","add":["cable:B1-07","l1"]},{"ref":"core1","remove":["l2"]}]}' \
  http://127.0.0.1:8787/api/v1/diagrams/tags
```

```bash
curl -s -X POST -H "Authorization: Bearer $NERDGRAM_TOKEN" -H "Content-Type: application/json" \
  -d '{"path":"Lab/Core.mmd","document":"Lab/Cables.cablemap.json"}' \
  http://127.0.0.1:8787/api/v1/diagrams/links
```

`expectedHash` is optional on every write. Without it, the server still compares the file it read with the file on disk when it saves, so an edit made during the call is **409** `conflict` and nothing is written. `nerdgram tags` in [the CLI](cli.md#command-to-route-map) and the `nerdgram_tags` tools in [MCP](mcp.md) call these routes.

## Generate and refresh

## One call builds the whole diagram

`generate` and `refresh` are not a way to add one device per call. Each call builds the **complete** generated diagram from the data in that call, and a later call on the same diagram replaces that generated block. Put every device's CDP or LLDP output in **one** `text` value, pasted one after another.

`POST /api/v1/generate/refresh` rewrites only the lines between `%% nerdgram:generated` and `%% nerdgram:generated end`. A device or link left out of the new data drops off the diagram. Notes, styling, and hand-added nodes outside those markers stay. The workspace path, such as `Network/Core.mmd`, is the id a later refresh uses. The previous diagram is saved as a revision before the refresh is written, so history, baselines, and `diff` can compare old against new.

Every format uses the same routes. CSV and JSON use the [Generate from data](generate-from-data.md#generate-from-data) pipeline.

- **CDP and LLDP.** `format` is `cdp` or `lldp`, `groupBy` is `platform` (the default) or `capability`, and `localDevice` is the hostname when the paste has no CLI prompt. `lensTags: true` writes `l1`, `l2`, and `l3` tags from the reported capabilities and turns layers on, as in [Tag for lenses](generate-from-data.md#tag-for-lenses). Refresh writes those tags again.
- **Network JSON.** `format` is `network` and `view` is `l3`, `l2`, or `layered`. `layered` draws the Layer 2 links and the Layer 3 edges in one diagram and writes element tags. `includeDown`, `vlan`, and `groupBy` (`vrf` for Layer 3, and `site`, `role`, or `platform` for Layer 2) are the view options. With `layered`, `vlan` is not accepted, and `groupBy` has to be `none` or left out. Refresh reads the view options from `nerdgram.source` and does not take them in the body.

- `POST /api/v1/generate/upsert` is the call to repeat. The first post creates the diagram. The next post of the same path updates the generated block and the sibling data file. Notes outside `%% nerdgram:generated` stay. `nerdgram generate` calls it.
- `POST /api/v1/generate` is create-only and returns **409** when `path` already exists. `nerdgram generate --create-only` calls it.
- `save: true` on refresh writes the diagram.

Without it, the response is the new source and the diff, and the file stays as it was. `writeData: true` stores the new `text` in the sibling data file.

CSV and generic JSON take a few more fields. The field names and examples are in [Generate from data](generate-from-data.md#generate-from-data).

- `shape` is `links`, `nodes`, `edges`, or `graph`. `auto` (the default) reads the headers.
- `mapping` names the column for each field. Fields it leaves out are matched from the headers.
- `edgesText` is the edges table of a `graph`, as a second file, with its own `edgesFormat` and `edgesMapping`.
- `grouping` puts nodes in subgraphs by their group column and is on by default.
- `dataName` is the workspace path for the stored data file. A taken name gets a number.

`split: true` on `POST /api/v1/generate` writes the overview and one child diagram for each name in the data's diagram column, the same plan the browser shows. Without that column, a device with 50 or more neighbors only proposes a split. `acceptProposal: true` writes that proposal, and `childName` names the child diagram. Without it, one diagram is written. A problem in the plan is **400** with `errors`, and nothing is written. Upsert and refresh do not split.

A network script can post `show cdp neighbors detail` and NerdGram builds the diagram. This paste is two devices in one call:

```bash
curl -fsS -X POST "http://127.0.0.1:8787/api/v1/generate/upsert" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Network/Core.mmd","format":"cdp","groupBy":"platform","text":"core-sw#show cdp neighbors detail\n-------------------------\nDevice ID: dist-sw\nPlatform: cisco WS-C3750X-48, Capabilities: Switch\nInterface: GigabitEthernet1/0/1, Port ID (outgoing port): GigabitEthernet1/0/48\n-------------------------\nDevice ID: access-sw\nPlatform: cisco WS-C2960-24TT-L, Capabilities: Switch\nInterface: GigabitEthernet1/0/2, Port ID (outgoing port): GigabitEthernet0/1\n"}'
```

LLDP is the same call with `"format":"lldp"`. A paste that has no prompt needs `"localDevice":"edge-sw"`. The samples are `docs/samples/neighbors/cisco-ios-cdp.cdp` and `docs/samples/neighbors/cisco-ios-lldp.lldp`.

A Cisco routing table is the same call with `"format":"route"`. `text` is `show ip route` from one or more devices. Optional ARP and MAC output in that paste is still applied. `"format":"arpmac"` is `show ip arp` or `show arp` plus `show mac address-table`, with no routing table. `"hosts"` is `ports`, `port-counts`, or `vlan-counts` for either format. The body is still at most 4 MiB. Samples are under `docs/samples/routes/`.

Later, the same path is the refresh. This replaces the generated block with the new neighbor output and keeps the previous diagram as a revision:

```bash
curl -fsS -X POST "http://127.0.0.1:8787/api/v1/generate/refresh" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Network/Core.mmd","text":"core-sw#show cdp neighbors detail\n-------------------------\nDevice ID: dist-sw\nPlatform: cisco WS-C3750X-48, Capabilities: Switch\nInterface: GigabitEthernet1/0/1, Port ID (outgoing port): GigabitEthernet1/0/48\n","writeData":true,"save":true}'
```

Refresh reads `format` from the diagram's front matter, so the new `text` has to match the format the generate call stored. The matching CLI, from a checkout that can read the sample file, is:

```bash
nerdgram generate --path Network/Core.mmd --data docs/samples/neighbors/cisco-ios-cdp.cdp --format cdp
nerdgram refresh Network/Core.mmd --data docs/samples/neighbors/cisco-ios-cdp.cdp
nerdgram generate --path Campus-L3.mmd --data docs/samples/network/campus.network.json --format network --view l3
nerdgram refresh Campus-L3.mmd
```

Network JSON is the same one-call shape. `text` is the whole document. A later refresh of `Campus-L3.mmd` rebuilds the Layer 3 view from the new document and leaves notes outside the markers.

```bash
curl -fsS -X POST "http://127.0.0.1:8787/api/v1/generate/upsert" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Campus-L3.mmd","format":"network","view":"l3","text":"{\"schemaVersion\":1,\"devices\":[{\"name\":\"core\"},{\"name\":\"dist\"}],\"interfaces\":[{\"device\":\"core\",\"name\":\"Gi0/0\",\"ipv4\":[{\"address\":\"10.0.0.1\",\"prefix\":30}]},{\"device\":\"dist\",\"name\":\"Gi0/1\",\"ipv4\":[{\"address\":\"10.0.0.2\",\"prefix\":30}]}]}"}'
```

`nerdgram refresh` sends `save: true`, and `writeData: true` when `--data` is set. CSV still works:

```bash
curl -fsS -X POST "http://127.0.0.1:8787/api/v1/generate/upsert" \
  -H "Authorization: Bearer ng_your_token" \
  -H "Content-Type: application/json" \
  -d '{"path":"Campus.mmd","text":"Local Device,Remote Device\nCore,Atlanta\n"}'
```

**Format.** `format` is `svg` or `png` on `POST /api/v1/render` and on `GET /api/v1/render`. `jpg`, `pdf`, and any other value are **400** with `{"error":"format must be svg or png","code":"invalid"}`.

**Browser.** Render draws the SVG in the server process with Mermaid 13, which needs no browser. A headless browser starts only for `png` and for a request with a `lens`, where it rasterizes the image or dims the hidden part. A Node install and the linux/amd64 image use Puppeteer's chrome-headless-shell. The linux/arm64 image uses Debian's chromium, because Chrome for Testing does not publish a linux-arm64 headless shell, and sets `PUPPETEER_EXECUTABLE_PATH` to `/usr/lib/chromium/chromium`.

**Labels.** A diagram with [IP labels](features.md#ip-labels), [cable labels](features.md#link-a-diagram-to-a-cable-map), or [circuit labels](features.md#link-a-diagram-to-a-circuit-inventory) on is drawn with them, from the plans, cable maps, and circuit inventories it links in this library. The labels are not written to the file. A linked document that cannot be read adds no names.

**Bad SVG.** An SVG that is not well-formed XML, or that declares a DOCTYPE or an entity, is **500**. The renderer never hands such an SVG to an XML parser.

The shell adds about 260 MB unpacked on amd64, plus the shared libraries the image installs for it. The arm64 image installs the chromium package instead of that shell. That is the size cost of a correct picture. Render is limited to 30 calls a minute per token (**429**, `Retry-After`). Posted source is limited to 512 KB, and the SVG is sanitized the same way cached thumbnails are.

The server binds to `127.0.0.1` and `::1` when `HOST` is unset and the saved Host setting is `127.0.0.1` or missing. To let another machine call this API, set Host to that machine's IP or to `0.0.0.0`, then start NerdGram again. The setting adds that address, or the machine's discovered interface addresses for `0.0.0.0` and `::`, to the allowed `Host` names, so a Node install does not need `NERDGRAM_ALLOWED_HOSTS` for them.

A token does not protect the browser routes under `/api`. Those routes stay open on purpose, for the UI, and anyone who can reach the port can use them.

Traffic is plain HTTP until you add a certificate. Then this API answers over HTTPS only, and a clear-text request is **403** with code `https_required`. Change `http://` to `https://` in the examples on this page, and add `--cacert ca.crt` to `curl` when your own CA signed the certificate, or `--cacert nerdgram.crt` with the [downloaded certificate](https.md#let-nerdgram-make-one) when NerdGram made it. See [Clients](https.md#clients).

Treat the open port as a tool port on a network you trust, and limit it with a firewall rule or a reverse proxy. Do not forward it from an ISP router. In Docker, publish the host port you want and set `NERDGRAM_ALLOWED_HOSTS` to the address callers use. See [Security model](security.md#security-model).

## See also

- [nerdgram command](cli.md)
- [Security model](security.md)
- [Generate from data](generate-from-data.md)
