# nerdgram command

`nerdgram` is the command-line client for NerdGram1337.

[Back to the documentation index](README.md)

## Contents

- [Install](#install)
- [Use](#use)
- [One call builds the whole diagram](#one-call-builds-the-whole-diagram)
- [Command to route map](#command-to-route-map)
- [MCP](#mcp)
- [Continuous integration](#continuous-integration)

`nerdgram` is the command-line client for NerdGram1337. The npm package name is `nerdgram1337`. The command it installs is `nerdgram`. This page is the install and the commands you run against a server that is already up. `nerdgram` is the client for that API. It talks to a NerdGram server on this machine, or on another machine that can reach the tool port. `lint` and `render` of a `.mmd` file that is already on disk do not need the server. `convert` of a saved export does not need the server either. `generate` and `refresh` follow the [one-call model](api.md#one-call-builds-the-whole-diagram): each call sends the complete data, and the path is the id. Every command and the route it calls is in [Command to route map](#command-to-route-map).

## Install

Node.js 22 or newer, and npm 10 or newer.

```bash
npm install -g nerdgram1337
```

```bash
npx nerdgram1337 --help
```

`npm install -g` puts `nerdgram` on your `PATH`. `npx` runs the command without a global install. The package is public. If the shell cannot find it, open a new terminal. npm warns when its global bin directory is not on `PATH`. `npx` downloads the package and runs the command without a global install. Point `NERDGRAM_URL` at the running app. The default is `http://127.0.0.1:8787`, which is right when the app is on the same computer. Node.js 22 or newer and npm 10 or newer are the same versions [the app uses](install.md#nodejs).

**Do not run `npx nerdgram1337` inside a checkout of this repository.** The root `package.json` is also named `nerdgram1337` and has no `bin`. From that directory, npm stops with `could not determine executable to run`. Use `npm install -g` or `npx` from any other directory.

From a checkout, after `npm run build`, run the program from the repository root with `node server/dist/cli.js` in place of `nerdgram`. The `nerdgram` bin in `server/package.json` points at `server/dist/cli.js`, but installing the app does not link it, so `npm exec --prefix server -- nerdgram` does not print the command list. The shell reports `nerdgram: not found`.

```bash
node server/dist/cli.js --help
```

Inside the running container the image already puts `nerdgram` on `PATH`:

```bash
docker exec -e NERDGRAM_TOKEN=ng_your_token nerdgram1337 nerdgram list
```

The install downloads Mermaid 13, its ELK, grid, and tidy-tree layouts, its hand-drawn and math plugins, and Puppeteer's chrome-headless-shell. Offline `lint` and SVG `render` use Mermaid alone. Offline PNG render and a lens render also launch the shell. Commands that only call the API do not launch the shell. That shell is the large part of the install. The linux/amd64 server image uses the same kind of shell. The linux/arm64 image uses Debian chromium. See [Install](install.md#docker).

npm 11 can print `puppeteer (postinstall) not yet covered by allowScripts` during `npm install -g nerdgram1337`. That warning means npm has not yet classified Puppeteer's install script. The Chrome download still runs. Offline PNG render still works after that install, including when `PUPPETEER_CACHE_DIR` was empty before the install and Chrome was downloaded into it. You do not need to set `ignore-scripts` or approve the script by hand for the render command to work.

The `cli/` directory is what gets published. Its `prepack` script bundles that program into `cli/dist` before `npm pack` or `npm publish`. The bundle also holds the code that cleans SVG, `htmlparser2` and `dom-serializer`, at the versions in `server/package-lock.json`, so a CLI install does not download them. `cli/dist/THIRD-PARTY-LICENSES.txt` has the licenses of the bundled code. The Docker image does not use the bundle. It puts `node /app/server/dist/cli.js` on `PATH` as `nerdgram`. The package readme that npm shows is [`cli/README.md`](../cli/README.md).

## Use

`NERDGRAM_URL` overrides the default. When it is unset, `nerdgram` uses `http://127.0.0.1` and the `PORT` environment variable. When `PORT` is unset, it is the port saved in Settings, or `8787`. `--url` overrides both. `NERDGRAM_TOKEN` is an automation token from Settings. `--token` overrides it. `nerdgram --version` prints `nerdgram` and the version with its code name, such as `nerdgram v3.5.9 Lodestar`, then exits. `nerdgram doctor` prints the data-folder report for this computer. It exits 0 when that folder is fine, 1 for a warning, and 2 when the folder is not writable.

An info note, such as a case-insensitive disk, prints as `Info:` and does not change that exit code. It does not take or refresh `.meta/instance-lock.json`. A server that is already running on this machine is not a second instance. Doctor asks that server for `GET /api/doctor` on `127.0.0.1` and the port stored in the lock when it can. If it cannot, the report says NerdGram is running, with the pid and the age of the heartbeat, and that line is not a warning. `--json` prints that report and nothing else. `--repair` quarantines bad settings and history files, restores fresh copies, removes old temp files, and runs migrations.

It does not change diagrams. `--restore <ts>` copies that quarantine set back. Both refuse while a live server holds the lock. Stop the app first, or restore a quarantine set from Settings. `--url http://127.0.0.1:8787` reads `GET /api/doctor` from a running server instead of the local folder. `--json` prints one JSON object and nothing else. Success is `{"ok":true, ...}` with that command's fields, such as `path`, `hits`, `diagnostics`, `folders`, and `files`. Failure is `{"ok":false,"error","status"}` on stdout, and the process exits `1`.

`status` is the HTTP status when the failure has one, such as `500` when a render's SVG would not parse, or `null` when it does not. `code` is set when one is known. Exit 0 is success. Exit 1 is a runtime error, a lint finding, a `check` warning, a `check-config` or `check-neighbors` difference, or a `trace` that matches no cable. Exit 2 is a usage error, including an unknown flag, or a degraded doctor report. `ok` is true only for exit 0. `--quiet` and `-q` hide the human success text. `nerdgram <command> --help` prints that command. Accepted flags include `--output` / `-o`, `--direction`, `--title`, and `--no-update-links`.

`generate --format network` needs `--view l3` (subnets), `--view l2` (VLANs, trunks, and LAGs), or `--view layered` (both, with element tags). `--group-by` and `--vlan` are not used with layered. `--include-down` draws shutdown and down interfaces. `--vlan` is an integer from 1 to 4094 and keeps Layer 2 links that carry that VLAN. `--group-by` is `platform` or `capability` for CDP and LLDP, `vrf` for a Layer 3 network view, and `site`, `role`, or `platform` for a Layer 2 network view. `refresh` rejects `--view`. The view is already in the diagram. `render <file> --server` renders a workspace path such as `Sites/Campus.mmd`. A file on this computer is rendered without `--server`. Passing that file with `--server` says so, instead of `Not found`.

```bash
export NERDGRAM_URL=http://127.0.0.1:8787
export NERDGRAM_TOKEN=ng_your_token

nerdgram list
nerdgram list Sites --limit 50
nerdgram search Atlanta
nerdgram search Atlanta --limit 20 --cursor <token>
nerdgram search Atlanta --all
nerdgram find 10.20.30.7
nerdgram find "VLAN 30" --kinds ipplan,diagram
nerdgram find CKT-1001 --json
nerdgram check Sites/Campus.cablemap.json
nerdgram impact device Sites/Hall.racks.json core-sw1
nerdgram impact pdu Sites/Hall.racks.json PDU-A + pdu Sites/Hall.racks.json PDU-B
nerdgram impact device Sites/Hall.racks.json core-sw1 --runbook "Changes/Replace core-sw1.runbook.json"
nerdgram trace Sites/Campus.cablemap.json B1-07
nerdgram trace Sites/Campus.cablemap.json Backbone-A --strand 7
nerdgram next-free Sites/Campus.ipplan.json 10.20.0.0/16 24 --count 3
nerdgram free-ports Sites/Hall.racks.json --device core-sw-01 --speed 10G
nerdgram rack-space Sites/Hall.racks.json 2 --full-depth --power 350 --supplies 2
nerdgram check-config Sites/Campus.ipplan.json core-sw1.cfg
nerdgram site show Sites/Campus.site.json
nerdgram site link Sites/Campus.site.json
nerdgram site link Sites/Campus.site.json --suggested
nerdgram site export Sites/Campus.site.json -o Campus.zip
nerdgram check-neighbors Sites/Campus.cablemap.json core-sw1-cdp.txt
nerdgram get Welcome.mmd -o Welcome.mmd
nerdgram get Campus.mmd --bake-labels -o Campus-labels.mmd
nerdgram put Notes.mmd ./Notes.mmd
nerdgram export Examples -o ./exported
nerdgram lint Welcome.mmd
nerdgram rename Notes.mmd Archive/Notes.mmd
nerdgram move Campus.mmd Sites
nerdgram duplicate Campus.mmd --copy-data
nerdgram duplicate Campus.mmd --share-data
nerdgram delete Notes.mmd --keep-data
nerdgram delete Notes.mmd --with-data
nerdgram template save Campus.mmd --name Campus
nerdgram template rm campus
nerdgram repair-links
nerdgram repair-links --apply
nerdgram generate --path Campus.mmd --data docs/samples/campus-links.csv
nerdgram generate --path Core.mmd --data docs/samples/neighbors/cisco-ios-cdp.cdp --format cdp
nerdgram generate --path Core.mmd --data docs/samples/neighbors/cisco-ios-lldp.lldp --format lldp
nerdgram generate --path Edge.mmd --data docs/samples/neighbors/lldpd.json --format lldp --local-device edge
nerdgram generate --path Core.mmd --data docs/samples/neighbors/cisco-ios-cdp.cdp --format cdp --lens-tags
nerdgram generate --path Campus-L3.mmd --data docs/samples/network/campus.network.json --format network --view l3
nerdgram generate --path Campus-L2.mmd --data docs/samples/network/campus.network.json --format network --view l2 --group-by site
nerdgram convert netbox docs/samples/translators/netbox/campus.json -o campus.network.json
nerdgram convert librenms docs/samples/translators/librenms/campus.json -o campus.network.json
nerdgram refresh Campus.mmd
nerdgram diff Campus.mmd --from "Baseline - pre-change" --to current --format md
nerdgram diff Campus.mmd --from "Baseline - pre-change" --format svg -o campus-diff.svg
nerdgram baseline Campus.mmd --name "Baseline - pre-change"
nerdgram tags Campus.mmd
nerdgram tags add Campus.mmd "core>idf1" cable:B1-07 l1
nerdgram tags remove Campus.mmd core l2
nerdgram tags inspect Campus.mmd "core>idf1"
nerdgram tags link Campus.mmd Sites/Campus.cablemap.json
nerdgram tags unlink Campus.mmd Sites/Campus.cablemap.json
nerdgram replace CORE-SW1 ATL-CORE-01 --folder Sites/ATL
nerdgram replace CORE-SW1 ATL-CORE-01 --yes
nerdgram replace CORE-SW1 ATL-CORE-01 --regex --yes
nerdgram replace --undo <id>
nerdgram render Welcome.mmd -o Welcome.svg
nerdgram render Welcome.mmd -o Welcome.png
nerdgram render Welcome.mmd -o Welcome.html
nerdgram render Sites/Campus.mmd --server -o Campus-l3.svg --lens routing
nerdgram render Campus.mmd -o Campus-vlan10.png --view vlan:10
nerdgram cluster Campus.mmd
nerdgram cluster Campus.mmd --accept all -o Campus-grouped.mmd
nerdgram token create --name ci --scope read-write
nerdgram token list
nerdgram token revoke <id>
nerdgram backup status
nerdgram backup now
nerdgram backup set --folder /mnt/nas/nerdgram --every daily --keep 14
nerdgram backup restore latest
nerdgram sync status
nerdgram sync login --client-id Iv1.yourClientId
nerdgram sync connect --name nerdgram-diagrams
nerdgram sync server https://git.example.com/team/diagrams.git --username casey
nerdgram sync now
nerdgram sync pull
nerdgram sync resolve Sites/Campus.mmd --keep local
nerdgram sync documents on
nerdgram sync auto-pull on
nerdgram sync open-warnings on
nerdgram sync disconnect
nerdgram trust list
nerdgram trust add company-ca.pem
nerdgram trust add company-ca.pem --yes
nerdgram trust remove <fingerprint>
nerdgram https status
nerdgram https make 192.168.1.10 nerdgram.example --auto-renew
nerdgram https renew
nerdgram https auto-renew on
nerdgram https off
```

When NerdGram has a certificate, commands on the same machine need no change. From another machine, use the `https://` address. When your own CA signed the certificate, also set `NODE_EXTRA_CA_CERTS` to the CA certificate file. See [Clients](https.md#clients).

`trust` keeps the certificates of other servers that NerdGram connects to, such as a company Git server. `add` shows what a file holds and changes nothing until `--yes`. `-` reads the file from standard input, for `docker exec -i`. `add` and `remove` work only on the NerdGram machine, need no token, and take effect without a restart. They do not change what this command itself trusts. See [Trust another server](https.md#trust-another-server).

`https` manages the certificate of NerdGram itself, for a container that is open to a network or a machine with no browser. `make` creates a self-signed certificate for the names and addresses you give, with `--key-size` 2048, 3072, 4096, or 8192, and turns HTTPS on at once. `off` goes back to plain HTTP. Both need `--yes` to delete a certificate that NerdGram did not make. All but `status` work only on the NerdGram machine. See [Manage it in a terminal](https.md#manage-it-in-a-terminal).

`render` writes `.svg`, `.png`, or `.html`. Another extension stops with `The output file must end in .svg, .png, or .html.` `.html` is one offline page: the SVG is inlined, and the file does not fetch anything. `--server` still asks the API for SVG or PNG. An `.html` name is wrapped on this computer after that SVG comes back. `jpg` and `pdf` are browser exports. A `.png` is drawn on the diagram theme's own page color, the same as an editor export and as [`/api/v1/render`](api.md#png-page-color). `--lens` and `--view` draw one lens or view of a flowchart with layers on, with the nodes and links outside it dimmed, as in [Render a lens or view](api.md#render-a-lens-or-view). `--lens` is `physical`, `switching`, `routing`, `wan`, or `everything`. `--view` is `l1`, `l2`, `l3`, `circuits`, `vlan:<id>`, `vrf:<name>`, `site:<name>`, or `subnet:<prefix>`. Both work with `--server`, on a file on this computer, and for `.html`. The line it prints names the view, such as `Wrote Campus-l3.svg (Routing lens)`. With `--server` a lens also draws only its own labels. A file on this computer has no linked documents, so it has no labels to narrow. A lens or view the diagram has nothing tagged for exits 1 and lists the ones it has. `cluster` reads a local flowchart and prints suggested groups. It does not write. `--accept` with `-o` writes a copy and leaves the original file alone. `render` and `lint` of a `.mmd` file on disk do not need a server. `cluster` does not need a server. A diagram with [IP labels](features.md#ip-labels), [cable labels](features.md#link-a-diagram-to-a-cable-map), or [circuit labels](features.md#link-a-diagram-to-a-circuit-inventory) on gets them only from `render --server`, which reads the linked documents in the library. A file rendered on this computer is drawn as it is. `get --bake-labels` returns the diagram with those labels [written into the text](features.md#write-labels-into-the-file) and the label settings removed, for a file shared outside NerdGram. It does not change the file in the library.

`convert` does not need a server. `--server` sends `render` to the API instead. A file with the line `%% nerdgram: warnings=muted`, after any YAML front matter, omits warnings from `lint`. Errors are still reported, and `--strict` still exits 1 for a warning on a diagram that is not muted. `nerdgram lint Welcome.mmd` is a workspace path: it needs a running server and `NERDGRAM_TOKEN` unless a file named `Welcome.mmd` is already in the current directory.

In a checkout the sample is `diagrams/Welcome.mmd`, and `nerdgram lint diagrams/Welcome.mmd` (or `node server/dist/cli.js lint diagrams/Welcome.mmd` after `npm run build`) does not need a server. `lint` exits `1` when a diagnostic is an error. `--strict` also exits `1` for warnings. `lint` through a server also reports the [linked-data checks](features.md#linked-data-checks) for a diagram that links an IP plan, cable map, circuit inventory, or rack elevation, such as `linked-unknown-cable`, `linked-circuit-term`, or `linked-unknown-device`. They are warnings. A file on disk checked without a server skips them, because there is no library to read.

`rename`, `move`, `duplicate`, and `delete` need the server and a read-write token. `rename` and `move` also move a sibling CSV, JSON, network JSON, CDP, or LLDP file and update `nerdgram.source`. `duplicate --copy-data` copies that file onto the new diagram. `duplicate --share-data` keeps both diagrams on the original file. `delete --with-data` moves the file to the trash with the diagram. `delete --keep-data` leaves it in the workspace. When a data file is present and the flag is omitted, `duplicate` and `delete` stop and list the file.

Without a sibling data file, `nerdgram duplicate <path>` and `nerdgram delete <path>` need no data flag. `nerdgram template save <diagram> [--name <name>] [--replace]` copies that diagram into `<data>/.templates`. `nerdgram template rm <id>` deletes a user template. Built-in templates are refused. Those two write this computer's data directory and do not call the API.

`nerdgram repair-links` prints the preview and writes nothing. `--dry-run` is the same. `--apply` saves the rewrites. A read token can run the preview. `--apply` needs a read-write token.

`nerdgram diff <path> --from <id|name|current> [--to <id|name|current>] [--format md|json|svg]` compares two revisions of one diagram, or a revision and the current file. `--to` defaults to `current`. `--from` and `--to` accept a revision id, a baseline name, or `current`. `--format md` prints a Markdown change summary. `--format json` prints the structured diff, including nodes and edges for a flowchart and a text diff for every diagram type. `--format svg` writes the read-only coloured picture and needs `-o file.svg`. A diagram that is not a flowchart has no picture; the command says to use `md` or `json`. The diagram file is not modified. A read token is enough.

`nerdgram list [folder] [--limit n] [--cursor token]` lists one folder. `nerdgram search <query> [--limit n] [--cursor token] [--all]` searches. Omit `limit`, `cursor`, and `all` and the result is the same capped list as before: at most 40 hits. `--limit` is a whole number from 1 to 500 and pages every match. `--cursor` is the previous page's `nextCursor` and is only valid with `--limit`. `--all` follows `nextCursor` until the last page and prints every match. It uses `--limit` as the page size, or 100 when `--limit` is omitted. A bad `limit` or `cursor` is rejected. `NERDGRAM_URL` and `--url` choose the server, the same as the other commands.

`nerdgram baseline <path> --name "…" [--note "…"] [--id <revision>]` saves the current diagram as a named baseline. `--id` names an existing revision instead of snapshotting the current file. Each diagram keeps the last 100 unnamed revisions. A name is kept when that limit drops older saves. Named baselines stop at 100, or at `NERDGRAM_BASELINE_CAP` when that is a whole number from 1 to 1000. Anything else stays at 100. The command needs a read-write token. Removing a name is `DELETE /api/v1/history/baseline`.

`nerdgram tags <path> [--all]` prints the documents a diagram links and each tagged node and link with its tags. `--all` also prints the elements with no tags. A link is `from>to#n`, where `n` counts the links between that pair from 0. Quote a link ref in the shell, because `>` redirects. `nerdgram tags add <path> <ref> <tag>...` and `nerdgram tags remove <path> <ref> <tag>...` edit the tag lines as the editor's inspector chips do. `nerdgram tags inspect <path> <ref>` prints what the inspector shows for that element: its tags, and each VLAN, subnet, VRF, cable, circuit, or rack device with the lines from the linked document that defines it. `nerdgram tags link <path> <document>` links an IP and VLAN plan, cable map, circuit inventory, or rack elevation and turns layers on. `nerdgram tags unlink <path> <document>` unlinks it, and the tags stay. Listing and inspect need a read token. The other four need a read-write token, and they are refused while the diagram is open in an editor. The routes are in [Diagram tags and linked documents](api.md#diagram-tags-and-linked-documents).

`nerdgram find <value> [--kinds diagram,cablemap,circuits,runbook,racks,ipplan,site]` lists every document that holds one value, with each match on its own line: where it is, the field, and the value. An address matches the subnets that hold it. A prefix matches the subnets and hosts inside it. `VLAN 30`, `vlan:30`, and a bare `30` match VLAN fields. Other text matches with case ignored. `--kinds` limits the document kinds. `--json` prints the `GET /api/v1/find` body.

`nerdgram check <document>` prints the warnings the editor shows for a cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, or site package. The file extension picks the kind. It exits 1 when there is a warning, so a CI job can fail on it, and 0 when there is none. When the document has its warnings muted, the list is empty and `--json` has `muted: true`. A diagram uses `nerdgram lint`.

`nerdgram lint` also takes one of those documents, and `nerdgram lint` with no path checks them all with the diagrams. It treats their findings the way it treats a diagram's: a file that is not valid is an error and exits 1, and a warning exits 1 only with `--strict`. Use `check` to fail on any warning in one document. A document file on disk is checked by itself, with no server and without the checks against other documents.

`nerdgram impact device|pdu|cable|fiber|circuit <document> <name>` lists what depends on one item, the same as the [Impact view](features.md#impact-view). `<document>` is the rack elevation, cable map, or circuit inventory that holds it, and `<name>` is its name or row id. A name that two rows share is refused, and the message asks for the row id. A `+` on its own adds another item, up to 20, and all of them are worked out as one outage. `--runbook <path>` creates a [change runbook draft](features.md#create-a-runbook-from-impact-view) from the result instead of printing it. It needs a read-write token and a path that is not taken. The report covers recorded cabling only, not routing or failover.

`nerdgram trace <cable map> <cable> [--strand n]` prints each hop of a cable through the patch panels. `<cable>` is a cable ID, a row id, or the text of an end. It exits 1 when no cable matches. With `--strand n`, `<cable>` is a fiber cable's name or row id, and it follows that strand through every splice, with the splice count and the total loss.

`nerdgram next-free <plan> <block> <length> [--vrf name] [--count n]` lists the lowest free prefixes of that length in a block. Without `--vrf` it looks in the global table. `--count` is from 1 to 64. It does not write the plan. When no space is free it says so and exits 0.

`nerdgram free-ports <rack elevation> [--device name] [--rack name] [--type type] [--speed speed] [--poe level]` lists the device ports with nothing recorded on them, the same as [Find a free port](features.md#find-a-free-port). A line that starts with `check:` is a port marked Free that a cable or circuit is on. The last lines say how many ports were left out, and why. It does not reserve a port, and exits 0 when none is free.

`nerdgram rack-space <rack elevation> <height> [--face front|rear] [--full-depth] [--power watts] [--weight n] [--supplies n] [--row name] [--rack name]` lists the gaps that hold a device of that height, the same as [Find rack space](features.md#find-rack-space). `--weight` is in the rack elevation's own unit. The smallest gap that fits is first, and racks over a limit are last with the reason. It adds nothing, and exits 0 when no gap fits.

`nerdgram check-config <plan> [config file] [--format ios|nxos|eos|junos|junos-set]` compares a device configuration with an IP and VLAN plan, the same as [Check against an IP plan](features.md#check-against-an-ip-plan). Without a file, or with `-`, it reads standard input. It detects the format unless `--format` names one. Each difference prints with its line, and it exits 1 when there is one, so a CI job can fail on it. The text goes to your NerdGram server, which does not save or log it. The limit is 5 MB.

`nerdgram check-neighbors <cable map> [output file] [--local-device name]` compares CDP or LLDP neighbor detail with a cable map, the same as [Check a cable map against CDP or LLDP output](features.md#check-a-cable-map-against-cdp-or-lldp-output). Without a file, or with `-`, it reads standard input. `--local-device` names the device when the output has no prompt. It exits 1 when there is a difference. A recorded cable that is only not seen prints as `not seen:` and does not change the exit status, because its port may be down. The text goes to your NerdGram server, which does not save or log it. The limit is 5 MB.

`nerdgram site show <site package>` prints the [site page](features.md#site-page): the linked documents, circuits, subnets, VLANs, upcoming changes, suggested documents, and documents that are not linked to each other.

`nerdgram site link <site package> [<document> <document>] [--suggested]` [links the documents to each other](features.md#link-the-documents-to-each-other), so that they check each other. With only the package it lists the missing links and changes nothing. With two documents it links the first to the second. `--suggested` makes every suggested link. It prints each link made, each document skipped with the reason, and the problems the checks find now. It exits 1 when a document was skipped. Making links needs a read-write token.

`nerdgram site export <site package> -o <file>` writes the [archive](features.md#export-a-site-package) that **Export** makes in the app, as `.zip`, `.tar.gz`, or `.tgz` by the file name. `--no-originals` leaves out the NerdGram files, and `--with-data` adds the data files of generated diagrams. It exits 1 when a document has no copy or was left out, so a script notices. The archive is still written, and its `manifest.json` names each one.

These nine need a running server and a read token, except where a read-write token is named. `--json` prints the API body.

`nerdgram replace <find> <replace> [--folder path] [--regex] [--whole-word] [--match-case] [--front-matter] [--no-recursive] [--dry-run] [--yes]` previews a replace across diagrams. The default prints the preview and writes nothing. `--dry-run` is that default. `--yes` applies the preview, skipping a diagram that would not parse, a diagram open in an editor, and a file that changed after the preview. Each saved diagram gets a revision first. `--folder` limits the scope. `--no-recursive` does not enter subfolders. The body is searched unless `--front-matter` is set. Hidden files, `.meta`, trash, and templates are not changed.

`nerdgram replace --undo <id>` restores that operation and skips a file edited since. Preview is `POST /api/v1/replace/preview` and needs a read token. Apply is `POST /api/v1/replace/apply` and undo is `POST /api/v1/replace/undo`. Both need a read-write token. The same three paths exist under `/api`. Mutating calls need `Content-Type: application/json`.

The `generate` lines that pass `docs/samples` are run from the repository root, and they need the server and token. `convert` is run from the repository root when the sample path is `docs/samples`, and it does not need the server or a token. `export <target>` is the same: it reads a file on this computer and does not need the server. `export <folder>` still needs the server. `cluster` reads a local file and does not need the server. Offline `lint`, `render`, `cluster`, `convert`, and design `export` do not need the server. `nerdgram token` needs the server on this machine and does not use `NERDGRAM_TOKEN`.

The `backup` commands need the server and do not use `NERDGRAM_TOKEN`. [Scheduled backups](data-and-backups.md#scheduled-backups) has the setup.

| Command | What it does |
| --- | --- |
| `backup status` | Shows the folder, the schedule, the last result, and the backups in the folder. |
| `backup now` | Makes a backup and reads it back. |
| `backup set` | Changes the settings. `--folder` is an absolute path and works only on the NerdGram machine. `--every` is `daily`, `weekly`, or `off`. `--keep` is 1 to 365. |
| `backup restore <name\|latest>` | Copies the documents into a new library folder. `--in-place` shows what restoring over the library would change, and `--in-place --yes` does it. |

They exit with 1 when there is a problem.

The `sync` commands do not use `NERDGRAM_TOKEN` either. [Git sync](github-sync.md) has the setup.

| Command | What it does |
| --- | --- |
| `sync status` | Shows the account, the repository, what is copied, waiting changes, problems, and conflicts. |
| `sync login --client-id <id>` | Prints a GitHub link and a code, then waits. Runs only on the NerdGram machine. |
| `sync server <address>` | Signs in to [another Git server](github-sync.md#another-git-server). It asks for the access token, or reads it from stdin. `--username`, `--branch`, `--commit-name`, and `--commit-email` are optional. `--sign-in gitlab\|github-enterprise --client-id <id>` uses company sign-in. `--allow-http` accepts an unencrypted address. Runs only on the NerdGram machine. |
| `sync author` | Sets who commits name on another Git server, with `--commit-name` and `--commit-email`. An empty value goes back to the default. On GitHub they name the signed-in account. Runs only on the NerdGram machine. |
| `sync connect` | Creates or reuses a repository. `--name` sets it (default `nerdgram-diagrams`). `--name <owner>/<repo>` uses one that exists, such as an organization's, and never creates it. `--public` makes it public, `--diagrams-only` leaves tool documents out, and `--confirm-non-empty` allows one that already has commits. After `sync server`, it starts syncing with that repository, and `--name` and `--public` do nothing. |
| `sync now` | Sends local changes. |
| `sync pull` | Brings in changes from the server. |
| `sync resolve [path] --keep local\|remote\|both` | Settles one conflict, or all of them without a path. |
| `sync documents on\|off` | Includes tool documents, or leaves them out. |
| `sync auto-pull on\|off` | Brings in changes from the server about once a minute, or only with `sync pull`. See [Automatic pull](github-sync.md#automatic-pull). |
| `sync open-warnings on\|off` | Warns when a teammate has a file open, and shows them yours. It needs automatic pull. See [Open file warnings](github-sync.md#open-file-warnings). |
| `sync disconnect` | Deletes the saved token and the sync settings. Runs only on the NerdGram machine. |

`author`, `connect`, `now`, `pull`, `resolve`, `documents`, `auto-pull`, and `open-warnings` exit with 1 when there is a problem or an open conflict. `--json` prints the whole status. In it, `docsUrl` is the guide's address inside the running app, and `docsGuide` is its file in a checkout.

Every other command needs the server and a token. `nerdgram token create --name <name> --scope read|read-write` prints the token once. `nerdgram token list` prints the id, the scope, the state (`active` or `revoked`), the token prefix, and the name. `nerdgram token revoke <id>` revokes that token. In Docker, run token commands and `sync login`, `sync author`, and `sync disconnect` with `docker exec nerdgram1337` so the connection is loopback inside the container.

### Convert an export

`nerdgram convert <source> [file] [-o out.network.json]` reads a saved export and writes canonical network JSON. `<source>` is a translator id. `nerdgram convert` with no source prints the installed ids. Omit the file, or pass `-`, to read stdin. `-o` writes the document to that file. Without `-o`, the document is the only thing on stdout, so it can be piped. Warnings go to stderr. `--json` prints one object with `source`, `document`, and `warnings` when there is no `-o`. With `-o`, `--json` prints `source`, `output`, `warnings`, and `bytes`, and the file is the document. The file is valid network JSON.

An unknown source, a file that is not JSON or YAML, and a file larger than 4 MiB exit 1. The API body stays JSON. YAML is for a file on disk, such as a testbed. The command does not log in and does not call out. The same mapping is `POST /api/v1/convert/<source>`. Field tables are in [Translators](translators.md).

```bash
nerdgram convert netbox docs/samples/translators/netbox/campus.json -o campus.network.json
nerdgram convert librenms docs/samples/translators/librenms/devices-only.json
nerdgram generate --path Campus-L3.mmd --data campus.network.json --format network --view l3
```

### Export a design

`nerdgram export <target> <diagram.mmd|file.network.json> [-o file]` writes a file for another tool. `<target>` is an exporter id. `nerdgram export` with no arguments prints both usage forms and the installed ids. A diagram needs a sibling `.network.json`. `-o` writes the file. Several files, such as a Nornir inventory, need `-o` to be a directory. Without `-o`, one file is the only thing on stdout. Warnings go to stderr. `--map file.yml` overrides the built-in mapping table. The command does not log in. `nerdgram export <folder> -o dir/` is still the folder export and still needs the server. Field tables are in [Design exports](exports.md).

```bash
nerdgram export pyats docs/samples/network/campus.network.json -o campus.yml
nerdgram export containerlab docs/samples/network/campus.network.json -o campus.clab.yml
```

### One call builds the whole diagram

`nerdgram generate` and `nerdgram refresh` do not build a diagram up across several calls. Each call sends the complete data, and the server builds the complete generated diagram from that call. A later call on the same path replaces the generated block. It does not add to it. `POST /api/v1/generate/refresh` rewrites only the lines between `%% nerdgram:generated` and `%% nerdgram:generated end`. A device or link left out of the new data drops off the diagram. Notes, styling, and hand-added nodes outside those markers stay. The workspace path, such as `Network/Core.mmd`, is the id the refresh uses.

Paste every device's CDP or LLDP output into one file, one after another, and pass that file to `--data`. The previous diagram is saved as a revision when the refresh is written, so `nerdgram diff` and baselines can compare old against new.

```bash
nerdgram generate --path Network/Core.mmd --data docs/samples/neighbors/cisco-ios-cdp.cdp --format cdp
nerdgram refresh Network/Core.mmd --data docs/samples/neighbors/cisco-ios-cdp.cdp
```

`generate` is `POST /api/v1/generate/upsert`. The first run creates the diagram. The next run of the same path updates the generated block and the data file beside it. Notes outside the generated markers stay. `--create-only` is `POST /api/v1/generate` and returns **409** when the path already exists. `refresh` is `POST /api/v1/generate/refresh` with `save: true`, and with `writeData: true` when `--data` is set. `format` on refresh comes from the diagram, so the new file has to match the format `generate` stored.

CDP and LLDP use `--format cdp` or `--format lldp`, `--group-by platform|capability`, and `--local-device` when the paste has no prompt. `--lens-tags` writes `l1`, `l2`, and `l3` tags from the reported capabilities and turns layers on, as in [Tag for lenses](generate-from-data.md#tag-for-lenses). A Cisco routing table uses `--format route`. ARP and MAC tables use `--format arpmac`. `--hosts` is `ports`, `port-counts`, or `vlan-counts` for either. `--local-device` names a paste that has no prompt. The paste is still at most 4 MiB. Network JSON uses `--format network` and `--view l3`, `--view l2`, or `--view layered`. `--include-down` draws shutdown and down interfaces. `--vlan` keeps Layer 2 links that carry that VLAN.

`--group-by` is `vrf` for Layer 3, or `site`, `role`, or `platform` for Layer 2. Refresh does not take `--view`. The view and the options are already in the diagram. The same HTTP calls are in [One call builds the whole diagram](api.md#one-call-builds-the-whole-diagram). The format is described in [Layer 3 and Layer 2 from network data](generate-from-data.md#network-data-json).

The default URL is loopback. Point `NERDGRAM_URL` at another machine only when that machine's saved IP address or `HOST` is already open to you. The browser `/api` routes have no token. Anyone who can reach the port can use them. A token covers `/api/v1` only.

### Command to route map

Every `nerdgram` command is listed with the `/api/v1` route it calls. `none` means the route has no command. Offline `lint`, `render`, and `cluster` of a `.mmd` file on disk do not call the API. Offline `convert` does not call the API. `lint` of a workspace path uses the GET route. `render --server` uses the POST route. An `.html` render still asks the API for SVG when `--server` is set, then wraps that SVG on this computer.

<!-- cli-route-map -->
| Command | Route |
| --- | --- |
| none | `GET /api/v1/openapi.json` |
| none | `GET /api/v1/schema/network.json` |
| none | `GET /api/v1/schema/graph.json` |
| none | `GET /api/v1/whoami` |
| none | `GET /api/v1/folders` |
| `nerdgram tags <path>` | `GET /api/v1/diagrams/tags` |
| `nerdgram tags add`, `nerdgram tags remove` | `PATCH /api/v1/diagrams/tags` |
| `nerdgram tags inspect` | `GET /api/v1/diagrams/inspect` |
| `nerdgram tags link` | `POST /api/v1/diagrams/links` |
| `nerdgram tags unlink` | `DELETE /api/v1/diagrams/links` |
| `nerdgram list` | `GET /api/v1/diagrams` |
| `nerdgram search` | `GET /api/v1/search` |
| `nerdgram find` | `GET /api/v1/find` |
| `nerdgram get` | `GET /api/v1/diagrams/content` |
| none | `POST /api/v1/diagrams` |
| `nerdgram put` | `PUT /api/v1/diagrams` |
| `nerdgram rename` | `POST /api/v1/diagrams/rename` |
| `nerdgram move` | `POST /api/v1/diagrams/move` |
| `nerdgram duplicate` | `POST /api/v1/diagrams/duplicate` |
| `nerdgram delete` | `DELETE /api/v1/diagrams` |
| none | `POST /api/v1/folders` |
| `nerdgram export` | `GET /api/v1/export` |
| `nerdgram export <target>` | none |
| none | `GET /api/v1/exporters` |
| none | `POST /api/v1/export/{target}` |
| `nerdgram repair-links` | `GET /api/v1/link-repairs` |
| `nerdgram repair-links --apply` | `POST /api/v1/link-repairs` |
| `nerdgram lint` | `GET /api/v1/lint` |
| none | `POST /api/v1/lint` |
| none | `GET /api/v1/render` |
| `nerdgram render --server` | `POST /api/v1/render` |
| `nerdgram cluster` | none |
| none | `POST /api/v1/generate/preview` |
| `nerdgram generate` | `POST /api/v1/generate/upsert` |
| `nerdgram generate --create-only` | `POST /api/v1/generate` |
| `nerdgram refresh` | `POST /api/v1/generate/refresh` |
| `nerdgram convert` | none |
| none | `GET /api/v1/translators` |
| none | `POST /api/v1/convert/{source}` |
| none | `GET /api/v1/history` |
| `nerdgram diff` | `GET /api/v1/history/diff` |
| `nerdgram baseline` | `POST /api/v1/history/baseline` |
| none | `PATCH /api/v1/history/baseline` |
| none | `DELETE /api/v1/history/baseline` |
| `nerdgram replace` | `POST /api/v1/replace/preview` |
| `nerdgram replace --yes` | `POST /api/v1/replace/apply` |
| `nerdgram replace --undo` | `POST /api/v1/replace/undo` |
| none | `GET /api/v1/cablemaps` |
| none | `GET /api/v1/cablemaps/content` |
| none | `POST /api/v1/cablemaps` |
| none | `PUT /api/v1/cablemaps` |
| none | `DELETE /api/v1/cablemaps` |
| `nerdgram check` | `GET /api/v1/cablemaps/check` |
| none | `GET /api/v1/cablemaps/csv` |
| none | `POST /api/v1/cablemaps/import` |
| none | `GET /api/v1/cablemaps/templates` |
| `nerdgram trace` | `GET /api/v1/cablemaps/trace` |
| none | `GET /api/v1/cablemaps/usage` |
| none | `POST /api/v1/cablemaps/retag` |
| none | `GET /api/v1/circuits` |
| none | `GET /api/v1/circuits/content` |
| none | `POST /api/v1/circuits` |
| none | `PUT /api/v1/circuits` |
| none | `DELETE /api/v1/circuits` |
| `nerdgram check` | `GET /api/v1/circuits/check` |
| none | `GET /api/v1/circuits/csv` |
| none | `POST /api/v1/circuits/import` |
| none | `GET /api/v1/circuits/templates` |
| none | `GET /api/v1/circuits/usage` |
| none | `POST /api/v1/circuits/retag` |
| none | `GET /api/v1/runbooks` |
| none | `GET /api/v1/runbooks/content` |
| none | `POST /api/v1/runbooks` |
| none | `PUT /api/v1/runbooks` |
| none | `DELETE /api/v1/runbooks` |
| `nerdgram check` | `GET /api/v1/runbooks/check` |
| none | `GET /api/v1/runbooks/csv` |
| none | `POST /api/v1/runbooks/import` |
| none | `GET /api/v1/runbooks/templates` |
| none | `GET /api/v1/racks` |
| none | `GET /api/v1/racks/content` |
| none | `POST /api/v1/racks` |
| none | `PUT /api/v1/racks` |
| none | `DELETE /api/v1/racks` |
| `nerdgram check` | `GET /api/v1/racks/check` |
| none | `GET /api/v1/racks/csv` |
| none | `POST /api/v1/racks/import` |
| none | `GET /api/v1/racks/templates` |
| none | `GET /api/v1/racks/elevation` |
| none | `GET /api/v1/racks/ports` |
| `nerdgram free-ports` | `GET /api/v1/racks/free-ports` |
| `nerdgram rack-space` | `GET /api/v1/racks/space` |
| `nerdgram impact` | `GET /api/v1/impact` |
| `nerdgram impact --runbook` | `POST /api/v1/impact/runbook` |
| none | `GET /api/v1/racks/usage` |
| none | `POST /api/v1/racks/rename-devices` |
| none | `GET /api/v1/ipplans` |
| none | `GET /api/v1/ipplans/content` |
| none | `POST /api/v1/ipplans` |
| none | `PUT /api/v1/ipplans` |
| none | `DELETE /api/v1/ipplans` |
| `nerdgram check` | `GET /api/v1/ipplans/check` |
| none | `GET /api/v1/ipplans/csv` |
| none | `POST /api/v1/ipplans/import` |
| none | `GET /api/v1/ipplans/templates` |
| none | `GET /api/v1/ipplans/usage` |
| `nerdgram next-free` | `GET /api/v1/ipplans/next-free` |
| none | `GET /api/v1/ipplans/config` |
| `nerdgram check-config` | `POST /api/v1/ipplans/check-config` |
| `nerdgram check-neighbors` | `POST /api/v1/cablemaps/check-neighbors` |
| none | `POST /api/v1/ipplans/retag` |
| none | `GET /api/v1/sites` |
| none | `GET /api/v1/sites/content` |
| none | `POST /api/v1/sites` |
| none | `PUT /api/v1/sites` |
| none | `DELETE /api/v1/sites` |
| `nerdgram check` | `GET /api/v1/sites/check` |
| none | `GET /api/v1/sites/csv` |
| `nerdgram site show` | `GET /api/v1/sites/overview` |
| `nerdgram site link` | `POST /api/v1/sites/link` |
| `nerdgram site export` | `GET /api/v1/sites/export` |
| `nerdgram template` | local `<data>/.templates` |
| `nerdgram token` | loopback `GET` and `POST /api/tokens`, `DELETE /api/tokens/<id>` |
| `nerdgram backup` | `GET /api/backups` and `POST /api/backups/...`. Changing the folder is limited to loopback. |
| `nerdgram sync` | loopback sign-in. `GET /api/sync/status` is not limited to loopback. |
| `nerdgram trust` | loopback `POST /api/trusted-servers` and `DELETE /api/trusted-servers/<fingerprint>`. `GET /api/trusted-servers` is not limited to loopback. |
| `nerdgram https` | loopback `POST /api/https/generate`, `PUT /api/https/auto-renew`, and `DELETE /api/https`. `GET /api/https` is not limited to loopback. |
| `nerdgram mcp` | stdio proxy. Each tool calls `/api/v1`. See [MCP](mcp.md). |
| `nerdgram doctor` | none |
<!-- /cli-route-map -->

`nerdgram put` sends `force: true`, so it is the overwrite route, not `POST /api/v1/diagrams`. That POST creates a file and fails when the path exists. There is no `nerdgram` command for it, for folders, for linting unsaved source, for `GET /api/v1/render`, for generate preview, for listing history, or for renaming or deleting a baseline. Those are in the endpoint table in [Automation API](api.md). Cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages have no `nerdgram` command to create or edit them. Script them with the routes in [Tool documents](api.md#tool-documents), or use the MCP tools in [MCP server](mcp.md#tool-documents).

## MCP

`nerdgram mcp` speaks MCP on stdin and stdout. It is a proxy to `/api/v1` on a NerdGram that is already running. When `NERDGRAM_URL` is unset, the URL is `http://127.0.0.1` and the `PORT` environment variable. When `PORT` is unset, it is the port saved in Settings, or `8787`. `--url` overrides that. `NERDGRAM_TOKEN` is required. `--token` overrides it. Do not pass `--json`. stdout is the protocol, and log lines go to stderr. Same-machine HTTP, a LAN device, and Docker are [Use cases](mcp.md#use-cases).

```bash
export NERDGRAM_URL=http://127.0.0.1:8787
export NERDGRAM_TOKEN=ng_your_token
nerdgram mcp
```

```bash
docker exec -i -e NERDGRAM_TOKEN=ng_your_token nerdgram1337 nerdgram mcp
```

The tools, the `/mcp` HTTP transport, and NetClaw setup are in [MCP server](mcp.md).

## Continuous integration

A CI job can render every diagram in the repo without a token, because that path is offline. From a checkout the command is `node server/dist/cli.js`, after `npm run build`:

```yaml
name: diagrams
on: [push]
jobs:
  render:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci --prefix server
      - run: npm run build --prefix server
      - name: Render
        run: |
          mkdir -p out
          find diagrams -name '*.mmd' -print0 | while IFS= read -r -d '' file; do
            node server/dist/cli.js render "$file" -o "out/$(basename "$file" .mmd).svg"
          done
```

To render from a running server instead, create a read token, store it as a secret, and set `NERDGRAM_URL` and `NERDGRAM_TOKEN`.

## CLI, API, and MCP

The same job uses the same idea on each surface, with these names:

| Job | CLI | API | MCP |
| --- | --- | --- | --- |
| Delete | `delete` | `DELETE /api/v1/diagrams` | `nerdgram_trash` |
| Generate input | `--data <file>` | `text` | `data` |
| Sibling data | `--copy-data`, `--share-data`, `--with-data`, `--keep-data` | `copyData`, `deleteData` | the same JSON fields |
| Overwrite | `put` sends `force: true` | PUT is 409 unless `force` or `expectedHash` | `force: true` when `expectedHash` is omitted |
| Diff target | `--to` defaults to current | `to` defaults to current | `to` is still required by the tool schema |

`mkdir`, lint of unsaved source, generate preview, link repair, and replace undo are API routes. The CLI has `repair-links` and `replace --undo`. MCP does not add those tools in this release. Convert and design export stay local CLI commands. A read token can call `nerdgram_replace_preview`.

## See also

- [Automation API](api.md)
- [MCP server](mcp.md)
- [Generate from data](generate-from-data.md)
- [Install](install.md)
