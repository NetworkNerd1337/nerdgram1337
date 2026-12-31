#!/usr/bin/env node
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RenderFormat } from "./renderDiagram.js";
import type { SiteLinkResult } from "./sites/crossLinks.js";
import type { SiteOverview } from "./sites/page.js";
import { dataHealthReport, describeInstanceConflict, ensureDataPrepared, recordDataIssue } from "./dataHealth.js";
import { localFetch } from "./https/localFetch.js";
import { getInstanceIdentity } from "./instanceConfig.js";
import { StrictInstanceConflict, heartbeatAgeSeconds, lockHolderKind, readInstanceLockFile, type InstanceLockSnapshot } from "./instanceLock.js";
import { REVISION_RETENTION } from "./storage.js";
import type { StrandTrace } from "./cableMap/fiber.js";
import type { ImpactReport } from "./impact.js";
import type { FoundPort, FreePorts } from "./racks/freePorts.js";
import { gapLabel, gapRoomText, type RackSpace } from "./racks/freeSpace.js";
import { CONFIG_FORMATS, isConfigFormat } from "./configText.js";
import { toolExtensionsText, toolKindOfPath, type ToolKind } from "./toolKinds.js";
import { localListenPort } from "./listenPort.js";
import { isLoopbackBindHost } from "./security.js";
import { trimTrailingSlashes } from "./trim.js";
import { codenameForVersion, formatVersionLabel, sanitizeCodenames } from "./updates/codename.js";

/**
 * `nerdgram` talks to a local NerdGram server, except `render` and `lint`
 * of a file that is already on disk, `convert` of a saved export, and
 * `export <target>` of a network document. Those run in this process.
 *
 * When NERDGRAM_URL is unset, the URL is http://127.0.0.1 and PORT, or the
 * port saved in Settings, or 8787. --url overrides that. NERDGRAM_TOKEN is the
 * automation token from Settings. Flags win over the environment.
 */

type Io = {
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  env: NodeJS.ProcessEnv;
  /** When set, a command that reads stdin reads this instead. */
  stdin?: string;
};

type Parsed = {
  command: string;
  positionals: string[];
  flags: Map<string, string | boolean>;
};

const BOOL_FLAGS = new Set([
  "json",
  "bake-labels",
  "server",
  "strict",
  "help",
  "h",
  "no-update-links",
  "dry-run",
  "yes",
  "auto-renew",
  "suggested",
  "replace",
  "match-case",
  "whole-word",
  "regex",
  "front-matter",
  "no-recursive",
  "apply",
  "copy-data",
  "share-data",
  "with-data",
  "keep-data",
  "include-down",
  "lens-tags",
  "create-only",
  "version",
  "v",
  "quiet",
  "q",
  "repair",
  "confirm-non-empty",
  "allow-http",
  "diagrams-only",
  "public",
  "all",
  "in-place",
  "no-originals",
  "full-depth",
]);

/** Flags every command accepts. `-q` is stored as `quiet` and `-v` as `version`. */
const GLOBAL_FLAGS = new Set(["json", "quiet", "help", "url", "token", "version"]);

/** Flags a command accepts besides the global ones. An unknown flag is a usage error. */
const COMMAND_FLAGS: Record<string, readonly string[]> = {
  render: ["output", "server", "lens", "view"],
  cluster: ["accept", "output"],
  list: ["limit", "cursor"],
  search: ["limit", "cursor", "all"],
  find: ["kinds"],
  check: [],
  impact: ["runbook"],
  trace: ["strand"],
  "next-free": ["vrf", "count"],
  "free-ports": ["device", "rack", "type", "speed", "poe"],
  "rack-space": ["face", "full-depth", "power", "weight", "supplies", "row", "rack"],
  "check-config": ["format"],
  "check-neighbors": ["local-device"],
  get: ["output", "bake-labels"],
  put: [],
  export: ["output", "map"],
  lint: ["strict", "source"],
  "repair-links": ["dry-run", "apply"],
  rename: ["no-update-links"],
  move: ["no-update-links"],
  duplicate: ["copy-data", "share-data"],
  delete: ["with-data", "keep-data"],
  generate: ["path", "data", "format", "view", "group-by", "vlan", "create-only", "shape", "direction", "title", "local-device", "hosts", "include-down", "lens-tags"],
  convert: ["output"],
  refresh: ["data", "path", "view"],
  diff: ["from", "to", "format", "output"],
  baseline: ["name", "note", "id"],
  tags: ["all"],
  replace: ["undo", "folder", "regex", "whole-word", "match-case", "front-matter", "no-recursive", "dry-run", "yes"],
  template: ["name", "replace"],
  token: ["name", "scope"],
  sync: ["client-id", "name", "public", "confirm-non-empty", "diagrams-only", "keep", "username", "branch", "sign-in", "allow-http", "commit-name", "commit-email"],
  backup: ["folder", "every", "keep", "in-place", "yes"],
  trust: ["yes"],
  https: ["auto-renew", "key-size", "yes"],
  site: ["output", "no-originals", "with-data", "suggested"],
  doctor: ["repair", "restore", "url"],
  mcp: [],
};

const MAX_POSITIONALS: Record<string, number> = {
  render: 1,
  cluster: 1,
  list: 1,
  search: 32,
  find: 32,
  check: 1,
  impact: 160,
  trace: 32,
  "next-free": 3,
  "free-ports": 1,
  "rack-space": 2,
  "check-config": 2,
  "check-neighbors": 2,
  get: 1,
  put: 2,
  export: 2,
  lint: 1,
  "repair-links": 0,
  rename: 2,
  move: 2,
  duplicate: 1,
  delete: 1,
  generate: 1,
  convert: 2,
  refresh: 1,
  diff: 1,
  baseline: 1,
  tags: 64,
  replace: 2,
  template: 3,
  token: 2,
  sync: 2,
  backup: 2,
  trust: 2,
  https: 51,
  site: 4,
  doctor: 0,
  mcp: 0,
};

const HELP = `nerdgram — automation client for NerdGram1337

Usage
  nerdgram render <file|path> -o out.svg|png|html [--lens id] [--view id]
  nerdgram cluster <file> [--accept id,id|all -o out.mmd]
  nerdgram list [folder] [--limit n] [--cursor token]
  nerdgram search <query> [--limit n] [--cursor token] [--all]
  nerdgram find <value> [--kinds diagram,cablemap,circuits,runbook,racks,ipplan,site]
  nerdgram check <document>
  nerdgram impact device|pdu|cable|fiber|circuit <document> <name> [+ <kind> <document> <name>] [--runbook <path>]
  nerdgram trace <cable map> <cable> [--strand n]
  nerdgram next-free <plan> <block> <length> [--vrf name] [--count n]
  nerdgram free-ports <rack elevation> [--device name] [--rack name] [--type type] [--speed speed] [--poe level]
  nerdgram rack-space <rack elevation> <height> [--face front|rear] [--full-depth] [--power watts] [--weight n] [--supplies n] [--row name] [--rack name]
  nerdgram check-config <plan> [config file] [--format ios|nxos|eos|junos|junos-set]
  nerdgram check-neighbors <cable map> [output file] [--local-device name]
  nerdgram get <path> [-o file] [--bake-labels]
  nerdgram put <path> <file>
  nerdgram export <target> <diagram|network.json> [-o file]
  nerdgram export <folder> -o dir/
  nerdgram site show <site package>
  nerdgram site link <site package> [<document> <document>] [--suggested]
  nerdgram site export <site package> -o out.zip|out.tar.gz [--no-originals] [--with-data]
  nerdgram lint [path|file] [--strict]
  nerdgram rename <from> <to>
  nerdgram move <from> [folder]
  nerdgram duplicate <path> [--copy-data | --share-data]
  nerdgram delete <path> [--with-data | --keep-data]
  nerdgram template save <diagram> [--name <name>] [--replace]
  nerdgram template rm <id>
  nerdgram token create --name <name> --scope read|read-write
  nerdgram token list
  nerdgram token revoke <id>
  nerdgram sync status
  nerdgram sync login [--client-id <id>]
  nerdgram sync server <address> [--username <name>] [--branch <name>] [--allow-http] [--commit-name <name>] [--commit-email <email>]
  nerdgram sync server <address> --sign-in gitlab|github-enterprise --client-id <id> [--branch <name>]
  nerdgram sync author [--commit-name <name>] [--commit-email <email>]
  nerdgram sync connect [--name <repo>|<owner>/<repo>] [--public] [--diagrams-only] [--confirm-non-empty]
  nerdgram sync now
  nerdgram sync pull
  nerdgram sync resolve [path] --keep local|remote|both
  nerdgram sync documents on|off
  nerdgram sync auto-pull on|off
  nerdgram sync open-warnings on|off
  nerdgram backup status
  nerdgram backup now
  nerdgram backup set [--folder <path>] [--every daily|weekly|off] [--keep n]
  nerdgram backup restore <name|latest> [--in-place [--yes]]
  nerdgram sync disconnect
  nerdgram trust list
  nerdgram trust add <file|-> [--yes]
  nerdgram trust remove <fingerprint>
  nerdgram https status
  nerdgram https make [name|address …] [--key-size 2048|3072|4096|8192] [--auto-renew] [--yes]
  nerdgram https renew
  nerdgram https auto-renew on|off
  nerdgram https off [--yes]
  nerdgram repair-links [--dry-run] [--apply]
  nerdgram generate --path Diagram.mmd --data data.csv
  nerdgram generate --path Diagram.mmd --data neighbors.lldp --format lldp --local-device edge-sw
  nerdgram generate --path Campus-L3.mmd --data campus.network.json --format network --view l3
  nerdgram generate --path Campus-L2.mmd --data campus.network.json --format network --view l2 --group-by site
  nerdgram convert <source> [file] [-o out.network.json]
  nerdgram refresh <path> [--data data.csv]
  nerdgram diff <path> --from <id|name|current> [--to <id|name|current>] [--format md|json|svg]
  nerdgram baseline <path> --name "…" [--note "…"] [--id <revision>]
  nerdgram tags <path> [--all]
  nerdgram tags add|remove <path> <ref> <tag>...
  nerdgram tags inspect <path> <ref>
  nerdgram tags link|unlink <path> <document>
  nerdgram replace <find> <replace> [--folder path] [--regex] [--whole-word] [--match-case] [--front-matter] [--no-recursive] [--dry-run] [--yes]
  nerdgram replace --undo <id>
  nerdgram mcp
  nerdgram doctor [--json] [--repair] [--restore <ts>] [--url <url>]

find looks for one value in every document: an address, a prefix, a VLAN
(vlan 30), a circuit ID, a serial number, or a device name. An address
matches the subnets that hold it. A prefix matches what sits inside it.
check prints the warnings the editor shows for a cable map, circuit
inventory, change runbook, rack elevation, IP and VLAN plan, or site package. impact lists
what depends on a device, PDU, cable, fiber cable, or circuit. A + on its own
adds another item, and all of them are worked out as one outage. --runbook writes
a change runbook draft from the result to a new path. trace follows
a cable or a port through the patch panels. With --strand, it follows that
strand of a fiber cable through its splices. next-free lists the lowest free
prefixes in a block, and does not write the plan. free-ports lists device ports
with nothing recorded on them. rack-space lists the gaps that hold a device of a
height, best fit first, and racks over a limit last. Neither changes the rack
elevation. check-config compares a
device configuration, from a file or stdin, with an IP and VLAN plan.
check-neighbors compares CDP or LLDP detail with a cable map. The server does
not save or log either one, and nothing connects to a device.
site show lists what a site package holds: its documents, circuits, subnets,
and upcoming changes. site link lists the documents in it that could check each
other and are not linked. With two of them, it links the first to the second, and
with --suggested it makes every suggested link. site export writes one archive with a copy of every
document that opens without NerdGram, such as PDF, PNG, and CSV. The file name
sets the format. The NerdGram files go beside the copies unless --no-originals
is set. --with-data adds the data files of generated diagrams.
A local .mmd file is rendered and linted in this process. convert reads a
saved export and writes canonical network JSON in this process. export of a
registered target reads network JSON in this process. export of a folder
talks to the server. Anything else uses
NERDGRAM_URL and NERDGRAM_TOKEN. The default URL is http://127.0.0.1 and PORT,
or the port saved in Settings, or 8787.
--url and --token override those. --server forces render to use a workspace
path on the API, not a file on this computer.

Exit status
  0  The command succeeded. doctor is 0 only when the data folder is ok.
  1  A runtime error, or lint found an error. doctor is 1 for a warning.
     check is 1 when the document has a warning. trace is 1 when no cable matches.
     check-config is 1 when the configuration differs from the plan.
     check-neighbors is 1 when the output differs from the cable map.
     site export is 1 when a document has no copy or was left out. The archive
     is still written, and its manifest.json names each one.
     site link is 1 when a document was skipped.
  2  A usage error, or doctor is degraded. Unknown flags and extra arguments are usage errors.

Flags
  --help, -h      Print help. nerdgram <command> --help prints that command.
  --version, -v   Print the nerdgram version and code name, then exit.
  --quiet, -q     Do not print the human success text. Errors still print.
                  --json is unchanged.
  --url <url>     Server URL. Overrides NERDGRAM_URL.
  --token <token> Automation token. Overrides NERDGRAM_TOKEN.
  --json          Print one JSON object and nothing else. Success is
                  {"ok":true, ...} only when the exit code is 0. Failure is
                  {"ok":false,"error","status","code"} on stdout. status is
                  an HTTP status or null. code is set when one is known.
  --output, -o    Write the result to this file or directory.
  --lens          render. One lens: physical, switching, routing, wan, or
                  everything. Dims the rest and draws only its labels.
  --view          render. One view: l1, l2, l3, circuits, vlan:<id>,
                  vrf:<name>, site:<name>, or subnet:<prefix>.
  --strand        trace. The strand number in the fiber cable you name.
  --vrf           next-free. The VRF to look in. Omit it for the global table.
  --count         next-free. How many prefixes to list, from 1 to 64.
  --device, --type, --speed, --poe
                  free-ports. Only ports like this. A higher PoE level matches.
  --rack, --row   free-ports and rack-space. Only this rack. --row is for
                  rack-space.
  --face          rack-space. front (the default) or rear.
  --full-depth    rack-space. The device takes both faces.
  --power, --weight, --supplies
                  rack-space. Watts, weight in the elevation's unit, and how
                  many power supplies.
  --direction     generate. Flowchart direction: TD, TB, LR, RL, or BT.
  --title         generate. Title stored on the diagram.
  --no-update-links
                  rename and move. Leave click targets unchanged.
  --include-down  Network data. Draw shutdown and down interfaces. Off by default.
  --lens-tags     generate. CDP and LLDP. Tag devices and links l1, l2, and l3
                  from the reported capabilities, so lenses work.
  --create-only   Create the diagram and return 409 when the path exists.
                  Without this flag, generate creates the diagram or updates
                  the generated block and the data file beside it.
  --vlan <1-4094> Layer 2 network view. Keep links that carry this VLAN id.
  --group-by <value>
                  cdp and lldp: platform or capability.
                  network with --view l3: vrf.
                  network with --view l2: site, role, or platform.
  --hosts <value> route and arpmac. ports places each host. port-counts and
                  vlan-counts draw a count per port or per VLAN. ARP alone
                  does not draw links.
  --view <l3|l2|layered>
                  generate --format network only. l3 is subnets. l2 is VLANs,
                  trunks, and LAGs. layered draws both and tags nodes and links.
                  --group-by none is accepted with layered. Any other group and
                  --vlan are not. refresh rejects
                  --view. The view is stored
                  in the diagram.
Rename and move also move a CSV, JSON, network JSON, CDP, LLDP, or routing-table file that
sits next to the diagram and update nerdgram.source. duplicate --copy-data
gives the copy its own data file. duplicate --share-data keeps both diagrams
on the original file.
delete --with-data moves that file to the trash with the diagram.
delete --keep-data leaves it in the workspace. When a data file is present and
the flag is omitted, duplicate and delete stop and list the file.
repair-links previews click repairs after a rename or move made outside the
app. --dry-run is the default and writes nothing. --apply saves the previewed
rewrites. If the data file moved with that diagram, the same confirmation
updates nerdgram.source. An ambiguous match is listed and left unchanged.
diff compares two revisions, or a revision and the current diagram. --to
defaults to current. --from accepts a revision id, a baseline name, or
current. --format md prints a Markdown summary, json prints the diff, and
svg writes the read-only visual diff. svg needs -o file.svg. The diagram
file is not modified.
baseline saves the current diagram as a named baseline. --id names an
existing revision instead. Names are kept when the ${REVISION_RETENTION}-revision limit drops
older saves.
template save <diagram> copies that diagram into <data>/.templates as a
User created template. It does not change the diagram. --name sets the
template name. --replace overwrites a user template with the same id.
template rm <id> deletes a user template. Built-in templates are refused.
These two write the data directory on this computer. They do not call the API.
token create, list, and revoke talk to this machine over loopback. They do
not use NERDGRAM_TOKEN. create prints the token once, on this terminal.
In Docker, run them with docker exec so the connection stays inside the
container. A browser on another machine cannot create a token.
sync commands do not use NERDGRAM_TOKEN. sync login prints the GitHub device URL and the user code,
then waits. sync connect creates the repository. Omit --name to use
nerdgram-diagrams. The default repository is private. --public makes it
public. --name owner/repo uses a repository that exists, such as one of an
organization or a teammate, and never creates one. --confirm-non-empty is required when that repository
already has commits. sync server uses a repository that exists on any other
Git server. It asks for the access token, or reads it from stdin, and never
takes it as an argument. --sign-in uses the company sign-in of GitLab or
GitHub Enterprise Server instead. Run sync connect after it. sync author sets the name
and email that commits carry there. On GitHub they carry the signed-in account. sync now sends local changes, and sync pull brings in
changes from the server. When the same file changed in both places, sync resolve
picks a copy for one path, or for every conflict when no path is given. sync
documents turns cable maps, circuit inventories, change runbooks, rack
elevations, IP and VLAN plans, and site packages on or off. sync auto-pull brings in changes
from the server about once a minute, and pauses while a conflict is open. sync
open-warnings warns when a teammate has a file open, and shows them yours. It
needs auto-pull. login, server, author, and disconnect accept only a connection from this
machine. In Docker, run them with docker exec. sync connect does not take or
return a token, so the settings page can create the repository too.
trust keeps the certificates of other servers that NerdGram connects to, such as
a company Git server. add shows what the file holds and changes nothing until
--yes. A dash reads the file from stdin. It is not the certificate of NerdGram
itself. add and remove accept only a connection from this machine. In Docker,
run them with docker exec.
https is the certificate of NerdGram itself. make creates a self-signed one for
the names and addresses you give, and turns HTTPS on at once. renew keeps the
names and key size. off deletes the certificate and its key, and goes back to
plain HTTP. Both ask for --yes before they delete a certificate that NerdGram
did not make. Settings can also upload one. All but status accept only a
connection from this machine. In Docker, run them with docker exec.
NERDGRAM_URL defaults to http://127.0.0.1 and the PORT environment variable.
When PORT is unset, it is the port saved in Settings, or 8787. --url overrides
that.
replace prints a preview. --yes applies it and saves each diagram, so the
previous text is a revision. --dry-run is the default. --folder limits the
scope. --no-recursive stays in that folder. The diagram body is searched
unless --front-matter is set. Hidden files, .meta, trash, and templates are
not changed. --undo restores that replace and skips a file edited since.
mcp speaks MCP on stdin and stdout and proxies tool calls to /api/v1.
NERDGRAM_URL overrides the default. When it is unset, the URL is
http://127.0.0.1 and the PORT environment variable, or the port saved in
Settings, or 8787. --url overrides both. NERDGRAM_TOKEN is required for mcp.
--token overrides it. Do not pass --json. stdout is the protocol.
doctor reads the data folder on this computer. It exits 0 when the folder is
fine, 1 for a warning, and 2 when the folder is not writable. It does not
take the instance lock. A server that is already running is not a second
instance. --json prints the report and nothing else. --repair quarantines
bad settings and history files, restores fresh copies, removes old temp files, and runs
migrations. It does not change diagrams. --restore <ts> copies that
quarantine set back. Both refuse while a live server holds the lock.
--url reads GET /api/doctor from a running server instead of the local folder.
`;

type RenderModule = typeof import("./renderDiagram.js");

let renderModule: Promise<RenderModule> | null = null;

function loadRender(): Promise<RenderModule> {
  renderModule ??= import("./renderDiagram.js");
  return renderModule;
}

async function loadLint(): Promise<typeof import("./mermaidSyntax.js")> {
  return import("./mermaidSyntax.js");
}

async function mcpCommand(parsed: Parsed, io: Io): Promise<void> {
  const { base, token } = configOf(parsed.flags, io.env);
  const { runMcpStdio } = await import("./mcp/stdio.js");
  await runMcpStdio({ base, token: requireToken(token) });
}

export async function tokenCommand(parsed: Parsed, io: Io): Promise<void> {
  const sub = parsed.positionals[0];
  const { base } = configOf(parsed.flags, io.env);
  if (sub === "create") {
    const name = flagString(parsed.flags, "name")?.trim() ?? "";
    const scope = flagString(parsed.flags, "scope")?.trim() ?? "";
    if (!name) throw new CliError("Usage: nerdgram token create --name <name> --scope read|read-write");
    if (scope !== "read" && scope !== "read-write") {
      throw new CliError("Usage: nerdgram token create --name <name> --scope read|read-write");
    }
    const result = await callApi(base, "", "POST", "/api/tokens", { name, scope });
    const body = result.json as { token?: string; tokenMeta?: { id?: string; scope?: string } };
    const token = body.token ?? "";
    if (!token) throw new CliError("The server did not return a token.");
    writeOut(
      io,
      isJson(parsed.flags),
      { token, id: body.tokenMeta?.id, scope: body.tokenMeta?.scope },
      `${token}\n`,
    );
    return;
  }
  if (sub === "list") {
    const result = await callApi(base, "", "GET", "/api/tokens");
    const body = result.json as { tokens?: { id?: string; name?: string; prefix?: string; scope?: string; revokedAt?: string | null }[] };
    const tokens = body.tokens ?? [];
    const lines = tokens.map((item) => {
      const state = item.revokedAt ? "revoked" : "active";
      return `${item.id}\t${item.scope}\t${state}\t${item.prefix}\t${item.name}`;
    });
    writeOut(io, isJson(parsed.flags), { tokens }, lines.length > 0 ? `${lines.join("\n")}\n` : "No tokens yet.\n");
    return;
  }
  if (sub === "revoke") {
    const id = parsed.positionals[1]?.trim() ?? "";
    if (!id) throw new CliError("Usage: nerdgram token revoke <id>");
    await callApi(base, "", "DELETE", `/api/tokens/${encodeURIComponent(id)}`);
    writeOut(io, isJson(parsed.flags), { id, revoked: true }, `Revoked ${id}\n`);
    return;
  }
  throw new CliError("Usage: nerdgram token create --name <name> --scope read|read-write | nerdgram token list | nerdgram token revoke <id>");
}

type SyncStatusBody = {
  place?: string;
  provider?: string;
  tokenSource?: string | null;
  server?: { branch?: string } | null;
  enabled?: boolean;
  login?: string | null;
  commitAuthor?: { name?: string; email?: string } | null;
  repo?: { htmlUrl?: string; private?: boolean } | null;
  documents?: boolean | null;
  documentsLeftOut?: number;
  lastSyncAt?: string | null;
  pending?: boolean;
  error?: { code?: string; message?: string } | null;
  conflicts?: { path: string; reason: string }[];
  autoPull?: boolean;
  openWarnings?: boolean;
  openElsewhere?: { state?: string; refused?: boolean };
  waiting?: string[];
  device?: { userCode?: string; verificationUri?: string } | null;
};

function conflictText(reason: string, place: string): string {
  switch (reason) {
    case "both_changed":
      return "changed in both places";
    case "locked":
      return "open in an editor";
    case "remote_deleted":
      return `deleted on ${place}, changed here`;
    case "local_deleted":
      return `deleted here, changed on ${place}`;
    case "documents_missing":
      return `no longer on ${place}`;
    case "damaged":
      return `the ${place} copy is damaged`;
    default:
      return reason;
  }
}

function openWarningsText(body: SyncStatusBody): string {
  if (!body.openWarnings) return "off";
  const place = body.place ?? "GitHub";
  if (body.openElsewhere?.refused) return `on, but ${place} did not accept the note, so others cannot see your open files`;
  if (body.openElsewhere?.state === "unknown") return `on, but ${place} cannot be reached`;
  return "on";
}

function syncStatusText(body: SyncStatusBody): string {
  const conflicts = body.conflicts ?? [];
  const lines = [
    body.enabled ? "Sync is on." : "Sync is off.",
    body.login ? `Signed in as ${body.login}.` : body.provider === "git" && body.tokenSource ? "Signed in." : "Not signed in.",
    body.repo?.htmlUrl ? `Repository: ${body.repo.htmlUrl} (${body.repo.private === false ? "public" : "private"})` : "",
    body.server?.branch ? `Branch: ${body.server.branch}` : "",
    body.commitAuthor ? `Commits as: ${body.commitAuthor.name} <${body.commitAuthor.email}>` : "",
    body.enabled ? `Copies: ${body.documents ? "diagrams and tool documents" : "diagrams only"}` : "",
    body.documentsLeftOut ? `${body.documentsLeftOut} tool documents are not copied. Run nerdgram sync documents on to include them.` : "",
    body.enabled ? `Automatic pull: ${!body.autoPull ? "off" : conflicts.length > 0 ? "on, paused until the conflicts are settled" : "on"}` : "",
    body.enabled && body.autoPull ? `Open file warnings: ${openWarningsText(body)}` : "",
    body.waiting?.length ? `Waiting for these files to be closed: ${body.waiting.join(", ")}` : "",
    body.enabled ? `Last sync: ${body.lastSyncAt ?? "not yet"}` : "",
    body.enabled && body.pending ? "Local changes are waiting to be sent." : "",
    body.error?.message ? `Problem: ${body.error.message}` : "",
    ...conflicts.map((conflict) => `Conflict: ${conflict.path} (${conflictText(conflict.reason, body.place ?? "GitHub")})`),
    conflicts.length > 0 ? "Choose with nerdgram sync resolve [path] --keep local|remote|both." : "",
    body.device?.userCode ? `Open ${body.device.verificationUri} and enter ${body.device.userCode}.` : "",
  ].filter((line) => line.length > 0);
  return `${lines.join("\n")}\n`;
}

/** Print the result of a sync command. A problem or an open conflict exits 1, so a scheduled job notices. */
function finishSync(io: Io, parsed: Parsed, body: SyncStatusBody): number {
  writeOut(io, isJson(parsed.flags), body as Record<string, unknown>, syncStatusText(body));
  return body.error ? 1 : 0;
}

/** Print the code from a device sign-in, then wait until the person approves it in a browser. */
async function waitForDevice(base: string, io: Io, first: SyncStatusBody): Promise<number> {
  const place = first.place ?? "GitHub";
  const code = first.device?.userCode ?? "";
  const uri = first.device?.verificationUri ?? "";
  if (!code || !uri) throw new CliError(first.error?.message || `${place} did not return a device code.`);
  io.stdout(`Open ${uri}\n`);
  io.stdout(`Enter this code: ${code}\n`);
  io.stdout("Waiting for approval. This terminal is the only place the code is printed.\n");
  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const polled = await callApi(base, "", "GET", "/api/sync/status");
    const current = polled.json as {
      tokenSource?: string | null;
      device?: { userCode?: string } | null;
      error?: { message?: string } | null;
    };
    if (current.error && !current.device?.userCode) throw new CliError(current.error.message || `${place} sign-in failed.`);
    if (current.tokenSource && !current.device?.userCode) {
      io.stdout("Signed in. The token stays on this computer and is not printed.\n");
      return 0;
    }
  }
  throw new CliError(`${place} sign-in timed out. Run the command again.`);
}

/** Sign in to a Git server other than GitHub. The token is asked for or read from stdin, so it stays out of shell history. */
async function syncServerCommand(parsed: Parsed, io: Io, base: string): Promise<number> {
  const address = parsed.positionals[1];
  if (!address) throw new CliError("Usage: nerdgram sync server <address> [--username <name>] [--branch <name>]");
  const signIn = flagString(parsed.flags, "sign-in") ?? "token";
  if (signIn !== "token" && signIn !== "gitlab" && signIn !== "github-enterprise") {
    throw new CliError("--sign-in is gitlab or github-enterprise. Leave it out to use an access token.");
  }
  if (!isLoopbackUrl(base)) {
    throw new CliError("Run nerdgram sync server on the computer that runs NerdGram. A sign-in is not sent over the network.");
  }
  const payload: Record<string, unknown> = { url: address, signIn, allowHttp: parsed.flags.get("allow-http") === true };
  for (const key of ["username", "branch"]) {
    const value = flagString(parsed.flags, key)?.trim();
    if (value) payload[key] = value;
  }
  payload.commitName = flagString(parsed.flags, "commit-name");
  payload.commitEmail = flagString(parsed.flags, "commit-email");
  if (signIn === "token") {
    const token = (io.stdin ?? (process.stdin.isTTY ? await askHidden("Access token: ") : await readStdin())).trim();
    // With no token here, the server uses NERDGRAM_GIT_TOKEN when it has one.
    if (token) payload.token = token;
  } else {
    payload.clientId = flagString(parsed.flags, "client-id")?.trim() ?? "";
  }
  const result = (await callApi(base, "", "POST", "/api/sync/server", payload)).json as SyncStatusBody;
  if (signIn !== "token") return waitForDevice(base, io, result);
  writeOut(
    io,
    isJson(parsed.flags),
    result as Record<string, unknown>,
    `Signed in to ${result.place}. The token is not printed. Run nerdgram sync connect to start copying.\n`,
  );
  return 0;
}

function isLoopbackUrl(base: string): boolean {
  try {
    return isLoopbackBindHost(new URL(base).hostname);
  } catch {
    return false;
  }
}

/** Read one line from the terminal without showing it. */
function askHidden(question: string): Promise<string> {
  process.stderr.write(question);
  const input = process.stdin;
  return new Promise((resolve, reject) => {
    let typed = "";
    const finish = (error: Error | null) => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write("\n");
      if (error) reject(error);
      else resolve(typed);
    };
    const onData = (chunk: Buffer | string) => {
      for (const char of chunk.toString()) {
        if (char === "\r" || char === "\n") return finish(null);
        if (char === "\u0003") return finish(new CliError("Cancelled."));
        if (char === "\u007f" || char === "\b") typed = typed.slice(0, -1);
        else typed += char;
      }
    };
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

async function syncCommand(parsed: Parsed, io: Io): Promise<number> {
  const sub = parsed.positionals[0];
  const { base } = configOf(parsed.flags, io.env);
  if (sub === "status") {
    const result = await callApi(base, "", "GET", "/api/sync/status");
    writeOut(io, isJson(parsed.flags), result.json as Record<string, unknown>, syncStatusText(result.json as SyncStatusBody));
    return 0;
  }
  if (sub === "now" || sub === "pull") {
    const result = await callApi(base, "", "POST", `/api/sync/${sub}`, {});
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "resolve") {
    const keep = flagString(parsed.flags, "keep");
    if (keep !== "local" && keep !== "remote" && keep !== "both") {
      throw new CliError("Usage: nerdgram sync resolve [path] --keep local|remote|both");
    }
    const target = parsed.positionals[1];
    const open = ((await callApi(base, "", "GET", "/api/sync/status")).json as SyncStatusBody).conflicts ?? [];
    if (open.length === 0) throw new CliError("There are no conflicts to resolve.");
    const chosen = target ? open.filter((conflict) => conflict.path === target) : open;
    if (chosen.length === 0) throw new CliError(`${target} is not in the conflict list. Run nerdgram sync status to see it.`);
    const choices = chosen.map((conflict) => ({ path: conflict.path, choice: keep }));
    const result = await callApi(base, "", "POST", "/api/sync/resolve", { choices });
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "documents") {
    const value = parsed.positionals[1];
    if (value !== "on" && value !== "off") throw new CliError("Usage: nerdgram sync documents on|off");
    const result = await callApi(base, "", "POST", "/api/sync/documents", { include: value === "on" });
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "auto-pull") {
    const value = parsed.positionals[1];
    if (value !== "on" && value !== "off") throw new CliError("Usage: nerdgram sync auto-pull on|off");
    const result = await callApi(base, "", "POST", "/api/sync/auto-pull", { enabled: value === "on" });
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "open-warnings") {
    const value = parsed.positionals[1];
    if (value !== "on" && value !== "off") throw new CliError("Usage: nerdgram sync open-warnings on|off");
    const result = await callApi(base, "", "POST", "/api/sync/open-warnings", { enabled: value === "on" });
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "login") {
    const clientId = flagString(parsed.flags, "client-id")?.trim();
    if (clientId) await callApi(base, "", "POST", "/api/sync/client-id", { clientId });
    const started = await callApi(base, "", "POST", "/api/sync/device/start", {});
    return waitForDevice(base, io, started.json as SyncStatusBody);
  }
  if (sub === "server") return syncServerCommand(parsed, io, base);
  if (sub === "author") {
    const name = flagString(parsed.flags, "commit-name");
    const email = flagString(parsed.flags, "commit-email");
    if (name === undefined && email === undefined) {
      throw new CliError("Usage: nerdgram sync author [--commit-name <name>] [--commit-email <email>]");
    }
    const result = await callApi(base, "", "POST", "/api/sync/author", { name, email });
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "connect") {
    const name = flagString(parsed.flags, "name")?.trim();
    const payload: { name?: string; private?: boolean; confirmNonEmpty?: boolean; documents?: boolean } = {};
    if (name) payload.name = name;
    if (parsed.flags.get("public") === true) payload.private = false;
    if (parsed.flags.get("diagrams-only") === true) payload.documents = false;
    if (parsed.flags.get("confirm-non-empty") === true) payload.confirmNonEmpty = true;
    const result = await callApi(base, "", "POST", "/api/sync/connect", payload);
    return finishSync(io, parsed, result.json as SyncStatusBody);
  }
  if (sub === "disconnect") {
    const before = (await callApi(base, "", "GET", "/api/sync/status")).json as SyncStatusBody;
    await callApi(base, "", "POST", "/api/sync/disable", { confirm: true });
    const kept = before.provider === "git" ? `The repository on ${before.place} was not changed.` : "The GitHub repository is not deleted.";
    writeOut(io, isJson(parsed.flags), { disconnected: true }, `Disconnected. ${kept}\n`);
    return 0;
  }
  throw new CliError("Usage: nerdgram sync status|login|server|author|connect|now|pull|resolve|documents|auto-pull|open-warnings|disconnect. Run nerdgram help for the options.");
}

type BackupStatusBody = {
  folder?: string | null;
  every?: string;
  keep?: number;
  last?: { ok?: boolean; message?: string } | null;
  nextAt?: string | null;
  folderError?: string | null;
  backups?: { name: string; createdAt: string; sizeBytes: number; beforeRestore?: boolean; manifest?: { documents?: number; instanceName?: string } | null }[];
};

function sizeText(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function backupStatusText(body: BackupStatusBody): string {
  if (!body.folder) return "Backups are off. Choose a folder with nerdgram backup set --folder <path>.\n";
  const backups = body.backups ?? [];
  const lines = [
    `Folder: ${body.folder}`,
    `Schedule: ${body.every ?? "daily"}, keep ${body.keep ?? 0}`,
    body.nextAt ? `Next backup: ${body.nextAt}` : "",
    body.folderError ? `Problem: ${body.folderError}` : "",
    body.last?.message ? `Last run: ${body.last.message}` : "",
    backups.length === 0 ? "No backups yet." : "",
    ...backups.map((item) =>
      item.manifest
        ? `${item.name}  ${item.manifest.documents ?? 0} documents, ${sizeText(item.sizeBytes)}, from ${item.manifest.instanceName ?? ""}${item.beforeRestore ? ", made before a restore" : ""}`
        : `${item.name}  damaged`,
    ),
  ].filter((line) => line.length > 0);
  return `${lines.join("\n")}\n`;
}

async function backupCommand(parsed: Parsed, io: Io): Promise<number> {
  const sub = parsed.positionals[0];
  const { base } = configOf(parsed.flags, io.env);
  const print = (body: BackupStatusBody): number => {
    writeOut(io, isJson(parsed.flags), body as Record<string, unknown>, backupStatusText(body));
    return body.folderError || body.last?.ok === false ? 1 : 0;
  };
  if (sub === "status") return print((await callApi(base, "", "GET", "/api/backups")).json as BackupStatusBody);
  if (sub === "now") return print((await callApi(base, "", "POST", "/api/backups/run", {})).json as BackupStatusBody);
  if (sub === "set") {
    const folder = flagString(parsed.flags, "folder");
    const every = flagString(parsed.flags, "every");
    const keep = flagString(parsed.flags, "keep");
    const payload: Record<string, unknown> = {};
    if (folder !== undefined) payload.folder = folder;
    if (every !== undefined) payload.every = every;
    if (keep !== undefined) payload.keep = Number(keep);
    if (Object.keys(payload).length === 0) {
      throw new CliError("Usage: nerdgram backup set [--folder <path>] [--every daily|weekly|off] [--keep n]");
    }
    return print((await callApi(base, "", "POST", "/api/backups/settings", payload)).json as BackupStatusBody);
  }
  if (sub === "restore") {
    let name = parsed.positionals[1];
    if (!name) throw new CliError("Usage: nerdgram backup restore <name|latest> [--in-place [--yes]]");
    if (name === "latest") {
      const status = (await callApi(base, "", "GET", "/api/backups")).json as BackupStatusBody;
      const newest = (status.backups ?? []).find((item) => item.manifest && !item.beforeRestore);
      if (!newest) throw new CliError(status.folderError || "There are no backups to restore.");
      name = newest.name;
    }
    const inPlace = parsed.flags.get("in-place") === true;
    if (inPlace && parsed.flags.get("yes") !== true) {
      const preview = (await callApi(base, "", "POST", "/api/backups/preview", { name })).json as {
        added: number; changed: number; same: number; onlyHere: number; settings: number; open: string[];
      };
      writeOut(
        io,
        isJson(parsed.flags),
        preview as unknown as Record<string, unknown>,
        [
          `${name}`,
          `Would add ${preview.added} and replace ${preview.changed} library files, and write ${preview.settings} settings, template, history, and Trash files.`,
          `${preview.same} files are the same. ${preview.onlyHere} files that are only here stay.`,
          preview.open.length > 0 ? `Open in an editor, close first: ${preview.open.join(", ")}` : "",
          "Nothing was changed. Run it again with --yes to restore. A safety backup is made first.",
        ].filter(Boolean).join("\n") + "\n",
      );
      return 0;
    }
    const result = (await callApi(base, "", "POST", "/api/backups/restore", { name, mode: inPlace ? "replace" : "copy" })).json as {
      written: number; folder: string | null; safetyBackup: string | null;
    };
    writeOut(
      io,
      isJson(parsed.flags),
      result as unknown as Record<string, unknown>,
      result.folder
        ? `Restored ${result.written} ${result.written === 1 ? "file" : "files"} into ${result.folder}.\n`
        : inPlace
          ? `Restored ${result.written} library ${result.written === 1 ? "file" : "files"}. The library before this is in ${result.safetyBackup}.\n`
          : "That backup has no library files.\n",
    );
    return 0;
  }
  throw new CliError("Usage: nerdgram backup status|now|set|restore. Run nerdgram help for the options.");
}

type HttpsAnswer = {
  active: boolean;
  source: "environment" | "settings" | null;
  certificate: { subject: string; issuer: string; names: string[]; validTo: string; fingerprint: string; selfSigned: boolean; expired: boolean } | null;
  generated: { autoRenew: boolean; renewsAt: string } | null;
  renewalProblem: string | null;
  autoRenewProblem: string | null;
};

function httpsText(status: HttpsAnswer): string {
  const { certificate, generated } = status;
  if (!status.active || !certificate) return "HTTPS is off. NerdGram uses plain HTTP.";
  return [
    "HTTPS is on. Plain HTTP is refused.",
    `  Issued to:   ${certificate.subject}`,
    `  Issued by:   ${certificate.selfSigned ? "itself (self-signed)" : certificate.issuer}`,
    `  Works for:   ${certificate.names.join(", ")}`,
    `  ${certificate.expired ? "Expired:    " : "Valid until:"} ${certificate.validTo.slice(0, 10)}`,
    ...(generated ? [`  Renewal:     ${generated.autoRenew ? `automatic, on ${generated.renewsAt.slice(0, 10)}` : "by hand, with nerdgram https renew"}`] : []),
    ...(status.source === "environment" ? ["  Set by:      the NERDGRAM_TLS_ variables"] : []),
    `  SHA-256:     ${certificate.fingerprint}`,
    ...[status.renewalProblem, status.autoRenewProblem].flatMap((problem) => (problem ? [`  Problem:     ${problem}`] : [])),
  ].join("\n");
}

async function httpsCommand(parsed: Parsed, io: Io): Promise<number> {
  const [sub, ...rest] = parsed.positionals;
  const { base } = configOf(parsed.flags, io.env);
  const autoRenew = parsed.flags.get("auto-renew") === true;
  const keySize = flagString(parsed.flags, "key-size");
  if (sub !== "make" && (autoRenew || keySize !== undefined)) throw new CliError("--auto-renew and --key-size are only for nerdgram https make.");
  const show = (status: HttpsAnswer, before = "") => {
    writeOut(io, isJson(parsed.flags), status, `${before}${httpsText(status)}\n`);
    return status.renewalProblem || status.autoRenewProblem ? 1 : 0;
  };
  const call = async (method: string, path: string, body?: Record<string, unknown>) => (await callApi(base, "", method, path, body)).json as HttpsAnswer;
  /** NerdGram can make its own again. Anyone else's key would be gone. */
  const mayReplace = async () => {
    if (parsed.flags.get("yes") === true) return;
    const now = await call("GET", "/api/https");
    if (now.source === "settings" && !now.generated) {
      throw new CliError(`This deletes the certificate for ${now.certificate?.subject} and its private key. NerdGram did not make it and cannot bring it back. Run it again with --yes to go on.`);
    }
  };
  if (sub === "make") {
    if (keySize !== undefined && !/^\d+$/.test(keySize)) throw new CliError("--key-size has to be 2048, 3072, 4096, or 8192.");
    const names = rest.flatMap((item) => item.split(",")).map((item) => item.trim()).filter(Boolean);
    await mayReplace();
    return show(await call("POST", "/api/https/generate", { names, autoRenew, ...(keySize === undefined ? {} : { keySize: Number(keySize) }) }));
  }
  if (sub === "auto-renew" && rest.length === 1 && (rest[0] === "on" || rest[0] === "off")) {
    return show(await call("PUT", "/api/https/auto-renew", { enabled: rest[0] === "on" }));
  }
  if (rest.length === 0) {
    if (sub === "status") return show(await call("GET", "/api/https"));
    if (sub === "renew") {
      const now = await call("GET", "/api/https");
      if (!now.generated) throw new CliError("NerdGram did not make this certificate, so it cannot renew it. Replace it in Settings, or replace its files.");
      return show(await call("POST", "/api/https/generate", {}), "Renewed. Browsers ask about the new certificate once.\n");
    }
    if (sub === "off") {
      await mayReplace();
      return show(await call("DELETE", "/api/https"));
    }
  }
  throw new CliError("Usage: nerdgram https status|make|renew|auto-renew on|off|off. Run nerdgram help for the options.");
}

type TrustedItem = { subject: string; issuer: string; fingerprint: string; validTo: string; expired: boolean; authority: boolean };

function trustedText(item: TrustedItem): string {
  return [
    item.subject,
    `  Issued by:   ${item.issuer}`,
    `  Trusts:      ${item.authority ? "every server this authority signed" : "only the server that uses this certificate"}`,
    `  ${item.expired ? "Expired:    " : "Valid until:"} ${item.validTo.slice(0, 10)}`,
    `  SHA-256:     ${item.fingerprint}`,
  ].join("\n");
}

async function trustCommand(parsed: Parsed, io: Io): Promise<number> {
  const [sub, target] = parsed.positionals;
  const { base } = configOf(parsed.flags, io.env);
  const json = isJson(parsed.flags);
  if (sub === "list") {
    const body = (await callApi(base, "", "GET", "/api/trusted-servers")).json as { certificates: TrustedItem[]; problem: string | null };
    const list = body.certificates.length > 0 ? body.certificates.map(trustedText).join("\n\n") : "No certificates were added. NerdGram trusts the public authorities that come with Node.js.";
    writeOut(io, json, body as Record<string, unknown>, `${body.problem ? `${body.problem}\n\n` : ""}${list}\n`);
    return body.problem ? 1 : 0;
  }
  if (sub === "add") {
    if (!target) throw new CliError("Usage: nerdgram trust add <file|-> [--yes]");
    const file = target === "-" ? (io.stdin === undefined ? await readStdinBytes() : Buffer.from(io.stdin)) : await fs.readFile(target).catch((err: NodeJS.ErrnoException) => {
      throw new CliError(`Could not read ${target} (${err.code ?? "error"}).`);
    });
    const payload = { certificate: file.toString("base64") };
    if (parsed.flags.get("yes") !== true) {
      const found = (await callApi(base, "", "POST", "/api/trusted-servers/check", payload)).json as { certificates: TrustedItem[] };
      writeOut(io, json, found, `${found.certificates.map(trustedText).join("\n\n")}\n\nNothing was changed. Compare the fingerprint with the one from the server's owner, then run it again with --yes.\n`);
      return 0;
    }
    const result = (await callApi(base, "", "POST", "/api/trusted-servers", payload)).json as { added: TrustedItem[] };
    writeOut(io, json, result, `Trusted now, with no restart:\n${result.added.map(trustedText).join("\n\n")}\n`);
    return 0;
  }
  if (sub === "remove") {
    const id = (target ?? "").replaceAll(":", "");
    if (!/^[0-9a-f]{64}$/i.test(id)) throw new CliError("Usage: nerdgram trust remove <fingerprint>. nerdgram trust list shows the SHA-256 fingerprints.");
    const result = (await callApi(base, "", "DELETE", `/api/trusted-servers/${id}`)).json as { removed: TrustedItem; restartNeeded: boolean };
    writeOut(io, json, result, `Removed ${result.removed.subject}.${result.restartNeeded ? " Restart NerdGram to finish." : ""}\n`);
    return 0;
  }
  throw new CliError("Usage: nerdgram trust list|add|remove. Run nerdgram help for the options.");
}

async function templateCommand(parsed: Parsed, io: Io): Promise<void> {
  const sub = parsed.positionals[0] ?? "";
  const target = parsed.positionals[1] ?? "";
  const templates = await import("./templates.js");
  try {
    if (sub === "save") {
      if (!target) throw new CliError("Usage: nerdgram template save <diagram> [--name name] [--replace]");
      const created = await templates.createUserTemplate({
        path: target,
        name: flagString(parsed.flags, "name"),
        replace: parsed.flags.get("replace") === true,
      });
      writeOut(
        io,
        isJson(parsed.flags),
        { id: created.id, origin: created.origin, title: created.title, category: created.category },
        `Saved template ${created.id}`,
      );
      return;
    }
    if (sub === "rm" || sub === "delete") {
      if (!target) throw new CliError("Usage: nerdgram template rm <id>");
      await templates.deleteUserTemplate(target);
      writeOut(io, isJson(parsed.flags), { id: target }, `Deleted template ${target}`);
      return;
    }
    throw new CliError("Usage: nerdgram template save <diagram> | nerdgram template rm <id>");
  } catch (err) {
    if (err instanceof CliError) throw err;
    const status = err && typeof err === "object" && "status" in err && typeof (err as { status?: unknown }).status === "number"
      ? (err as { status: number }).status
      : undefined;
    const message = err instanceof Error ? err.message : String(err);
    throw new CliError(message, status);
  }
}

async function shutdownCli(): Promise<void> {
  if (!renderModule) return;
  const { closeRenderer } = await renderModule;
  await closeRenderer();
}

class CliError extends Error {
  readonly status: number | undefined;
  readonly details: Record<string, unknown> | undefined;
  readonly usage: boolean;
  constructor(message: string, status?: number, details?: Record<string, unknown>, usage = false) {
    super(message);
    this.status = status;
    this.details = details;
    this.usage = usage;
  }
}

function usageError(message: string): CliError {
  return new CliError(message, undefined, { code: "usage" }, true);
}

/** HTTP status when the failure has one. Usage and local failures have none. */
function failureStatus(err: unknown): number | null {
  if (err instanceof CliError && typeof err.status === "number") return err.status;
  if (err && typeof err === "object" && "status" in err && typeof (err as { status: unknown }).status === "number") {
    return (err as { status: number }).status;
  }
  return null;
}

function failureCode(err: unknown): string | undefined {
  if (err instanceof CliError) {
    const fromDetails = err.details?.code;
    if (typeof fromDetails === "string" && fromDetails.trim()) return fromDetails;
    if (err.usage) return "usage";
  }
  return undefined;
}

type RowIssue = { row?: unknown; message?: unknown; path?: unknown };

/** Lines for the row and field errors a generate or refresh response includes. */
export function formatRowIssues(errors: unknown): string[] {
  if (!Array.isArray(errors)) return [];
  const lines: string[] = [];
  for (const item of errors) {
    if (!item || typeof item !== "object") continue;
    const issue = item as RowIssue;
    if (typeof issue.message !== "string" || !issue.message.trim()) continue;
    const message = issue.message.trim();
    const field = typeof issue.path === "string" ? issue.path.trim() : "";
    if (field && !message.includes(field)) {
      lines.push(`${field}: ${message}`);
      continue;
    }
    const row = typeof issue.row === "number" ? issue.row : 0;
    if (row > 0 && !message.toLowerCase().includes(`row ${row}`)) {
      lines.push(`row ${row}: ${message}`);
      continue;
    }
    lines.push(message);
  }
  return lines;
}

function parseArgs(argv: string[]): Parsed {
  const flags = new Map<string, string | boolean>();
  const positionals: string[] = [];
  let command = "";
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--") {
      positionals.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const rawName = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      const name = rawName === "o" ? "output" : rawName === "q" ? "quiet" : rawName === "v" ? "version" : rawName;
      if (BOOL_FLAGS.has(rawName) && eq === -1) {
        flags.set(name, true);
        continue;
      }
      const value = eq === -1 ? argv[index + 1] : arg.slice(eq + 1);
      if (eq === -1) index += 1;
      if (value == null || value.startsWith("-")) throw new CliError(`Missing value for --${rawName}`);
      flags.set(name, BOOL_FLAGS.has(rawName) ? value !== "false" : value);
      continue;
    }
    if (arg === "-h") {
      flags.set("help", true);
      continue;
    }
    if (arg === "-q") {
      flags.set("quiet", true);
      continue;
    }
    if (arg === "-v") {
      flags.set("version", true);
      continue;
    }
    if (arg === "-o") {
      const value = argv[index + 1];
      index += 1;
      if (value == null || value.startsWith("-")) throw new CliError("Missing value for -o");
      flags.set("output", value);
      continue;
    }
    if (!command) command = arg;
    else positionals.push(arg);
  }
  return { command, positionals, flags };
}

function flagString(flags: Parsed["flags"], name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === "string" ? value : undefined;
}

function isJson(flags: Parsed["flags"]): boolean {
  return flags.get("json") === true;
}

let quietOutput = false;

function writeOut(io: Io, json: boolean, payload: Record<string, unknown>, human: string, ok = true): void {
  if (json) io.stdout(`${JSON.stringify({ ok, ...payload })}\n`);
  else if (!quietOutput) io.stdout(human.endsWith("\n") ? human : `${human}\n`);
}

function assertCommandArgs(parsed: Parsed): void {
  const allowed = COMMAND_FLAGS[parsed.command];
  if (!allowed) return;
  for (const name of parsed.flags.keys()) {
    if (GLOBAL_FLAGS.has(name) || allowed.includes(name)) continue;
    throw usageError(`Unknown flag --${name}. Run nerdgram ${parsed.command} --help.`);
  }
  const max = MAX_POSITIONALS[parsed.command] ?? 0;
  if (parsed.positionals.length > max) {
    throw usageError(`Unexpected argument ${parsed.positionals[max]}. Run nerdgram ${parsed.command} --help.`);
  }
}

function configOf(flags: Parsed["flags"], env: NodeJS.ProcessEnv): { base: string; token: string } {
  const explicit = flagString(flags, "url") ?? env.NERDGRAM_URL?.trim();
  const base = trimTrailingSlashes(explicit && explicit.length > 0 ? explicit : `http://127.0.0.1:${localListenPort(env)}`);
  const token = flagString(flags, "token") ?? env.NERDGRAM_TOKEN ?? "";
  return { base, token };
}

function requireToken(token: string): string {
  if (!token.trim()) throw new CliError("Set NERDGRAM_TOKEN or pass --token.");
  return token.trim();
}

async function callApi(
  base: string,
  token: string,
  method: string,
  apiPath: string,
  body?: unknown,
): Promise<{ status: number; json: unknown; bytes: Buffer; contentType: string; view: string | null; problems: number }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined || method !== "GET") headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await localFetch(`${base}${apiPath}`, {
      method,
      headers,
      body: body === undefined ? (method === "GET" ? undefined : "{}") : JSON.stringify(body),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new CliError(`Could not reach ${base}. ${message}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get("content-type") ?? "";
  let json: unknown = undefined;
  if (contentType.includes("json") || (!contentType.includes("image/") && bytes.length > 0 && bytes[0] === 0x7b)) {
    try {
      json = JSON.parse(bytes.toString("utf8")) as unknown;
    } catch {
      json = undefined;
    }
  }
  if (!response.ok) {
    const record = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
    const summary = typeof record.error === "string" ? record.error : `Request failed (${response.status})`;
    const rows = formatRowIssues(record.errors);
    const message = rows.length > 0 ? `${summary}\n${rows.join("\n")}` : summary;
    throw new CliError(message, response.status, record);
  }
  const viewHeader = response.headers.get("x-nerdgram-view");
  let view: string | null = null;
  try {
    view = viewHeader ? decodeURIComponent(viewHeader) : null;
  } catch {
    view = null;
  }
  return { status: response.status, json, bytes, contentType, view, problems: Number(response.headers.get("x-nerdgram-problems")) || 0 };
}

function formatOf(output: string): RenderFormat | "html" {
  const lower = output.toLowerCase();
  if (lower.endsWith(".svg")) return "svg";
  if (lower.endsWith(".png")) return "png";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  throw new CliError("The output file must end in .svg, .png, or .html.");
}

async function pathExists(file: string): Promise<boolean> {
  try {
    const stat = await fs.stat(file);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function siteCommand(parsed: Parsed, io: Io): Promise<number> {
  const [sub, itemPath, ...rest] = parsed.positionals;
  if ((sub !== "show" && sub !== "export" && sub !== "link") || !itemPath) throw usageError("Usage: nerdgram site show <site package> | nerdgram site link <site package> | nerdgram site export <site package> -o out.zip");
  if (toolKindOfPath(itemPath) !== "sites") throw usageError("site needs a site package, a path that ends in .site.json.");
  const { base, token } = configOf(parsed.flags, io.env);
  if (sub === "show") {
    const result = await callApi(base, requireToken(token), "GET", `/api/v1/sites/overview?path=${encodeURIComponent(itemPath)}`);
    const body = result.json as SiteOverview & { name: string };
    writeOut(io, isJson(parsed.flags), body, siteLines(body).join("\n"));
    return 0;
  }
  if (sub === "link") return await siteLinkCommand(parsed, io, itemPath, rest, base, requireToken(token));
  const output = flagString(parsed.flags, "output");
  if (!output) throw usageError("site export needs -o out.zip or -o out.tar.gz.");
  const lower = output.toLowerCase();
  const format = lower.endsWith(".zip") ? "zip" : lower.endsWith(".tar.gz") || lower.endsWith(".tgz") ? "tar.gz" : null;
  if (!format) throw usageError("The output file must end in .zip, .tar.gz, or .tgz.");
  const params = new URLSearchParams({
    path: itemPath,
    format,
    originals: parsed.flags.get("no-originals") === true ? "0" : "1",
    data: parsed.flags.get("with-data") === true ? "1" : "0",
  });
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/sites/export?${params.toString()}`);
  await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
  await fs.writeFile(output, result.bytes);
  const lines = [`Wrote ${output}`];
  if (result.problems > 0) lines.push(`${result.problems} ${result.problems === 1 ? "document has" : "documents have"} no copy or could not be read. manifest.json in the archive says why.`);
  writeOut(io, isJson(parsed.flags), { path: itemPath, output, format, bytes: result.bytes.length, problems: result.problems }, lines.join("\n"), result.problems === 0);
  return result.problems > 0 ? 1 : 0;
}

/** With nothing chosen this lists the missing links and changes nothing. */
async function siteLinkCommand(parsed: Parsed, io: Io, sitePath: string, chosen: readonly string[], base: string, token: string): Promise<number> {
  const suggested = parsed.flags.get("suggested") === true;
  if (!suggested && chosen.length === 0) {
    const { unlinked } = (await callApi(base, token, "GET", `/api/v1/sites/overview?path=${encodeURIComponent(sitePath)}`)).json as SiteOverview;
    const lines = unlinked.flatMap((link) => [`${link.from} to ${link.to}`, `  ${joined(link.match, link.checks, link.suggested && "suggested")}`, ...(link.reason ? [`  ${link.reason}`] : [])]);
    writeOut(io, isJson(parsed.flags), { unlinked }, lines.length > 0 ? lines.join("\n") : "Every document here that can check another is linked.");
    return 0;
  }
  if (suggested ? chosen.length > 0 : chosen.length !== 2) throw usageError("site link needs two documents of the site package, or --suggested.");
  const [from, to] = chosen;
  const body = (await callApi(base, token, "POST", "/api/v1/sites/link", { path: sitePath, ...(suggested ? { suggested } : { links: [{ from, to }] }) })).json as SiteLinkResult;
  const lines = [
    ...body.linked.map((link) => `Linked ${link.from} to ${link.to}`),
    ...body.skipped.map((item) => `Skipped ${item.path}: ${item.reason}`),
    ...body.problems.map((item) => `${item.path}: ${item.count} ${item.count === 1 ? "problem" : "problems"} to check`),
  ];
  writeOut(io, isJson(parsed.flags), body, lines.length > 0 ? lines.join("\n") : "Nothing to link.");
  return body.skipped.length > 0 ? 1 : 0;
}

function siteLines(body: SiteOverview & { name: string }): string[] {
  const lines = [joined(body.name, body.path)];
  const section = (title: string, total: number, rows: string[]) => {
    if (total === 0) return;
    lines.push("", `${title} (${total})`, ...rows.map((row) => `  ${row}`));
    if (total > rows.length) lines.push(`  … ${total - rows.length} more`);
  };
  section(
    "Documents",
    body.items.length,
    body.items.map((item) => joined(item.path, item.rows && `${item.rows.chosen} of ${item.rows.total} ${item.rows.noun}`, item.status !== "ok" && (item.message || item.status))),
  );
  section("Circuits", body.circuits.total, body.circuits.rows.map((row) => joined(row.circuitId, row.carrier, row.bandwidth, row.status)));
  section("Subnets", body.subnets.total, body.subnets.rows.map((row) => joined(row.prefix, row.name, row.location)));
  section("VLANs", body.vlans.total, body.vlans.rows.map((row) => joined(row.vlanId, row.name)));
  section("Upcoming changes", body.changes.length, body.changes.map((row) => joined(row.changeNumber, row.name, row.state, row.running && "in progress", row.plannedStart, !row.linked && "not in the site package")));
  section("Suggested documents", body.suggestions.length, body.suggestions.map((item) => joined(item.path, item.reasons.join(", "))));
  section("Not linked to each other", body.unlinked.length, body.unlinked.map((link) => `${link.from} to ${link.to}`));
  return lines;
}

async function renderCommand(parsed: Parsed, io: Io): Promise<void> {
  const target = parsed.positionals[0];
  const output = flagString(parsed.flags, "output");
  if (!target) throw new CliError("render needs a file or a workspace path.");
  if (!output) throw new CliError("render needs -o out.svg, -o out.png, or -o out.html.");
  const outputFormat = formatOf(output);
  const format: RenderFormat = outputFormat === "html" ? "svg" : outputFormat;
  const server = parsed.flags.get("server") === true;
  const onDisk = await pathExists(target);
  if (server && onDisk && outputFormat !== "html") {
    throw new CliError(
      `${target} is a file on this computer. Drop --server to render it here. --server renders a workspace path such as Sites/Campus.mmd on the NerdGram server.`,
    );
  }
  const local = onDisk && (outputFormat === "html" || !server);
  const lensRequest = { lens: flagString(parsed.flags, "lens"), view: flagString(parsed.flags, "view") };
  let viewName: string | null = null;
  let bytes: Buffer;
  if (outputFormat === "html" || local) {
    const source = onDisk ? await fs.readFile(target, "utf8") : await workspaceSource(parsed, io, target);
    const { planLensRender } = await import("./diagramLens.js");
    const planned = planLensRender(source, lensRequest);
    if (!planned.ok) throw new CliError(planned.error);
    const plan = planned.plan;
    viewName = plan?.name ?? null;
    const lens = plan ? { lens: { dim: plan.dim, caption: plan.caption } } : {};
    const { renderDiagram } = await loadRender();
    if (outputFormat === "html") {
      const rendered = await renderDiagram({ source, format: "svg", ...lens });
      bytes = Buffer.from(await shareHtml(rendered.body.toString("utf8"), source, target), "utf8");
    } else {
      bytes = (await renderDiagram({ source, format, ...lens })).body;
    }
  } else {
    const { base, token } = configOf(parsed.flags, io.env);
    let result: Awaited<ReturnType<typeof callApi>>;
    try {
      result = await callApi(base, requireToken(token), "POST", "/api/v1/render", {
        path: target,
        format,
        ...(lensRequest.lens ? { lens: lensRequest.lens } : {}),
        ...(lensRequest.view ? { view: lensRequest.view } : {}),
      });
    } catch (err) {
      if (err instanceof CliError && err.status === 404) {
        throw new CliError(
          `No diagram named ${target} is in the workspace. --server uses a workspace path such as Sites/Campus.mmd. To render a file on this computer, drop --server.`,
          404,
        );
      }
      throw err;
    }
    bytes = result.bytes;
    viewName = result.view;
  }
  await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
  await fs.writeFile(output, bytes);
  writeOut(
    io,
    isJson(parsed.flags),
    { output, format: outputFormat, bytes: bytes.length, offline: local, ...(viewName ? { view: viewName } : {}) },
    viewName ? `Wrote ${output} (${viewName})` : `Wrote ${output}`,
  );
}

async function workspaceSource(parsed: Parsed, io: Io, target: string): Promise<string> {
  const { base, token } = configOf(parsed.flags, io.env);
  let result: Awaited<ReturnType<typeof callApi>>;
  try {
    result = await callApi(
      base,
      requireToken(token),
      "GET",
      `/api/v1/diagrams/content?path=${encodeURIComponent(target)}`,
    );
  } catch (err) {
    if (err instanceof CliError && err.status === 404) {
      throw new CliError(
        `No diagram named ${target} is in the workspace. --server uses a workspace path such as Sites/Campus.mmd. To render a file on this computer, drop --server.`,
        404,
      );
    }
    throw err;
  }
  const content = (result.json as { content?: unknown }).content;
  if (typeof content !== "string") throw new CliError(`No diagram named ${target} is in the workspace.`, 404);
  return content;
}

async function shareHtml(svg: string, source: string, target: string): Promise<string> {
  const { buildShareHtml, shareForeground, sharePageBackground } = await import("./shareHtml.js");
  const { diagramInitConfig, parseDiagram } = await import("./frontMatter.js");
  const base = path.basename(target, path.extname(target)) || "diagram";
  const parsed = source ? parseDiagram(source) : null;
  const configured = source ? diagramInitConfig(source).theme : undefined;
  const theme = typeof configured === "string" ? configured : parsed?.theme;
  const background = sharePageBackground(theme, parsed?.themeVariables);
  const foreground = shareForeground(background);
  return buildShareHtml({
    title: parsed?.title?.trim() || base,
    description: parsed?.description,
    svg,
    background,
    foreground,
  });
}

async function clusterCommand(parsed: Parsed, io: Io): Promise<void> {
  const target = parsed.positionals[0];
  if (!target) throw new CliError("cluster needs a .mmd file on this computer.");
  if (!(await pathExists(target))) {
    throw new CliError(`${target} is not a file on this computer. cluster reads a local file and does not call the server.`);
  }
  const source = await fs.readFile(target, "utf8");
  const { applyClusters, suggestClusters } = await import("./cluster.js");
  const suggestion = suggestClusters(source);
  const accept = flagString(parsed.flags, "accept");
  const lines = suggestion.proposals.flatMap((proposal) => [
    `${proposal.id}  ${proposal.title} (${proposal.nodeIds.length})`,
    ...proposal.nodeIds.map((id, index) => `  ${id}  ${proposal.labels[index] ?? id}`),
  ]);
  if (!accept) {
    const human = [
      ...lines,
      suggestion.note,
      suggestion.proposals.length > 0 ? "Nothing was written. Pass --accept <id> -o out.mmd to write a copy." : "",
    ]
      .filter(Boolean)
      .join("\n");
    writeOut(io, isJson(parsed.flags), { ...suggestion, output: null }, human);
    return;
  }
  const output = flagString(parsed.flags, "output");
  if (!output) throw new CliError("cluster --accept needs -o so the original file stays unchanged.");
  const ids =
    accept.trim().toLowerCase() === "all"
      ? suggestion.proposals.map((proposal) => proposal.id)
      : accept.split(",").map((item) => item.trim()).filter(Boolean);
  const known = new Set(suggestion.proposals.map((proposal) => proposal.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length > 0) throw new CliError(`Unknown group ${unknown.join(", ")}.`);
  const applied = applyClusters(source, ids);
  await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
  await fs.writeFile(output, applied.source.endsWith("\n") ? applied.source : `${applied.source}\n`, "utf8");
  const skippedLines = applied.skipped.map((item) => `Skipped ${item.id}. ${item.reason}`);
  const wrote = applied.accepted.length > 0 ? `Wrote ${output}` : `Nothing was added. Wrote ${output} unchanged.`;
  writeOut(
    io,
    isJson(parsed.flags),
    { ...suggestion, accepted: applied.accepted, skipped: applied.skipped, output },
    [wrote, ...skippedLines].filter(Boolean).join("\n"),
  );
}

async function listCommand(parsed: Parsed, io: Io): Promise<void> {
  const { base, token } = configOf(parsed.flags, io.env);
  const folder = parsed.positionals[0] ?? "";
  const query = new URLSearchParams({ path: folder });
  const limit = flagString(parsed.flags, "limit");
  const cursor = flagString(parsed.flags, "cursor");
  if (limit) query.set("limit", limit);
  if (cursor) query.set("cursor", cursor);
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/diagrams?${query.toString()}`);
  const body = result.json as {
    path?: string;
    folders?: { path: string }[];
    files?: { path: string }[];
    nextCursor?: string | null;
    total?: number;
  };
  const lines = [
    ...(body.folders ?? []).map((item) => `${item.path}/`),
    ...(body.files ?? []).map((item) => item.path),
  ];
  writeOut(
    io,
    isJson(parsed.flags),
    {
      path: body.path ?? folder,
      folders: body.folders ?? [],
      files: body.files ?? [],
      ...(body.total != null ? { nextCursor: body.nextCursor ?? null, total: body.total } : {}),
    },
    lines.join("\n") || "(empty)",
  );
}

async function searchCommand(parsed: Parsed, io: Io): Promise<void> {
  const query = parsed.positionals.join(" ").trim();
  if (!query) throw new CliError("search needs a query.");
  const { base, token } = configOf(parsed.flags, io.env);
  const auth = requireToken(token);
  const limit = flagString(parsed.flags, "limit");
  const cursor = flagString(parsed.flags, "cursor");
  const all = parsed.flags.get("all") === true;
  type SearchBody = {
    hits?: { path: string; line: number | null; snippet: string }[];
    nextCursor?: string | null;
    total?: number;
  };
  const load = async (pageLimit: string | undefined, pageCursor: string | undefined) => {
    const params = new URLSearchParams({ q: query });
    if (pageLimit) params.set("limit", pageLimit);
    if (pageCursor) params.set("cursor", pageCursor);
    const result = await callApi(base, auth, "GET", `/api/v1/search?${params.toString()}`);
    return result.json as SearchBody;
  };
  if (!all) {
    const body = await load(limit, cursor);
    const lines = (body.hits ?? []).map((hit) => `${hit.path}:${hit.line ?? 1}: ${hit.snippet}`);
    writeOut(
      io,
      isJson(parsed.flags),
      {
        query,
        hits: body.hits ?? [],
        ...(body.total != null ? { nextCursor: body.nextCursor ?? null, total: body.total } : {}),
      },
      lines.join("\n") || "(no matches)",
    );
    return;
  }
  const pageLimit = limit ?? "100";
  const hits: NonNullable<SearchBody["hits"]> = [];
  let pageCursor = cursor;
  let total: number | undefined;
  for (let page = 0; page < 1000; page += 1) {
    const body = await load(pageLimit, pageCursor);
    hits.push(...(body.hits ?? []));
    if (body.total != null) total = body.total;
    if (!body.nextCursor) break;
    pageCursor = body.nextCursor;
  }
  const lines = hits.map((hit) => `${hit.path}:${hit.line ?? 1}: ${hit.snippet}`);
  writeOut(
    io,
    isJson(parsed.flags),
    { query, hits, nextCursor: null, total: total ?? hits.length },
    lines.join("\n") || "(no matches)",
  );
}

async function findCommand(parsed: Parsed, io: Io): Promise<void> {
  const query = parsed.positionals.join(" ").trim();
  if (!query) throw new CliError("find needs a value.");
  const { base, token } = configOf(parsed.flags, io.env);
  const params = new URLSearchParams({ q: query });
  const kinds = flagString(parsed.flags, "kinds");
  if (kinds) params.set("kinds", kinds);
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/find?${params.toString()}`);
  type FindBody = {
    query: string;
    as: string;
    truncated: boolean;
    documents: {
      kind: string;
      path: string;
      name: string;
      more: number;
      matches: { where: string; field: string; value: string; target?: { line?: number } }[];
    }[];
  };
  const body = result.json as FindBody;
  const lines: string[] = [];
  for (const doc of body.documents ?? []) {
    lines.push(`${doc.path} [${doc.kind}]`);
    for (const match of doc.matches) {
      const where = match.target?.line ? `line ${match.target.line}` : match.where;
      lines.push(`  ${where} · ${match.field}: ${match.value}`);
    }
    if (doc.more > 0) lines.push(`  … ${doc.more} more`);
  }
  if (body.truncated) lines.push("More documents match. Narrow the value or use --kinds.");
  writeOut(io, isJson(parsed.flags), body, lines.join("\n") || "(no matches)");
}

/** The warnings a tool document's editor shows. Any warning exits 1, so a job can fail on it. */
async function checkCommand(parsed: Parsed, io: Io): Promise<number> {
  const itemPath = parsed.positionals[0];
  if (!itemPath) throw usageError("check needs a document path.");
  const kind = toolKindOfPath(itemPath);
  if (!kind) throw usageError(`check reads a file that ends in ${toolExtensionsText()}. Use lint for a diagram.`);
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/${kind}/check?path=${encodeURIComponent(itemPath)}`);
  const body = result.json as { path: string; warnings: { message: string }[] };
  const clean = body.warnings.length === 0;
  const lines = body.warnings.map((warning) => `${body.path}: ${warning.message}`);
  writeOut(io, isJson(parsed.flags), body, lines.join("\n") || "No problems.", clean);
  return clean ? 0 : 1;
}

function joined(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(" · ");
}

function impactLines(report: ImpactReport): string[] {
  const { subjects, totals } = report;
  const lines = subjects.map((subject) => joined(subject.name, subject.detail, subject.path));
  const section = (title: string, total: number, rows: string[]) => {
    if (total === 0) return;
    lines.push("", `${title} (${total})`, ...rows.map((row) => `  ${row}`));
    if (total > rows.length) lines.push(`  … ${total - rows.length} more`);
  };
  const outcomes = { down: "loses power", stays: "stays up", check: "check" } as const;
  section(
    "Power",
    totals.power,
    report.power.map((item) =>
      joined(item.name, item.rack, outcomes[item.outcome], item.keeps.length > 0 && `still fed by ${item.keeps.join(", ")}`, item.why),
    ),
  );
  section(
    "Devices",
    totals.devices,
    report.devices.map((item) => joined(item.name, item.rack, `loses ${item.lostCount}, keeps ${item.keeps}`)),
  );
  section(
    "Circuits",
    totals.circuits,
    report.circuits.map((item) => joined(item.id, item.carrier, item.status, item.why, !item.listed && "in no circuit inventory")),
  );
  section(
    "Cabling",
    totals.cabling,
    report.cabling.map((item) => joined(item.where, `${item.from || "?"} to ${item.to || "?"}`, item.status, item.document)),
  );
  section(
    "Addresses",
    totals.addresses,
    report.addresses.map((item) => joined(item.address, item.device, item.interface, item.hostname, item.document)),
  );
  section("Documents", totals.documents, report.documents.map((item) => joined(item.path, `${item.count} ${item.count === 1 ? "use" : "uses"}`)));
  if (lines.length === subjects.length) lines.push(`Nothing recorded depends on ${subjects.length === 1 ? "it" : "them"}.`);
  if (report.notes.length > 0) lines.push("", ...report.notes.map((note) => `Note: ${note}`));
  return lines;
}

async function impactCommand(parsed: Parsed, io: Io): Promise<void> {
  // A plus sign on its own starts another item.
  const items: { kind: string; path: string; id: string }[] = [];
  let words: string[] = [];
  for (const word of [...parsed.positionals, "+"]) {
    if (word !== "+") {
      words.push(word);
      continue;
    }
    const [kind, itemPath, ...rest] = words;
    const id = rest.join(" ").trim();
    if (!kind || !itemPath || !id) throw usageError("impact needs a kind, a document path, and a name for each item.");
    items.push({ kind, path: itemPath, id });
    words = [];
  }
  const { base, token } = configOf(parsed.flags, io.env);
  const runbook = parsed.flags.get("runbook");
  if (typeof runbook === "string") {
    const body = (await callApi(base, requireToken(token), "POST", "/api/v1/impact/runbook", { path: runbook, items })).json as { path: string; steps: number };
    writeOut(io, isJson(parsed.flags), body, `Created ${body.path} with ${body.steps} ${body.steps === 1 ? "step" : "steps"}.`);
    return;
  }
  const params = new URLSearchParams(items.flatMap((item) => [["kind", item.kind], ["path", item.path], ["id", item.id]]));
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/impact?${params.toString()}`);
  const body = result.json as ImpactReport;
  writeOut(io, isJson(parsed.flags), body, impactLines(body).join("\n"));
}

async function traceCommand(parsed: Parsed, io: Io): Promise<number> {
  const [itemPath, ...rest] = parsed.positionals;
  const cable = rest.join(" ").trim();
  if (!itemPath || !cable) throw usageError("trace needs a cable map path and a cable or port.");
  const { base, token } = configOf(parsed.flags, io.env);
  const params = new URLSearchParams({ path: itemPath, cable });
  const strand = flagString(parsed.flags, "strand");
  if (strand !== undefined) {
    if (!/^[1-9]\d*$/.test(strand)) throw usageError("--strand must be a strand number, such as 7.");
    params.set("strand", strand);
    const traced = await callApi(base, requireToken(token), "GET", `/api/v1/cablemaps/trace?${params.toString()}`);
    const { traceLines, traceSummary } = await import("./cableMap/fiber.js");
    const trace = traced.json as Omit<StrandTrace, "warning"> & { warning: string | null };
    const text = [...traceLines(trace), traceSummary(trace), ...(trace.warning ? [trace.warning] : [])];
    writeOut(io, isJson(parsed.flags), trace, text.join("\n"));
    return 0;
  }
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/cablemaps/trace?${params.toString()}`);
  const body = result.json as { path: string; steps: { role: string; place: string; detail: string }[]; warning: string | null };
  const lines = body.steps.map((step) => `${step.role}: ${joined(step.place, step.detail)}`);
  if (body.warning) lines.push(body.warning);
  const found = body.steps.length > 0;
  writeOut(io, isJson(parsed.flags), body, lines.join("\n") || "(no path)", found);
  return found ? 0 : 1;
}

async function nextFreeCommand(parsed: Parsed, io: Io): Promise<void> {
  const [itemPath, block, length] = parsed.positionals;
  if (!itemPath || !block || !length) throw usageError("next-free needs a plan path, a block such as 10.20.0.0/16, and a length such as 24.");
  const { base, token } = configOf(parsed.flags, io.env);
  const params = new URLSearchParams({ path: itemPath, block, length });
  for (const name of ["vrf", "count"]) {
    const value = flagString(parsed.flags, name);
    if (value) params.set(name, value);
  }
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/ipplans/next-free?${params.toString()}`);
  const body = result.json as { path: string; prefixes: { prefix: string }[]; message: string | null };
  const lines = body.prefixes.map((item) => item.prefix);
  if (body.message) lines.push(body.message);
  writeOut(io, isJson(parsed.flags), body, lines.join("\n") || "(no free prefix)");
}

/** The flags a finder was given, as query text. */
function finderParams(parsed: Parsed, itemPath: string, names: readonly string[]): URLSearchParams {
  if (toolKindOfPath(itemPath) !== "racks") throw usageError(`${parsed.command} needs a rack elevation, a path that ends in .racks.json.`);
  const params = new URLSearchParams({ path: itemPath });
  for (const name of names) {
    const value = flagString(parsed.flags, name);
    if (value) params.set(name, value);
  }
  return params;
}

async function freePortsCommand(parsed: Parsed, io: Io): Promise<void> {
  const [itemPath] = parsed.positionals;
  if (!itemPath) throw usageError("free-ports needs a rack elevation path.");
  const params = finderParams(parsed, itemPath, ["device", "rack", "type", "speed", "poe"]);
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/racks/free-ports?${params.toString()}`);
  const body = result.json as { path: string; notes: string[] } & FreePorts;
  const line = (port: FoundPort) => joined([port.rack, port.device, port.name].filter(Boolean).join(" "), [port.type, port.speed, port.poe && port.poe !== "Off" ? port.poe : ""].filter(Boolean).join(", "));
  const lines = body.ports.map(line);
  if (body.total > body.ports.length) lines.push(`${body.total - body.ports.length} more are not listed.`);
  if (body.total === 0) lines.push("(no free port)");
  for (const port of body.checks) lines.push(`check: ${line(port)} is marked Free, but ${port.link.where} in ${port.link.name} is on it.`);
  writeOut(io, isJson(parsed.flags), body, [...lines, ...body.notes].join("\n"));
}

async function rackSpaceCommand(parsed: Parsed, io: Io): Promise<void> {
  const [itemPath, height] = parsed.positionals;
  if (!itemPath || !height) throw usageError("rack-space needs a rack elevation path and a height in rack units, such as 2.");
  const params = finderParams(parsed, itemPath, ["face", "power", "weight", "supplies", "row", "rack"]);
  params.set("height", height);
  if (parsed.flags.get("full-depth") === true) params.set("fullDepth", "true");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/racks/space?${params.toString()}`);
  const body = result.json as { path: string } & RackSpace;
  const lines = body.gaps.flatMap((gap) => [
    `${gap.rack} · ${gapLabel(gap)} · ${gap.units}U free${gap.mark ? ` · ${gap.mark}` : ""}`,
    `  ${gapRoomText(gap, body.weightUnit).join(" · ")}`,
    ...(gap.over.length > 0 ? [`  over a limit: ${gap.over.join(", ")}`] : []),
    ...(gap.unplaced.length > 0 ? [`  position not recorded, so it may be here: ${gap.unplaced.join(", ")}`] : []),
  ]);
  if (body.total > body.gaps.length) lines.push(`${body.total - body.gaps.length} more are not listed.`);
  if (body.total === 0) lines.push("(no gap that size)");
  if (body.leftOut.length > 0) lines.push(`Left out, Retired or Decommissioning: ${body.leftOut.join(", ")}.`);
  writeOut(io, isJson(parsed.flags), body, lines.join("\n"));
}

/** Any difference exits 1, so a job can fail on it. The configuration goes to the NerdGram server only. */
async function checkConfigCommand(parsed: Parsed, io: Io): Promise<number> {
  const [itemPath, file] = parsed.positionals;
  if (!itemPath) throw usageError("check-config needs a plan path, and a configuration file or stdin.");
  if (toolKindOfPath(itemPath) !== "ipplans") throw usageError("check-config needs the IP and VLAN plan first, a path that ends in .ipplan.json.");
  const format = flagString(parsed.flags, "format");
  if (format && !isConfigFormat(format)) throw usageError(`--format must be one of ${CONFIG_FORMATS.join(", ")}.`);
  const { base, token } = configOf(parsed.flags, io.env);
  const auth = requireToken(token);
  let config: string;
  if (file && file !== "-") config = await fs.readFile(file, "utf8");
  else if (io.stdin != null) config = io.stdin;
  else if (process.stdin.isTTY) throw usageError("check-config needs a configuration file or stdin.");
  else config = await readStdin();
  const result = await callApi(base, auth, "POST", "/api/v1/ipplans/check-config", { path: itemPath, config, ...(format ? { format } : {}) });
  const body = result.json as { findings: { line: number; message: string }[]; summary: string };
  const clean = body.findings.length === 0;
  const label = file && file !== "-" ? file : "stdin";
  const lines = [...body.findings.map((item) => `${label}:${item.line}: ${item.message}`), body.summary];
  writeOut(io, isJson(parsed.flags), body, lines.join("\n"), clean);
  return clean ? 0 : 1;
}

/** A difference exits 1. A cable that is only not seen does not: its port may be down. */
async function checkNeighborsCommand(parsed: Parsed, io: Io): Promise<number> {
  const [itemPath, file] = parsed.positionals;
  if (!itemPath) throw usageError("check-neighbors needs a cable map path, and a file of CDP or LLDP output or stdin.");
  if (toolKindOfPath(itemPath) !== "cablemaps") throw usageError("check-neighbors needs the cable map first, a path that ends in .cablemap.json.");
  const localDevice = flagString(parsed.flags, "local-device");
  const { base, token } = configOf(parsed.flags, io.env);
  const auth = requireToken(token);
  let output: string;
  if (file && file !== "-") output = await fs.readFile(file, "utf8");
  else if (io.stdin != null) output = io.stdin;
  else if (process.stdin.isTTY) throw usageError("check-neighbors needs a file of CDP or LLDP output or stdin.");
  else output = await readStdin();
  const result = await callApi(base, auth, "POST", "/api/v1/cablemaps/check-neighbors", { path: itemPath, output, ...(localDevice ? { localDevice } : {}) });
  const body = result.json as { findings: { line: number; message: string }[]; more: number; notes: string[]; differences: number; summary: string };
  const clean = body.differences === 0;
  const label = file && file !== "-" ? file : "stdin";
  const lines = body.findings.map((item) => (item.line > 0 ? `${label}:${item.line}: ${item.message}` : `not seen: ${item.message}`));
  if (body.more > 0) lines.push(`${body.more} more not shown.`);
  writeOut(io, isJson(parsed.flags), body, [...lines, ...body.notes.map((note) => `note: ${note}`), body.summary].join("\n"), clean);
  return clean ? 0 : 1;
}

async function getCommand(parsed: Parsed, io: Io): Promise<void> {
  const itemPath = parsed.positionals[0];
  if (!itemPath) throw new CliError("get needs a workspace path.");
  const { base, token } = configOf(parsed.flags, io.env);
  const bake = parsed.flags.get("bake-labels") === true ? "&labels=bake" : "";
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/diagrams/content?path=${encodeURIComponent(itemPath)}${bake}`);
  const body = result.json as { path: string; content: string; hash: string; mtimeMs: number };
  const output = flagString(parsed.flags, "output");
  if (output) {
    await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await fs.writeFile(output, body.content, "utf8");
  }
  writeOut(
    io,
    isJson(parsed.flags),
    { path: body.path, hash: body.hash, mtimeMs: body.mtimeMs, content: body.content, output: output ?? null },
    output ? `Wrote ${output}` : body.content,
  );
}

async function putCommand(parsed: Parsed, io: Io): Promise<void> {
  const itemPath = parsed.positionals[0];
  const file = parsed.positionals[1];
  if (!itemPath || !file) throw new CliError("put needs a workspace path and a local file.");
  const content = await fs.readFile(file, "utf8");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "PUT", "/api/v1/diagrams", { path: itemPath, content, force: true });
  const body = result.json as { path: string; hash?: string };
  writeOut(io, isJson(parsed.flags), { path: body.path, hash: body.hash ?? null }, `Wrote ${body.path}`);
}

async function exportCommand(parsed: Parsed, io: Io): Promise<void> {
  const exporters = await import("./exporters/index.js");
  const first = parsed.positionals[0] ?? "";
  const installed = await exporters.installedExporters();
  const ids = installed.map((item) => item.id).join(", ") || "(none)";
  const usage = [
    "Usage:",
    "  nerdgram export <target> <diagram|network.json> [-o file]",
    "  nerdgram export <folder> -o dir/",
    `Installed exporters: ${ids}`,
  ].join("\n");
  if (parsed.positionals.length === 0) throw new CliError(usage);
  const known = installed.find((item) => item.id === first.trim().toLowerCase());
  if (known) {
    await designExportCommand(parsed, io, known.id);
    return;
  }
  if (parsed.positionals.length > 1) throw new CliError(`Unknown exporter "${first}".\n${usage}`);
  const folder = first;
  const output = flagString(parsed.flags, "output");
  if (!output) throw new CliError("export needs -o directory.");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "GET", `/api/v1/export?path=${encodeURIComponent(folder)}`);
  const body = result.json as { files?: { path: string; content: string }[] };
  const root = path.resolve(output);
  await fs.mkdir(root, { recursive: true });
  let count = 0;
  for (const file of body.files ?? []) {
    const destination = path.resolve(root, file.path);
    const relative = path.relative(root, destination);
    if (relative.startsWith("..") || path.isAbsolute(relative)) throw new CliError(`Refusing to write ${file.path}`);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, file.content, "utf8");
    count += 1;
  }
  writeOut(io, isJson(parsed.flags), { path: folder, output, count }, `Exported ${count} diagram${count === 1 ? "" : "s"} to ${output}`);
}

async function designExportCommand(parsed: Parsed, io: Io, target: string): Promise<void> {
  const { readMappingFile, siblingNetworkPath, readNetworkFile, parseNetworkDocument, labelFromPath } = await import("./exporters/resolve.js");
  const { runExport } = await import("./exporters/run.js");
  const file = parsed.positionals[1];
  let document;
  let label = "nerdgram";
  let mapBeside: string | null = null;
  if (file && file !== "-") {
    const resolved = path.resolve(file);
    mapBeside = path.join(path.dirname(resolved), "nerdgram-export-map.yml");
    if (file.toLowerCase().endsWith(".mmd")) {
      const content = await fs.readFile(resolved, "utf8");
      const sibling = siblingNetworkPath(resolved, content);
      const candidates = path.isAbsolute(sibling.path)
        ? [sibling.path]
        : [path.resolve(path.dirname(resolved), sibling.path), path.resolve(sibling.path)];
      let text: string | null = null;
      for (const candidate of candidates) {
        try {
          text = await fs.readFile(candidate, "utf8");
          break;
        } catch {
          text = null;
        }
      }
      if (text == null) {
        throw new CliError(
          sibling.kind === "recorded"
            ? `The diagram records network JSON at ${sibling.path}, and that file is not there.`
            : "This diagram has no network JSON.",
        );
      }
      document = parseNetworkDocument(text);
      label = labelFromPath(resolved);
    } else if (file.toLowerCase().endsWith(".network.json")) {
      const loaded = await readNetworkFile(resolved);
      document = loaded.document;
      label = loaded.label;
    } else {
      throw new CliError("The design export needs a .mmd diagram or a .network.json file.");
    }
  } else if (io.stdin != null) {
    document = parseNetworkDocument(io.stdin);
    label = "nerdgram";
  } else if (process.stdin.isTTY) {
    throw new CliError("export needs a file or stdin.");
  } else {
    document = parseNetworkDocument(await readStdin());
  }
  const mapFlag = flagString(parsed.flags, "map");
  let mappingDocument: unknown = null;
  if (mapFlag) mappingDocument = await readMappingFile(mapFlag);
  else {
    for (const candidate of [mapBeside, path.resolve("nerdgram-export-map.yml")]) {
      if (!candidate) continue;
      try {
        mappingDocument = await readMappingFile(candidate);
        break;
      } catch {
        mappingDocument = null;
      }
    }
  }
  const exported = await runExport(target, document, { label, mapping: null }, mappingDocument);
  const output = flagString(parsed.flags, "output");
  const warningLines = exported.warnings.map((item) => (item.path ? `${item.path}: ${item.message}` : item.message));
  if (!isJson(parsed.flags) && warningLines.length > 0) io.stderr(`${warningLines.join("\n")}\n`);
  if (exported.files.length > 1) {
    if (!output) throw new CliError("This export writes multiple files. Pass -o directory.");
    if (output.toLowerCase().endsWith(".zip")) {
      const bytes = Buffer.from(exported.archive?.base64 ?? "", "base64");
      await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
      await fs.writeFile(output, bytes);
      writeOut(io, isJson(parsed.flags), { target, output, warnings: exported.warnings, bytes: bytes.length }, `Wrote ${output}`);
      return;
    }
    const root = path.resolve(output);
    await fs.mkdir(root, { recursive: true });
    for (const item of exported.files) {
      const destination = path.resolve(root, item.name);
      const relative = path.relative(root, destination);
      if (relative.startsWith("..") || path.isAbsolute(relative)) throw new CliError(`Refusing to write ${item.name}`);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, item.text, "utf8");
    }
    writeOut(
      io,
      isJson(parsed.flags),
      { target, output, warnings: exported.warnings, bytes: exported.bytes, files: exported.files.map((item) => ({ name: item.name, bytes: Buffer.byteLength(item.text) })) },
      `Wrote ${exported.files.length} files to ${output}`,
    );
    return;
  }
  const text = exported.text.endsWith("\n") ? exported.text : `${exported.text}\n`;
  if (output) {
    await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await fs.writeFile(output, text, "utf8");
  }
  if (isJson(parsed.flags)) {
    const payload = output
      ? { target, output, warnings: exported.warnings, bytes: Buffer.byteLength(text) }
      : { target, text, warnings: exported.warnings, bytes: Buffer.byteLength(text) };
    writeOut(io, true, payload, "");
    return;
  }
  if (output) {
    io.stdout(`Wrote ${output}\n`);
    return;
  }
  io.stdout(text);
}

type LintedDiagram = { severity: string; line: number; message: string; ruleId: string };
type LintedDocument = { severity: string; where: string; message: string };

function documentLine(filePath: string, item: LintedDocument): string {
  return `${filePath}: ${item.severity}: ${item.where ? `${item.where}: ` : ""}${item.message}`;
}

/** One tool document. A file on disk is checked by itself, and a library path is checked by the server with the documents it uses. */
async function lintDocumentCommand(parsed: Parsed, io: Io, kind: ToolKind, target: string, strict: boolean): Promise<number> {
  let body: { path: string; kind: ToolKind; diagnostics: LintedDocument[]; muted: boolean };
  if (flagString(parsed.flags, "source") || (await pathExists(target))) {
    const { lintDocumentText } = await import("./documentDiagnostics.js");
    body = { path: target, kind, ...lintDocumentText(kind, await fs.readFile(target, "utf8")) };
  } else {
    const { base, token } = configOf(parsed.flags, io.env);
    body = (await callApi(base, requireToken(token), "GET", `/api/v1/lint?path=${encodeURIComponent(target)}`)).json as typeof body;
  }
  const failed = body.diagnostics.some((item) => strict || item.severity === "error");
  writeOut(io, isJson(parsed.flags), body, body.diagnostics.map((item) => documentLine(body.path, item)).join("\n") || "No problems.", !failed);
  return failed ? 1 : 0;
}

async function lintCommand(parsed: Parsed, io: Io): Promise<number> {
  const target = parsed.positionals[0] ?? flagString(parsed.flags, "source");
  const strict = parsed.flags.get("strict") === true;
  const kind = target ? toolKindOfPath(target) : null;
  if (target && kind) return lintDocumentCommand(parsed, io, kind, target, strict);
  let diagnostics: LintedDiagram[];
  let label = target ?? "(workspace)";
  if (target && (flagString(parsed.flags, "source") || (await pathExists(target)))) {
    const source = await fs.readFile(target, "utf8");
    const { lintDiagramSource } = await loadLint();
    diagnostics = await lintDiagramSource(source, { sourcePath: target });
    label = target;
  } else {
    const { base, token } = configOf(parsed.flags, io.env);
    const apiPath = target ? `/api/v1/lint?path=${encodeURIComponent(target)}` : "/api/v1/lint";
    const result = await callApi(base, requireToken(token), "GET", apiPath);
    const body = result.json as {
      diagnostics?: LintedDiagram[];
      diagrams?: { path: string; diagnostics: LintedDiagram[] }[];
      unreadable?: { path: string; code: string; message: string }[];
      checked?: number;
      /** Left out by a server from before documents were checked here. */
      documents?: {
        checked: number;
        items: { path: string; diagnostics: LintedDocument[] }[];
        unreadable: { path: string; code: string; message: string }[];
      };
    };
    if (body.diagrams) {
      const unreadable = body.unreadable ?? [];
      const documents = body.documents;
      diagnostics = body.diagrams.flatMap((diagram) =>
        diagram.diagnostics.map((item) => ({ ...item, message: `${diagram.path}: ${item.message}` })),
      );
      const documentItems = (documents?.items ?? []).flatMap((item) => item.diagnostics.map((diagnostic) => ({ path: item.path, diagnostic })));
      const lines = [
        ...[...unreadable, ...(documents?.unreadable ?? [])].map((item) => item.message),
        ...diagnostics.map((item) => `${item.ruleId}: ${item.message}`),
        ...documentItems.map((item) => documentLine(item.path, item.diagnostic)),
      ];
      const failed =
        unreadable.length + (documents?.unreadable.length ?? 0) > 0 ||
        [...diagnostics, ...documentItems.map((item) => item.diagnostic)].some((item) => strict || item.severity === "error");
      const counts = `${body.checked ?? 0} diagrams${documents ? ` and ${documents.checked} documents` : ""}`;
      writeOut(
        io,
        isJson(parsed.flags),
        { checked: body.checked ?? 0, diagrams: body.diagrams, unreadable, ...(documents ? { documents } : {}) },
        lines.join("\n") || `Checked ${counts}.`,
        !failed,
      );
      return failed ? 1 : 0;
    }
    diagnostics = body.diagnostics ?? [];
  }
  const lines = diagnostics.map((item) => `${label}:${item.line}: ${item.severity}: ${item.ruleId}: ${item.message}`);
  const failed = diagnostics.some((item) => item.severity === "error" || (strict && diagnostics.length > 0));
  writeOut(io, isJson(parsed.flags), { path: label, diagnostics }, lines.join("\n") || "No problems.", !failed);
  return failed ? 1 : 0;
}

async function repairLinksCommand(parsed: Parsed, io: Io): Promise<void> {
  const apply = parsed.flags.get("apply") === true && parsed.flags.get("dry-run") !== true;
  const { base, token } = configOf(parsed.flags, io.env);
  const result = apply
    ? await callApi(base, requireToken(token), "POST", "/api/v1/link-repairs", { dryRun: false, confirm: true })
    : await callApi(base, requireToken(token), "GET", "/api/v1/link-repairs");
  const body = result.json as {
    suggestions?: { from: string; to: string | null; match: string; candidates: string[] }[];
    changes?: { path: string; links: { line: number; target: string; next: string }[] }[];
    dataFiles?: { diagram: string; from: string; to: string }[];
    applied?: boolean;
    saved?: string[];
  };
  const lines: string[] = [];
  for (const change of body.changes ?? []) {
    lines.push(change.path);
    for (const link of change.links) lines.push(`  line ${link.line}: ${link.target} -> ${link.next}`);
  }
  const ambiguous = (body.suggestions ?? []).filter((item) => item.to == null || item.match === "ambiguous");
  for (const dataFile of body.dataFiles ?? []) {
    lines.push(`${dataFile.diagram}: ${dataFile.from} -> ${dataFile.to}`);
  }
  if (ambiguous.length > 0) {
    lines.push("Ambiguous, not changed:");
    for (const item of ambiguous) lines.push(`  ${item.from} matches ${item.candidates.join(", ")}`);
  }
  if (lines.length === 0) lines.push("No link repairs.");
  else if (!apply) lines.push("Nothing was written. Run nerdgram repair-links --apply to update these files.");
  else if ((body.saved ?? []).length > 0) lines.push(`Updated ${(body.saved ?? []).join(", ")}`);
  else lines.push("No files needed a rewrite.");
  writeOut(
    io,
    isJson(parsed.flags),
    {
      applied: body.applied === true,
      saved: body.saved ?? [],
      suggestions: body.suggestions ?? [],
      changes: body.changes ?? [],
      dataFiles: body.dataFiles ?? [],
    },
    lines.join("\n"),
  );
}

async function renameCommand(parsed: Parsed, io: Io): Promise<void> {
  const from = parsed.positionals[0];
  const to = parsed.positionals[1];
  if (!from || !to) throw new CliError("rename needs the current path and the new path.");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "POST", "/api/v1/diagrams/rename", {
    from,
    to,
    updateLinks: parsed.flags.get("no-update-links") !== true,
  });
  const body = result.json as { path?: string; dataFiles?: { to: string }[]; skippedLocked?: string[] };
  const moved = (body.dataFiles ?? []).map((item) => item.to).join(", ");
  const skipped = (body.skippedLocked ?? []).join(", ");
  let line = moved ? `Renamed ${body.path}. Data file ${moved}.` : `Renamed ${body.path}`;
  if (skipped) line += ` Left links unchanged in ${skipped} because that diagram is open in an editor.`;
  writeOut(io, isJson(parsed.flags), body, line);
}

async function moveCommand(parsed: Parsed, io: Io): Promise<void> {
  const from = parsed.positionals[0];
  if (!from) throw new CliError("move needs the diagram or folder to move.");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "POST", "/api/v1/diagrams/move", {
    from,
    toFolder: parsed.positionals[1] ?? "",
    updateLinks: parsed.flags.get("no-update-links") !== true,
  });
  const body = result.json as { path?: string; dataFiles?: { to: string }[]; skippedLocked?: string[] };
  const moved = (body.dataFiles ?? []).map((item) => item.to).join(", ");
  const skipped = (body.skippedLocked ?? []).join(", ");
  let line = moved ? `Moved to ${body.path}. Data file ${moved}.` : `Moved to ${body.path}`;
  if (skipped) line += ` Left links unchanged in ${skipped} because that diagram is open in an editor.`;
  writeOut(io, isJson(parsed.flags), body, line);
}

async function duplicateCommand(parsed: Parsed, io: Io): Promise<void> {
  const itemPath = parsed.positionals[0];
  if (!itemPath) throw new CliError("duplicate needs a diagram or folder path.");
  const copyData = parsed.flags.get("copy-data") === true;
  const shareData = parsed.flags.get("share-data") === true;
  if (copyData && shareData) throw new CliError("Pass either --copy-data or --share-data.");
  if (shareData) {
    io.stderr("warning: --share-data remains supported. It shares the sibling data file.\n");
  }
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "POST", "/api/v1/diagrams/duplicate", {
    path: itemPath,
    ...(copyData ? { copyData: true } : {}),
    ...(shareData ? { copyData: false } : {}),
  });
  const body = result.json as { path?: string; dataFiles?: { to: string }[] };
  const copied = (body.dataFiles ?? []).map((item) => item.to).join(", ");
  const human = copied
    ? `Duplicated as ${body.path}. Data file ${copied}.`
    : shareData
      ? `Duplicated as ${body.path}. It shares the original data file.`
      : `Duplicated as ${body.path}`;
  writeOut(io, isJson(parsed.flags), body, human);
}

async function deleteCommand(parsed: Parsed, io: Io): Promise<void> {
  const itemPath = parsed.positionals[0];
  if (!itemPath) throw new CliError("delete needs a diagram or folder path.");
  const withData = parsed.flags.get("with-data") === true;
  const keepData = parsed.flags.get("keep-data") === true;
  if (withData && keepData) throw new CliError("Pass either --with-data or --keep-data.");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "DELETE", "/api/v1/diagrams", {
    path: itemPath,
    confirmLinks: true,
    ...(withData ? { deleteData: true } : {}),
    ...(keepData ? { deleteData: false } : {}),
  });
  const body = result.json as { path?: string; trashed?: boolean; message?: string };
  const kept = body.message ? ` ${body.message}` : "";
  writeOut(io, isJson(parsed.flags), body, `Moved ${body.path ?? itemPath} to the trash.${kept}`);
}

async function generateCommand(parsed: Parsed, io: Io): Promise<void> {
  const diagramPath = flagString(parsed.flags, "path") ?? parsed.positionals[0];
  const dataFile = flagString(parsed.flags, "data");
  if (!diagramPath || !dataFile) {
    throw new CliError(
      "generate needs --path Diagram.mmd and --data file.csv, file.json, file.network.json, file.cdp, file.lldp, file.route, or file.arpmac.",
    );
  }
  const format = flagString(parsed.flags, "format");
  const view = flagString(parsed.flags, "view");
  if (format === "network" && view !== "l3" && view !== "l2" && view !== "layered") {
    throw new CliError("generate --format network needs --view l3, --view l2, or --view layered.");
  }
  const groupBy = flagString(parsed.flags, "group-by")?.trim().toLowerCase() ?? "";
  if (view === "layered" && groupBy && groupBy !== "none") {
    throw new CliError("Site, VRF, and VLAN are tags in the layered view, so --group-by is not used. --group-by none is accepted.");
  }
  if (view === "layered" && parsed.flags.has("vlan")) {
    throw new CliError("Site, VRF, and VLAN are tags in the layered view, so --vlan is not used.");
  }
  const vlanText = flagString(parsed.flags, "vlan");
  if (vlanText != null && !/^\d+$/.test(vlanText)) throw new CliError("vlan must be an integer from 1 to 4094.");
  const text = await fs.readFile(dataFile, "utf8");
  const createOnly = parsed.flags.get("create-only") === true;
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "POST", createOnly ? "/api/v1/generate" : "/api/v1/generate/upsert", {
    path: diagramPath,
    text,
    format,
    shape: flagString(parsed.flags, "shape"),
    direction: flagString(parsed.flags, "direction"),
    title: flagString(parsed.flags, "title"),
    localDevice: flagString(parsed.flags, "local-device"),
    groupBy: flagString(parsed.flags, "group-by"),
    hosts: flagString(parsed.flags, "hosts"),
    view,
    ...(parsed.flags.get("include-down") === true ? { includeDown: true } : {}),
    ...(parsed.flags.get("lens-tags") === true ? { lensTags: true } : {}),
    ...(vlanText != null ? { vlan: Number(vlanText) } : {}),
  });
  const body = result.json as { path: string; dataPath?: string; created?: boolean; counts?: unknown };
  const verb = body.created === false ? "Updated" : "Created";
  writeOut(io, isJson(parsed.flags), body, `${verb} ${body.path}${body.dataPath ? ` from ${body.dataPath}` : ""}`);
}

async function diffCommand(parsed: Parsed, io: Io): Promise<void> {
  const itemPath = parsed.positionals[0];
  const from = flagString(parsed.flags, "from");
  if (!itemPath || !from) throw new CliError("diff needs a path and --from <id|name|current>.");
  const to = flagString(parsed.flags, "to") ?? "current";
  const format = (flagString(parsed.flags, "format") ?? (isJson(parsed.flags) ? "json" : "md")).toLowerCase();
  if (format !== "md" && format !== "json" && format !== "svg") {
    throw new CliError("format must be md, json, or svg.");
  }
  const { base, token } = configOf(parsed.flags, io.env);
  const apiPath = `/api/v1/history/diff?path=${encodeURIComponent(itemPath)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const result = await callApi(base, requireToken(token), "GET", apiPath);
  const body = result.json as {
    summary?: string[];
    markdown?: string;
    visualSource?: string | null;
    note?: string | null;
    semantic?: boolean;
  };
  if (format === "svg") {
    const output = flagString(parsed.flags, "output");
    if (!output) throw new CliError("diff --format svg needs -o file.svg.");
    if (!output.toLowerCase().endsWith(".svg")) throw new CliError("The output file must end in .svg.");
    if (!body.visualSource) {
      throw new CliError(body.note ?? "This diagram has no visual diff. Use --format md or json.");
    }
    const { renderDiagram } = await loadRender();
    const rendered = await renderDiagram({ source: body.visualSource, format: "svg" });
    await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await fs.writeFile(output, rendered.body);
    writeOut(
      io,
      isJson(parsed.flags),
      { path: itemPath, from, to, output, format, summary: body.summary ?? [] },
      `Wrote ${output}`,
    );
    return;
  }
  if (format === "json") {
    writeOut(io, true, (body as Record<string, unknown>) ?? {}, "");
    return;
  }
  const markdown = body.markdown ?? (body.summary ?? []).map((line) => `- ${line}`).join("\n");
  const output = flagString(parsed.flags, "output");
  if (output) {
    await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await fs.writeFile(output, markdown.endsWith("\n") ? markdown : `${markdown}\n`, "utf8");
    writeOut(io, isJson(parsed.flags), { path: itemPath, from, to, output, format, summary: body.summary ?? [] }, `Wrote ${output}`);
    return;
  }
  writeOut(io, isJson(parsed.flags), { path: itemPath, from, to, format, markdown, summary: body.summary ?? [] }, markdown);
}

async function baselineCommand(parsed: Parsed, io: Io): Promise<void> {
  const itemPath = parsed.positionals[0];
  const name = flagString(parsed.flags, "name");
  if (!itemPath || !name) throw new CliError('baseline needs a path and --name "…".');
  const note = flagString(parsed.flags, "note");
  const id = flagString(parsed.flags, "id");
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "POST", "/api/v1/history/baseline", {
    path: itemPath,
    name,
    ...(id ? { id } : {}),
    ...(note != null ? { note } : {}),
  });
  const body = result.json as { id?: string; name?: string };
  writeOut(
    io,
    isJson(parsed.flags),
    body && typeof body === "object" ? (body as Record<string, unknown>) : {},
    `Saved baseline ${body.name ?? name}${body.id ? ` (${body.id})` : ""}.`,
  );
}

const TAGS_USAGE =
  "Usage: nerdgram tags <path> [--all] | nerdgram tags add|remove <path> <ref> <tag>... | nerdgram tags inspect <path> <ref> | nerdgram tags link|unlink <path> <document>";

type TagListBody = {
  path: string;
  linked?: Record<string, string[]>;
  elements?: { ref: string; kind: string; label: string | null; tags: string[]; found: boolean }[];
};

type InspectBody = {
  path: string;
  ref: string;
  label: string | null;
  tags?: string[];
  entries?: { kind: string; tag: string; lines: string[]; known: boolean; path?: string }[];
  unavailable?: { path: string }[];
};

const LINKED_LIST_NAMES: Record<string, string> = {
  ipPlans: "IP plans",
  cableMaps: "Cable maps",
  circuitInventories: "Circuit inventories",
  rackElevations: "Rack elevations",
};

function linkedLines(linked: Record<string, string[]> | undefined): string[] {
  return Object.entries(linked ?? {})
    .filter(([, paths]) => paths.length > 0)
    .map(([key, paths]) => `${LINKED_LIST_NAMES[key] ?? key}: ${paths.join(", ")}`);
}

async function tagsCommand(parsed: Parsed, io: Io): Promise<void> {
  const [first = "", ...rest] = parsed.positionals;
  const { base, token } = configOf(parsed.flags, io.env);
  const auth = requireToken(token);
  const json = isJson(parsed.flags);
  if (first === "add" || first === "remove") {
    const [diagram, ref, ...tags] = rest;
    if (!diagram || !ref || tags.length === 0) throw usageError(TAGS_USAGE);
    const result = await callApi(base, auth, "PATCH", "/api/v1/diagrams/tags", {
      path: diagram,
      changes: [{ ref, [first]: tags }],
    });
    const body = result.json as { path: string; added?: number; removed?: number; unchanged?: boolean };
    const count = first === "add" ? body.added ?? 0 : body.removed ?? 0;
    const human = body.unchanged
      ? `No change to ${body.path}. ${first === "add" ? `${ref} already has ${tags.length === 1 ? "that tag" : "those tags"}.` : `${ref} has no ${tags.length === 1 ? "such tag" : "such tags"}.`}`
      : `${first === "add" ? "Added" : "Removed"} ${count} tag${count === 1 ? "" : "s"} ${first === "add" ? "to" : "from"} ${ref} in ${body.path}.`;
    writeOut(io, json, body as Record<string, unknown>, human);
    return;
  }
  if (first === "link" || first === "unlink") {
    const [diagram, document] = rest;
    if (!diagram || !document || rest.length > 2) throw usageError(TAGS_USAGE);
    const result = await callApi(base, auth, first === "link" ? "POST" : "DELETE", "/api/v1/diagrams/links", { path: diagram, document });
    const body = result.json as { path: string; document: string; unchanged?: boolean };
    const human = body.unchanged
      ? `No change to ${body.path}. ${first === "link" ? `${body.document} is already linked.` : `${body.document} is not linked.`}`
      : `${first === "link" ? "Linked" : "Unlinked"} ${body.document} ${first === "link" ? "to" : "from"} ${body.path}.`;
    writeOut(io, json, body as Record<string, unknown>, human);
    return;
  }
  if (first === "inspect") {
    const [diagram, ref] = rest;
    if (!diagram || !ref || rest.length > 2) throw usageError(TAGS_USAGE);
    const query = new URLSearchParams({ path: diagram, ref });
    const result = await callApi(base, auth, "GET", `/api/v1/diagrams/inspect?${query.toString()}`);
    const body = result.json as InspectBody;
    const lines = [body.label ? `${body.label} (${body.ref})` : body.ref];
    lines.push((body.tags ?? []).length > 0 ? `Tags: ${(body.tags ?? []).join(" ")}` : "No tags.");
    for (const entry of body.entries ?? []) {
      lines.push("", `${entry.kind}  ${entry.tag}`);
      for (const line of entry.lines) lines.push(`  ${line}`);
      lines.push(entry.path ? `  from ${entry.path}` : entry.known ? "" : "  not in a linked document");
    }
    for (const item of body.unavailable ?? []) lines.push(`Not in the library: ${item.path}`);
    writeOut(io, json, body as unknown as Record<string, unknown>, lines.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n"));
    return;
  }
  if (!first || rest.length > 0) throw usageError(TAGS_USAGE);
  const result = await callApi(base, auth, "GET", `/api/v1/diagrams/tags?path=${encodeURIComponent(first)}`);
  const body = result.json as TagListBody;
  const all = parsed.flags.get("all") === true;
  const shown = (body.elements ?? []).filter((element) => all || element.tags.length > 0);
  const width = Math.min(40, Math.max(0, ...shown.map((element) => element.ref.length)));
  const lines = [body.path, ...linkedLines(body.linked)];
  if (shown.length === 0) lines.push(all ? "No nodes or links." : "No tags.");
  for (const element of shown) {
    const tags = element.tags.length > 0 ? element.tags.join(" ") : "(no tags)";
    lines.push(`${element.ref.padEnd(width)}  ${tags}${element.found ? "" : "  (not in the diagram)"}`);
  }
  writeOut(io, json, body as unknown as Record<string, unknown>, lines.join("\n"));
}

declare const __NERDGRAM_VERSION_LABEL__: string | undefined;

function cliVersion(): string {
  if (typeof __NERDGRAM_VERSION_LABEL__ === "string" && __NERDGRAM_VERSION_LABEL__.startsWith("v")) {
    return __NERDGRAM_VERSION_LABEL__;
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.resolve(here, "../package.json"), path.resolve(here, "../../package.json")];
  let version = "0.0.0";
  let codename: string | null = null;
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown; codenames?: unknown };
      if (version === "0.0.0" && typeof parsed.version === "string" && /^\d+\.\d+\.\d+$/.test(parsed.version)) {
        version = parsed.version;
      }
      const names = sanitizeCodenames(parsed.codenames);
      if (Object.keys(names).length > 0) codename = codenameForVersion(version, names);
    } catch {
      // The next candidate is the repo root, or this is a packed install.
    }
  }
  return formatVersionLabel(version, codename);
}

function skipLabel(reason: string): string {
  switch (reason) {
    case "locked":
      return "open in an editor";
    case "changed":
      return "changed since the preview";
    case "edited":
      return "edited since the replace";
    case "undone":
      return "already undone";
    case "hidden":
    case "meta":
    case "not-diagram":
      return "not a workspace diagram";
    default:
      return reason;
  }
}

async function replaceCommand(parsed: Parsed, io: Io): Promise<void> {
  const { base, token } = configOf(parsed.flags, io.env);
  const undo = flagString(parsed.flags, "undo");
  if (undo) {
    const result = await callApi(base, requireToken(token), "POST", "/api/v1/replace/undo", { id: undo });
    const body = result.json as {
      restored?: { path: string }[];
      skipped?: { path: string; reason: string }[];
      errors?: { path: string; message: string }[];
    };
    const restored = body.restored ?? [];
    const skipped = (body.skipped ?? []).filter((item) => item.reason !== "none");
    const lines = [`Restored ${restored.length} diagram${restored.length === 1 ? "" : "s"}.`];
    for (const item of skipped) lines.push(`Skipped ${item.path} (${skipLabel(item.reason)}).`);
    for (const item of body.errors ?? []) lines.push(`${item.path}: ${item.message}`);
    writeOut(io, isJson(parsed.flags), (body as Record<string, unknown>) ?? {}, lines.join("\n"));
    return;
  }
  if (parsed.flags.get("dry-run") === true && parsed.flags.get("yes") === true) {
    throw new CliError("Use either --dry-run or --yes.");
  }
  const find = parsed.positionals[0];
  const replace = parsed.positionals[1];
  if (find == null || replace == null) throw new CliError("replace needs the text to find and the replacement.");
  const folder = flagString(parsed.flags, "folder");
  const request = {
    find,
    replace,
    matchCase: parsed.flags.get("match-case") === true,
    wholeWord: parsed.flags.get("whole-word") === true,
    regex: parsed.flags.get("regex") === true,
    includeFrontMatter: parsed.flags.get("front-matter") === true,
    scope: {
      ...(folder ? { folder } : {}),
      ...(parsed.flags.get("no-recursive") === true ? { recursive: false } : {}),
    },
  };
  const preview = await callApi(base, requireToken(token), "POST", "/api/v1/replace/preview", request);
  const body = preview.json as {
    totals?: { replacements: number; diagrams: number; shown: number };
    message?: string | null;
    files?: {
      path: string;
      hash: string;
      matchCount: number;
      selected: boolean;
      generatedWarning: string | null;
      lint: { invalid: boolean; messages: string[] };
      matches: { line: number; before: string; after: string; warnings: string[] }[];
    }[];
  };
  const files = body.files ?? [];
  const totals = body.totals ?? { replacements: 0, diagrams: 0, shown: 0 };
  if (parsed.flags.get("yes") !== true) {
    const lines = [`${totals.replacements} replacement${totals.replacements === 1 ? "" : "s"} in ${totals.diagrams} diagram${totals.diagrams === 1 ? "" : "s"}.`];
    if (body.message) lines.push(body.message);
    for (const file of files) {
      const notes = [file.selected ? "" : "left unchecked"];
      if (file.lint.invalid) notes.push("would not parse");
      if (file.generatedWarning) notes.push(file.generatedWarning);
      const suffix = notes.filter(Boolean).join("; ");
      lines.push(`${file.path} (${file.matchCount})${suffix ? ` — ${suffix}` : ""}`);
      for (const match of file.matches) {
        const warn = match.warnings.length ? ` [${match.warnings.join(", ")}]` : "";
        lines.push(`  ${match.line}: ${match.before}  →  ${match.after}${warn}`);
      }
    }
    lines.push("Nothing was written. Pass --yes to apply.");
    writeOut(io, isJson(parsed.flags), (preview.json as Record<string, unknown>) ?? {}, lines.join("\n"));
    return;
  }
  const selected = files.filter((file) => file.selected).map((file) => ({ path: file.path, hash: file.hash }));
  const applied = await callApi(base, requireToken(token), "POST", "/api/v1/replace/apply", { ...request, files: selected });
  const result = applied.json as {
    operationId?: string | null;
    totals?: { diagrams: number; replacements: number };
    skipped?: { path: string; reason: string }[];
    errors?: { path: string; message: string }[];
  };
  const changed = result.totals ?? { diagrams: 0, replacements: 0 };
  const lines = [`Replaced ${changed.replacements} in ${changed.diagrams} diagram${changed.diagrams === 1 ? "" : "s"}.`];
  for (const item of (result.skipped ?? []).filter((entry) => entry.reason !== "none")) {
    lines.push(`Skipped ${item.path} (${skipLabel(item.reason)}).`);
  }
  for (const item of result.errors ?? []) lines.push(`${item.path}: ${item.message}`);
  const leftOut = files.filter((file) => !file.selected);
  if (leftOut.length > 0) {
    lines.push(`Left out ${leftOut.length} diagram${leftOut.length === 1 ? "" : "s"} that would not parse.`);
  }
  if (result.operationId) lines.push(`Undo with nerdgram replace --undo ${result.operationId}`);
  writeOut(io, isJson(parsed.flags), (applied.json as Record<string, unknown>) ?? {}, lines.join("\n"));
}

async function refreshCommand(parsed: Parsed, io: Io): Promise<void> {
  if (parsed.flags.has("view")) {
    throw new CliError("refresh does not take --view. The view comes from the diagram.");
  }
  const diagramPath = parsed.positionals[0] ?? flagString(parsed.flags, "path");
  if (!diagramPath) throw new CliError("refresh needs a diagram path.");
  const dataFile = flagString(parsed.flags, "data");
  const text = dataFile ? await fs.readFile(dataFile, "utf8") : undefined;
  const { base, token } = configOf(parsed.flags, io.env);
  const result = await callApi(base, requireToken(token), "POST", "/api/v1/generate/refresh", {
    path: diagramPath,
    text,
    save: true,
    writeData: text != null,
  });
  const body = result.json as { path: string; saved?: boolean; diff?: unknown };
  writeOut(io, isJson(parsed.flags), body, `Refreshed ${body.path}`);
}

async function readStdinBytes(): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function readStdin(): Promise<string> {
  return (await readStdinBytes()).toString("utf8");
}

async function convertCommand(parsed: Parsed, io: Io): Promise<void> {
  const translators = await import("./translators/index.js");
  const source = parsed.positionals[0] ?? "";
  if (!source) {
    const installed = await translators.installedTranslators();
    const ids = installed.map((item) => item.id).join(", ") || "(none)";
    throw new CliError(`Usage: nerdgram convert <source> [file] [-o out.network.json]\nInstalled translators: ${ids}`);
  }
  const file = parsed.positionals[1];
  let text: string;
  if (file && file !== "-") text = await fs.readFile(file, "utf8");
  else if (io.stdin != null) text = io.stdin;
  else if (process.stdin.isTTY) throw new CliError("convert needs a file or stdin.");
  else text = await readStdin();
  translators.assertConvertInputSize(Buffer.byteLength(text));
  const converted = await translators.convertExport(source, translators.parseExport(text));
  const pretty = `${JSON.stringify(converted.document, null, 2)}\n`;
  const output = flagString(parsed.flags, "output");
  if (output) await fs.writeFile(output, pretty, "utf8");
  const warningLines = converted.warnings.map((item) => (item.path ? `${item.path}: ${item.message}` : item.message));
  if (!isJson(parsed.flags) && warningLines.length > 0) io.stderr(`${warningLines.join("\n")}\n`);
  if (isJson(parsed.flags)) {
    const payload = output
      ? { source: converted.source, output, warnings: converted.warnings, bytes: Buffer.byteLength(pretty) }
      : { source: converted.source, document: converted.document, warnings: converted.warnings };
    writeOut(io, true, payload, "");
    return;
  }
  if (output) {
    io.stdout(`Wrote ${output}\n`);
    return;
  }
  io.stdout(pretty);
}

function doctorExit(status: string | undefined): number {
  if (status === "degraded") return 2;
  if (status === "warn") return 1;
  return 0;
}

function runningLine(lock: InstanceLockSnapshot): string {
  return `NerdGram is running (pid ${lock.pid}, heartbeat ${heartbeatAgeSeconds(lock)}s ago).`;
}

/** The folder report plus installs on this folder that run another release. */
async function doctorReport(): Promise<ReturnType<typeof dataHealthReport>> {
  const { refreshPresence } = await import("./instancePresence.js");
  await refreshPresence().catch(() => undefined);
  return dataHealthReport();
}

function printDoctor(io: Io, report: ReturnType<typeof dataHealthReport>, asJson: boolean, running?: InstanceLockSnapshot): number {
  const code = doctorExit(report.status);
  if (asJson) {
    const body = running
      ? { ok: code === 0, health: report.status, ...report, runningServer: { pid: running.pid, heartbeatSeconds: heartbeatAgeSeconds(running) } }
      : { ok: code === 0, health: report.status, ...report };
    io.stdout(`${JSON.stringify(body)}\n`);
  } else {
    io.stdout(`Data folder: ${report.status}. Writable: ${report.writable ? "yes" : "no"}.\n`);
    for (const issue of report.issues) {
      io.stdout(issue.severity === "info" ? `Info: ${issue.message}\n` : `${issue.message}\n`);
    }
    if (report.instanceConflict && !report.issues.some((issue) => issue.code === "instance-conflict")) {
      io.stdout(`${describeInstanceConflict(report.instanceConflict).message}\n`);
    }
    if (running) io.stdout(`${runningLine(running)}\n`);
  }
  return code;
}

type RemoteDoctor = {
  status?: string;
  writable?: boolean;
  issues?: { code?: string; message?: string }[];
  instanceConflict?: unknown;
};

async function doctorFromLockPort(port: number | null): Promise<{ body: string; report: RemoteDoctor } | null> {
  if (port == null) return null;
  try {
    const response = await localFetch(`http://127.0.0.1:${port}/api/doctor`, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) return null;
    const body = await response.text();
    const report = JSON.parse(body) as RemoteDoctor;
    if (!report || typeof report !== "object") return null;
    return { body, report };
  } catch {
    return null;
  }
}

function remoteHasConflict(report: RemoteDoctor): boolean {
  if (report.instanceConflict) return true;
  return (report.issues ?? []).some((issue) => issue.code === "instance-conflict");
}

function printRemoteDoctor(io: Io, fetched: { body: string; report: RemoteDoctor }, asJson: boolean): number {
  const code = doctorExit(fetched.report.status);
  if (asJson) {
    io.stdout(`${JSON.stringify({ ok: code === 0, health: fetched.report.status ?? "ok", ...fetched.report })}\n`);
  } else {
    io.stdout(`Data folder: ${fetched.report.status ?? "ok"}. Writable: ${fetched.report.writable ? "yes" : "no"}.\n`);
    for (const issue of fetched.report.issues ?? []) {
      if (issue.message) io.stdout(`${issue.message}\n`);
    }
  }
  return code;
}

function refuseLiveWrite(io: Io, lock: InstanceLockSnapshot, asJson: boolean): number {
  const message = `${runningLine(lock)} Stop NerdGram before nerdgram doctor --repair or --restore, or restore a quarantine set from Settings. Doctor will not write while that server holds the lock.`;
  if (asJson) io.stdout(`${JSON.stringify({ ok: false, error: message, status: null, code: "locked", health: "degraded" })}\n`);
  else io.stderr(`${message}\n`);
  return 2;
}

/** Local data-folder report. Exit 0 is ok, 1 is a warning, 2 is degraded. */
async function doctorCommand(io: Io, flags: Parsed["flags"]): Promise<number> {
  const asJson = flags.get("json") === true;
  const repair = flags.get("repair") === true;
  const restore = flagString(flags, "restore");
  const remote = flags.get("url");
  if ((repair || restore) && remote != null) {
    io.stderr("doctor --repair and --restore read the data folder on this computer. Leave --url off.\n");
    return 2;
  }
  if (remote != null && !repair && !restore) {
    const base = typeof remote === "string" && remote ? remote : (io.env.NERDGRAM_URL?.trim() || `http://127.0.0.1:${localListenPort(io.env)}`);
    let response: Response;
    try {
      response = await localFetch(new URL("/api/doctor", base.endsWith("/") ? base : `${base}/`));
    } catch (err) {
      io.stderr(`${err instanceof Error ? err.message : "The doctor request failed."}\n`);
      return 2;
    }
    const body = await response.text();
    if (!response.ok) {
      io.stderr(body.trim() ? `${body.trim()}\n` : `doctor failed (${response.status})\n`);
      return 2;
    }
    if (asJson) {
      io.stdout(body.endsWith("\n") ? body : `${body}\n`);
    } else {
      try {
        const report = JSON.parse(body) as { status?: string; writable?: boolean; issues?: { message?: string }[] };
        io.stdout(`Data folder: ${report.status ?? "ok"}. Writable: ${report.writable ? "yes" : "no"}.\n`);
        for (const issue of report.issues ?? []) {
          if (issue.message) io.stdout(`${issue.message}\n`);
        }
      } catch {
        io.stdout(body.endsWith("\n") ? body : `${body}\n`);
      }
    }
    try {
      const report = JSON.parse(body) as { status?: string };
      return doctorExit(report.status);
    } catch {
      return 2;
    }
  }
  const lock = await readInstanceLockFile();
  if (lock === "unreadable") {
    if (repair || restore) {
      io.stderr("The instance lock could not be read. Stop every NerdGram before doctor --repair or --restore.\n");
      return 2;
    }
    await ensureDataPrepared({ claimLock: false });
    recordDataIssue({
      code: "instance-conflict",
      severity: "warn",
      message: describeInstanceConflict({
        instanceId: "",
        hostname: "unreadable lock",
        pid: 0,
        startedAt: new Date().toISOString(),
        heartbeatAt: new Date().toISOString(),
        sameInstall: false,
      }).message,
    });
    return printDoctor(io, await doctorReport(), asJson);
  }
  const holder = lock ? lockHolderKind(lock) : "stale";
  if ((repair || restore) && lock && (holder === "local-server" || holder === "other-host")) {
    return refuseLiveWrite(io, lock, asJson);
  }
  if (lock && holder === "local-server" && !repair && !restore) {
    const fetched = await doctorFromLockPort(lock.port);
    if (fetched) return printRemoteDoctor(io, fetched, asJson);
    await ensureDataPrepared({ claimLock: false });
    return printDoctor(io, await doctorReport(), asJson, lock);
  }
  if (lock && holder === "other-host" && !repair && !restore) {
    const fetched = await doctorFromLockPort(lock.port);
    if (fetched && remoteHasConflict(fetched.report)) return printRemoteDoctor(io, fetched, asJson);
    await ensureDataPrepared({ claimLock: false });
    const identity = await getInstanceIdentity();
    const described = describeInstanceConflict({
      instanceId: lock.instanceId,
      hostname: lock.hostname,
      pid: lock.pid,
      startedAt: lock.startedAt,
      heartbeatAt: lock.heartbeatAt,
      sameInstall: lock.instanceId === identity.instanceId,
    });
    recordDataIssue({ code: "instance-conflict", severity: described.severity, message: described.message });
    return printDoctor(io, await doctorReport(), asJson);
  }
  if (restore) {
    try {
      const { restoreQuarantineSet } = await import("./dataHealth.js");
      const set = await restoreQuarantineSet(restore);
      if (asJson) io.stdout(`${JSON.stringify({ ok: true, restored: set })}\n`);
      else io.stdout(`Restored ${set.file} from ${set.path}. Diagrams were not changed.\n`);
      return 0;
    } catch (err) {
      const message = err instanceof Error ? err.message : "That quarantine set could not be restored.";
      if (asJson) io.stdout(`${JSON.stringify({ ok: false, error: message, status: null, code: "invalid" })}\n`);
      else io.stderr(`${message}\n`);
      return 2;
    }
  }
  if (repair) {
    try {
      const { repairDataFolder } = await import("./dataHealth.js");
      const report = await repairDataFolder({ claimLock: false });
      const code = printDoctor(io, report, asJson);
      if (!asJson) io.stdout("Repair finished. Diagrams were not changed.\n");
      return code;
    } catch (err) {
      if (err instanceof StrictInstanceConflict) {
        io.stderr(`${err.message}\n`);
        return 2;
      }
      throw err;
    }
  }
  try {
    await ensureDataPrepared({ claimLock: false });
  } catch (err) {
    if (err instanceof StrictInstanceConflict) {
      io.stderr(`${err.message}\n`);
      return 2;
    }
    throw err;
  }
  return printDoctor(io, await doctorReport(), asJson);
}

export async function main(argv: string[], io: Partial<Io> = {}): Promise<number> {
  const streams: Io = {
    stdout: io.stdout ?? ((chunk) => process.stdout.write(chunk)),
    stderr: io.stderr ?? ((chunk) => process.stderr.write(chunk)),
    env: io.env ?? process.env,
    stdin: io.stdin,
  };
  let parsed: Parsed;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    streams.stderr(`${message}\n`);
    return 2;
  }
  quietOutput = parsed.flags.get("quiet") === true;
  if (parsed.flags.get("version") === true && !parsed.command) {
    if (isJson(parsed.flags)) {
      streams.stdout(`${JSON.stringify({ ok: true, name: "nerdgram", version: cliVersion() })}\n`);
    } else {
      streams.stdout(`nerdgram ${cliVersion()}\n`);
    }
    return 0;
  }
  const helpTopic = parsed.command === "help" ? parsed.positionals[0] ?? "" : parsed.flags.get("help") === true ? parsed.command : "";
  if (helpTopic) {
    streams.stdout(commandHelp(helpTopic));
    return 0;
  }
  if (parsed.flags.get("help") === true || parsed.command === "" ) {
    streams.stdout(HELP);
    return 0;
  }
  try {
    assertCommandArgs(parsed);
    switch (parsed.command) {
      case "render":
        await renderCommand(parsed, streams);
        return 0;
      case "cluster":
        await clusterCommand(parsed, streams);
        return 0;
      case "list":
        await listCommand(parsed, streams);
        return 0;
      case "search":
        await searchCommand(parsed, streams);
        return 0;
      case "find":
        await findCommand(parsed, streams);
        return 0;
      case "check":
        return await checkCommand(parsed, streams);
      case "impact":
        await impactCommand(parsed, streams);
        return 0;
      case "trace":
        return await traceCommand(parsed, streams);
      case "next-free":
        await nextFreeCommand(parsed, streams);
        return 0;
      case "free-ports":
        await freePortsCommand(parsed, streams);
        return 0;
      case "rack-space":
        await rackSpaceCommand(parsed, streams);
        return 0;
      case "check-neighbors":
        return await checkNeighborsCommand(parsed, streams);
      case "check-config":
        return await checkConfigCommand(parsed, streams);
      case "get":
        await getCommand(parsed, streams);
        return 0;
      case "put":
        await putCommand(parsed, streams);
        return 0;
      case "export":
        await exportCommand(parsed, streams);
        return 0;
      case "site":
        return await siteCommand(parsed, streams);
      case "lint":
        return await lintCommand(parsed, streams);
      case "repair-links":
        await repairLinksCommand(parsed, streams);
        return 0;
      case "rename":
        await renameCommand(parsed, streams);
        return 0;
      case "move":
        await moveCommand(parsed, streams);
        return 0;
      case "duplicate":
        await duplicateCommand(parsed, streams);
        return 0;
      case "delete":
        await deleteCommand(parsed, streams);
        return 0;
      case "generate":
        await generateCommand(parsed, streams);
        return 0;
      case "convert":
        await convertCommand(parsed, streams);
        return 0;
      case "refresh":
        await refreshCommand(parsed, streams);
        return 0;
      case "diff":
        await diffCommand(parsed, streams);
        return 0;
      case "baseline":
        await baselineCommand(parsed, streams);
        return 0;
      case "tags":
        await tagsCommand(parsed, streams);
        return 0;
      case "replace":
        await replaceCommand(parsed, streams);
        return 0;
      case "template":
        await templateCommand(parsed, streams);
        return 0;
      case "token":
        await tokenCommand(parsed, streams);
        return 0;
      case "sync":
        return await syncCommand(parsed, streams);
      case "backup":
        return await backupCommand(parsed, streams);
      case "https":
        return await httpsCommand(parsed, streams);
      case "trust":
        return await trustCommand(parsed, streams);
      case "doctor":
        return await doctorCommand(streams, parsed.flags);
      case "mcp":
        try {
          await mcpCommand(parsed, streams);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          streams.stderr(`${message}\n`);
          return 1;
        }
        return 0;
      default:
        throw usageError(`Unknown command ${parsed.command}. Run nerdgram --help.`);
    }
  } catch (err) {
    const message = missingFileMessage(err) ?? (err instanceof Error ? err.message : String(err));
    const code = failureCode(err);
    const usage = err instanceof CliError && err.usage;
    if (isJson(parsed.flags)) {
      const errors = err instanceof CliError && Array.isArray(err.details?.errors) ? err.details.errors : undefined;
      streams.stdout(
        `${JSON.stringify({ ok: false, error: message, status: failureStatus(err), ...(code ? { code } : {}), ...(errors ? { errors } : {}) })}\n`,
      );
    } else streams.stderr(`${message}\n`);
    return usage ? 2 : 1;
  }
}

/** A sentence for a file that is not there, in place of Node's ENOENT text and its full path. */
function missingFileMessage(err: unknown): string | null {
  const { code, path: file, syscall } = (err ?? {}) as NodeJS.ErrnoException;
  if (code !== "ENOENT" || syscall !== "open" || !file) return null;
  const relative = path.relative(process.cwd(), path.resolve(file));
  return `Could not find ${relative && !relative.startsWith("..") ? relative : file} on this computer. The command looks for a local path, not one in the library.`;
}

function commandHelp(command: string): string {
  const lines = HELP.split("\n").filter((line) => line.includes(`nerdgram ${command} `) || line.startsWith(`  nerdgram ${command}`));
  if (lines.length === 0) return `${HELP}\nUnknown command ${command}.\n`;
  return [`nerdgram ${command}`, "", ...lines, "", "Global flags: --json, --quiet/-q, --url, --token, --help, --version/-v.", "Unknown flags and extra arguments exit 2."].join("\n") + "\n";
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const invoked = path.resolve(entry);
  const self = fileURLToPath(import.meta.url);
  return invoked === self || invoked.endsWith(`${path.sep}cli.ts`) || invoked.endsWith(`${path.sep}cli.js`);
}

if (isDirectRun()) {
  main(process.argv.slice(2))
    .then(async (code) => {
      await shutdownCli();
      process.exit(code);
    })
    .catch(async (err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      await shutdownCli().catch(() => undefined);
      process.exit(1);
    });
}
