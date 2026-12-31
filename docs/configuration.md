# Configuration

Set a variable in the same terminal before `npm run dev` or `npm start`, so the process inherits it.

[Back to the documentation index](README.md)

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags. `<data>` is the data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. `<repo>` is the project folder, the git clone or the extracted ZIP.

Set a variable in the same terminal before `npm run dev` or `npm start`, so the process inherits it. The Docker image already sets `HOST=0.0.0.0`, `PORT=8787`, `NERDGRAM_DATA_DIR=/data`, `NERDGRAM_INSTALL=docker`, and `NODE_ENV=production`.

| Shell | For the next command | For the rest of the session |
| --- | --- | --- |
| macOS or Linux | `NAME=value npm run dev` | `export NAME=value` |
| Command Prompt | `set NAME=value` then the command | same `set`, until the window closes |
| PowerShell | `$env:NAME = "value"` then the command | same assignment, until the window closes |

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | saved port, or `8787` | API port. It wins over the port saved in Settings. Inside Docker this must equal the published host port. |
| `HOST` | unset, which binds `127.0.0.1` and `::1` | One address replaces that pair. When set, it wins over the saved Host. See [Bind](#bind). |
| `NODE_ENV` | unset | `npm start` and `npm run dev` do not set this. NerdGram infers a mode from the entry file. See [Bind](#bind). |
| `NERDGRAM_DATA_DIR` | `<repo>/diagrams` | Absolute path of the workspace. The image uses `/data`. See [Diagram folder](#diagram-folder). |
| `NERDGRAM_BACKUP_DIR` | unset | Absolute path of the backup folder. When set, it wins over the folder saved in Settings. See [Scheduled backups](data-and-backups.md#scheduled-backups). |
| `NERDGRAM_ALLOWED_HOSTS` | empty | Comma-separated extra `Host` names. A star, `0.0.0.0`, and `::` are ignored. See [Bind](#bind). |
| `NERDGRAM_TLS_CERT`, `NERDGRAM_TLS_KEY`, `NERDGRAM_TLS_CA` | empty | Certificate, key, and CA files. With them, NerdGram uses HTTPS only. Settings can take a certificate instead. See [HTTPS](https.md) |
| `NERDGRAM_TLS_PFX`, `NERDGRAM_TLS_PASSPHRASE_FILE` | empty | A PFX file instead, and a file that holds its password |
| `NERDGRAM_HTTPS` | empty | `off` starts over plain HTTP whatever else is set |
| `NODE_EXTRA_CA_CERTS` | unset | A Node.js variable. A PEM file of extra certificates to trust when NerdGram connects out. Settings, **Servers NerdGram trusts** does the same without a restart. See [Trust another server](https.md#trust-another-server) |
| `NERDGRAM_CORS_ORIGINS` | empty | Comma-separated extra origins for mutations. Not a wildcard. See [CORS](#cors). |
| `NERDGRAM_INSTALL` | auto | `docker`, `git`, or `zip`. Any other explicit value is `unknown`. See [Docker publish](#docker-publish). |
| `NERDGRAM_INSTALL_HINT` | unset | `compose`, `run`, or `podman`. Opens that set of upgrade commands. See [Docker publish](#docker-publish). |
| `NERDGRAM_LOOPBACK_PUBLISH` | unset | `1` says the container's port is published on `127.0.0.1` only, so a browser on that computer can [sign in to Git sync](github-sync.md#sign-in-with-a-browser-in-docker) and change [HTTPS](https.md#docker) and the [trusted servers](https.md#trust-another-server). `compose.yaml` sets it. Remove it before you publish any other address. Ignored outside a container and when `NERDGRAM_ALLOWED_HOSTS` is set. |
| `NERDGRAM_IMAGE_TAG` | unset | `latest` or a stable `vX.Y.Z`. Any other value is ignored. See [Docker publish](#docker-publish). |
| `NERDGRAM_STRICT_INSTANCE` | unset | `1` refuses to start when another live instance holds the lock. See [Instance file](#instance-file). |
| `NERDGRAM_INSTANCE_FILE` | `~/.nerdgram/instance.json` | Instance id, name, saved data directory, saved Host, and the backup schedule. See [Instance file](#instance-file). |
| `NERDGRAM_COMMIT` | git `HEAD` on a git install, otherwise unset | Hex SHA of 7 to 40 characters baked into an image. Docker does not run git to find one. |
| `NERDGRAM_GITHUB_CLIENT_ID` | unset | OAuth client ID. Not a secret. |
| `NERDGRAM_GITHUB_TOKEN` | unset | Access token. When set, it is used instead of `.meta/github-token` and is not copied to disk. |
| `NERDGRAM_GIT_TOKEN` | unset | Access token for [another Git server](github-sync.md#another-git-server). When set, it is used instead of `.meta/git-token` and is not copied to disk. It is never sent to GitHub. |
| `NERDGRAM_GITHUB_CLIENT_SECRET` | unset | Revokes the grant on disconnect when set. Never stored. See [Token refresh and expiry](github-sync.md#token-refresh-and-expiry). |
| `NERDGRAM_GITHUB_WEB` | `https://github.com` | GitHub website. Leave unset for github.com. |
| `NERDGRAM_GITHUB_API` | `https://api.github.com` | GitHub API. Leave unset for github.com. |
| `NERDGRAM_GITHUB_TIMEOUT_MS` | `20000` | Timeout for a request to GitHub or another Git server, clamped from 100 to 120000. |
| `NERDGRAM_SYNC_IDLE_MS` | `20000` | Quiet time before an edit becomes a commit, clamped from 0 to 600000. |
| `NERDGRAM_SYNC_RECONCILE_MS` | `60000` | How often a change from another program is picked up, and how often [automatic pull](github-sync.md#automatic-pull) checks the server. `0` turns the timer off, so automatic pull runs only when an edit is sent, and [open file warnings](github-sync.md#open-file-warnings) stop. Clamped to 86400000. |
| `NERDGRAM_SYNC_RETRY_MS` | `30000` | Retry delay, clamped from 5000 to 600000. |
| `NERDGRAM_SYNC_WATCH` | on | `0` turns the file watcher off. |
| `NERDGRAM_SYNC_MIRROR` | `<data>/.nerdgram-git` | Absolute path of the git working copy. It cannot be the data directory itself. |
| `NERDGRAM_UPDATE_CHECK` | on | `false`, `0`, `off`, or `no` blocks automatic and manual checks, and **Update now**. |
| `NERDGRAM_UPDATE_INTERVAL_MS` | `43200000` | How long a saved update answer is kept before the server asks GitHub again. The server still looks about once an hour. Clamped from 1000 to 7 days. |
| `NERDGRAM_UPDATE_INCLUDE_PRERELEASE` | off | `true`, `1`, `yes`, or `on` includes prereleases even when the About checkbox is clear. |
| `NERDGRAM_BASELINE_CAP` | `100` | How many named baselines each diagram or cable map keeps. They are not dropped by the 100-revision limit. A whole number from 1 to 1000. Anything else uses 100. |
| `PUPPETEER_EXECUTABLE_PATH` | unset | Browser Puppeteer launches for PNG and for lens renders. Plain SVG renders need no browser. Unset uses the downloaded chrome-headless-shell. The linux/arm64 image sets this to `/usr/lib/chromium/chromium`, the Debian chromium binary. |
| `NERDGRAM_CHROME_ARGS` | unset | Extra browser flags, separated by spaces. The arm64 CI smoke sets `--no-zygote --single-process` because QEMU cannot fork Chromium's zygote. Leave this unset on real hardware. |
| `NERDGRAM_CHROME_DUMPIO` | unset | `1` copies the browser's own log to the server log. |
| `NERDGRAM_RENDER_LAUNCH_TIMEOUT_MS` | `30000` | How long Puppeteer waits for the browser to start. A whole number from 1000 to 600000. Anything else uses 30000. |
| `NERDGRAM_RENDER_TIMEOUT_MS` | `20000` | Page timeout for one SVG or PNG. A whole number from 1000 to 600000. Anything else uses 20000. |

### List pages and history limits

`nerdgram list`, `nerdgram search`, and the matching `/api/v1` list routes take an optional `limit` and `cursor` on that one request. They are not environment variables. Omit both and list still returns the full folder. Omit both and search still returns the capped list of at most 40 hits. `nerdgram search --all` follows `nextCursor` until every match is printed. `limit` is a whole number from 1 to 500. `cursor` is the previous `nextCursor` and requires `limit`. `NERDGRAM_URL` and `--url` choose the server.

Each diagram and cable map keeps the last 100 unnamed revisions. That number is not a setting. Named baselines are extra, up to `NERDGRAM_BASELINE_CAP` (default 100, a whole number from 1 to 1000; anything else stays at 100). Removing a name puts that revision back under the 100-revision limit.

### Bind

`HOST=127.0.0.1` is IPv4 loopback only. `HOST=::1` is IPv6 loopback only. `HOST=0.0.0.0` listens on every IPv4 interface. `HOST=::` listens on every IPv6 interface. The Docker image sets `HOST=0.0.0.0` so a published port can reach the process. When `HOST` is set, it wins over the IP address saved in the UI, and the settings page says so.

`npm start` and `npm run dev` do not set `NODE_ENV`. NerdGram still infers a mode from the entry file: a `tsx` process is development and `node dist/index.js` is production. That mode decides whether the Vite origins on port 5173 are allowed. It does not set `NODE_ENV`, so Express is not in production mode unless you set the variable. Set `NODE_ENV=production` or `NODE_ENV=development` to override the inferred mode. Docker sets `NODE_ENV=production`.

`NERDGRAM_ALLOWED_HOSTS` is merged with the names the bind already allows. Use it for a DNS name, or for a Docker host address the container cannot discover. A star, `0.0.0.0`, and `::` are ignored. The steps for a published port are [Publish on a LAN](install.md#publish-on-a-lan).

### CORS

`NERDGRAM_CORS_ORIGINS` adds origins for mutations, such as `http://localhost:5174`. It is not a wildcard. A name added only in `NERDGRAM_ALLOWED_HOSTS` does not become an origin. In Docker, browser saves from a published address need `NERDGRAM_CORS_ORIGINS` set to `http://<lan-ip>:8787`. The steps are [Publish on a LAN](install.md#publish-on-a-lan).

### Docker publish

The Docker image sets `HOST=0.0.0.0`, so Settings shows the address and port and cannot change them. Change the published port instead. `127.0.0.1:8787:8787` keeps the tool port on the host loopback. `<lan-ip>:8787:8787` publishes that address. Publishing `8787:8787` opens every host interface.

`NERDGRAM_INSTALL_HINT` is `compose`, `run`, or `podman`. **Show upgrade steps** opens that set of commands. Compose labels are not visible inside the container, and Compose and `docker run` both use the container id as the hostname unless `hostname:` is set, so the hostname is not used to guess. `compose.yaml` sets `compose`. A `docker run` install sets `run`. Unset, both sets of commands are shown.

`NERDGRAM_IMAGE_TAG` is `latest` or a stable `vX.Y.Z`. The image tag is not visible inside the container, and the image does not set this. Set it to the tag you started, so a pinned tag can be called out in the upgrade steps. Any other value is ignored.

`NERDGRAM_INSTALL` is `docker`, `git`, or `zip`. Any other explicit value is `unknown`. Unset, a `/.dockerenv` or `/run/.containerenv` file means docker, a `.git` at the app root means git, and a `package.json` means zip.

### Instance file

A certificate added in Settings, and a signing request that waits for its certificate, are kept in an `https` folder beside this file, readable only by the account that runs NerdGram. In Docker they are in `/data/.meta/https`. See [HTTPS](https.md). The certificates of [other servers it trusts](https.md#where-the-list-is-kept) are in `trusted-servers.json` beside it, or in the data folder in Docker.

`NERDGRAM_INSTANCE_FILE` defaults to `~/.nerdgram/instance.json`. It holds this install's instance id, instance name, saved `NERDGRAM_DATA_DIR`, saved IP address and port, and the backup folder and schedule. It is not in the diagram folder. Set this variable only to put that file somewhere else.

Docker, and a home directory on `/tmp`, use `/tmp/.nerdgram/instance.json` instead. Docker also keeps a copy at `<data>/.meta/instance.json` when this install saves its name or Host, so recreating the only container keeps them. A second live install does not rewrite that copy. It does not choose which folder the diagrams are in, and it does not choose the bind address by itself.

`NERDGRAM_STRICT_INSTANCE=1` refuses to start when another live instance holds `<data>/.meta/instance-lock.json`. Unset, NerdGram starts. A second install on a shared folder is noted, and background sync, the update checker, and diagram sightings pause. Two processes with the same instance id are a warning.

`NERDGRAM_VERSION` is a Docker build argument, not a runtime variable. It has to match the root `package.json`, and the image label `org.opencontainers.image.version` records it. `NERDGRAM_CODENAME` is the code name for that version's milestone. The image sets it in the environment and as `org.opencontainers.image.codename`. The running app still reads the code name from the `codenames` map in `package.json`.

The update tests also read `NERDGRAM_UPDATE_SIMULATE`, `NERDGRAM_UPDATE_ALLOW_EXEC`, and `NERDGRAM_UPDATE_CHECK_IN_TEST`. Leave those unset. `NERDGRAM_UPDATE_FIXTURE` is an absolute path to a JSON file shaped like a GitHub release (`tag_name`, and optional `name`, `body`, `html_url`, `published_at`). When it is set, the update check reads that file instead of GitHub. Delete `<data>/.meta/updates.json` after you change the file, or the cached answer is what the side pane still shows. Leave the variable unset for a normal check.

A custom data directory on macOS or Linux:

```bash
export NERDGRAM_DATA_DIR="$HOME/Documents/nerdgram-diagrams"
npm run dev
```

One command, without exporting, is `NERDGRAM_DATA_DIR="$HOME/Documents/nerdgram-diagrams" npm run dev`. That folder is `/Users/you/Documents/nerdgram-diagrams` on macOS and `/home/you/Documents/nerdgram-diagrams` on Linux. Command Prompt: `set NERDGRAM_DATA_DIR=C:\Users\you\Documents\nerdgram-diagrams`. PowerShell: `$env:NERDGRAM_DATA_DIR = "C:\Users\you\Documents\nerdgram-diagrams"`. A concrete default folder is `/Users/you/Projects/NerdGram1337/diagrams` on macOS, `/home/you/Projects/NerdGram1337/diagrams` on Linux, and `C:\Users\you\Projects\NerdGram1337\diagrams` on Windows. Use `NerdGram1337-main` if you installed from the ZIP.

The log line `Data directory:` is the path the server resolved. Bookmarks are `diagrams/.meta/favorites.json` (or `<data>/.meta/favorites.json`). Style presets are `<data>/.meta/style-presets.json`. User templates are `<data>/.templates/`. Syntax-reference notes are `diagrams/.meta/syntax-overrides.json`.

An empty custom directory is seeded once with the sample diagrams, including the linked WAN and Atlanta pair. Any existing entry, including a hidden one, means the directory is left alone. The same path as the repo `diagrams/` folder is not copied onto itself.

`HOST=127.0.0.1 npm start` listens on IPv4 loopback only (Command Prompt: `set HOST=127.0.0.1` then `npm start`; PowerShell: `$env:HOST = "127.0.0.1"`). `HOST=::1` listens on IPv6 loopback only. If `http://localhost:8787` does not open, use `http://127.0.0.1:8787`. The same variable applies to `npm run dev`. `npm start` does not set `NODE_ENV`. Set `NODE_ENV=development` or `NODE_ENV=production` only when you need to override the mode NerdGram infers from the entry file.

### Address and port

On Node.js, **Settings**, **Address and port** saves the IP address and the port NerdGram uses at the next start. After you save, the card shows the command that restarts NerdGram and a link to the new address. NerdGram does not restart itself.

- **Port.** A number from 1024 to 65535. The default is 8787. If another program uses the port, NerdGram asks before it saves.
- **`HOST` and `PORT` win** when they are set, and the card says so.
- **What follows the saved port.** `nerdgram`, `nerdgram mcp`, and `npm stop` use it when `NERDGRAM_URL` and `PORT` are unset. Between saving and restarting, `nerdgram` already uses the new port, so pass `--url` if you need it then.
- **What you change yourself.** Bookmarks, shortcuts, MCP clients, and `NERDGRAM_CORS_ORIGINS` name the old port. The browser treats the new address as a new site, so Appearance and other choices it remembers start fresh.
- **`npm run dev`** does not use the saved port, because the dev page sends its requests to 8787.
- **If NerdGram cannot start** on the saved address or port, the terminal says how to start once on another one. See [Port already in use](troubleshooting.md#port-already-in-use).

In Docker, the card is information only. It shows the address you opened, the port inside the container, and the names in `NERDGRAM_ALLOWED_HOSTS`. **Change the port** and **Open it to your network** have the lines to change. A container cannot see how its port is published, so the card cannot list every address that works.

**IP address.** It is stored in the instance startup config (`~/.nerdgram/instance.json`, or `NERDGRAM_INSTANCE_FILE`), the same file as the instance id and the Diagram folder, and it is read on the next start. It is not stored in the diagram folder. Two installs that share a folder keep their own address and port. A valid `<data>/.meta/listen-host.json` from an older version is copied into that config once, when the config has no Host yet. The old file is left in place and then ignored, so removing it is not required and would matter only for an install that has not started since the copy.

The IP address defaults to `127.0.0.1`. That saved value, and a missing Host, keep the default pair `127.0.0.1` and `::1`. It is not the same as `HOST=127.0.0.1`, which is IPv4 only. A machine IP listens on that interface only and is accepted in the `Host` header, including `IP:port` on the API port. `0.0.0.0` or `::` listens on every interface of that family. Those two values are not `Host` names. At startup NerdGram allows the machine's non-loopback interface addresses instead, so a caller can use any of those IPs. Loopback names (`localhost`, `127.0.0.1`, `::1`) always stay allowed.

A saved or effective Host that is another loopback address, such as `127.0.0.2`, is an allowed origin for browser edits on the API port. A different loopback address is not. `NERDGRAM_ALLOWED_HOSTS` is merged in, not replaced. The UI accepts an IPv4 or IPv6 address only. A DNS name belongs in `NERDGRAM_ALLOWED_HOSTS`. Saving Host and Diagram folder, then restarting once, applies both. The Host value does not stay behind in the previous diagram folder.

`HOST` wins when it is set. The settings page shows the override and does not pretend the saved value is the bind. NerdGram never restarts itself. The restart note appears only while the saved host differs from the address this process started with. After a restart that is already listening on the saved address, the note is gone, including when that address is not `127.0.0.1`. Saving `127.0.0.1` again, while the process is already on the default loopback pair, leaves the note hidden.

### Diagram folder

Settings has a Diagram folder box near Address and port. It sets `NERDGRAM_DATA_DIR`. The value is stored in the instance startup config (`~/.nerdgram/instance.json`, or `NERDGRAM_INSTANCE_FILE`) and `getDataRoot()` reads it at the next start through `NERDGRAM_DATA_DIR`. A process cannot change its own shell environment for later runs, so the file is what startup reads. When `NERDGRAM_DATA_DIR` is already set in the shell, a service file, or Docker, the box shows that value read-only and says where it came from. There is one source of truth. In Docker the box is read-only: change the volume mount.

The field is disabled while Git sync is on. The path has to be a writable folder, or a path whose parent exists so the folder can be created. The restart note uses the same rule as Host: it shows only while the saved folder differs from the folder this process started with.

**Date and time format.** Settings has a Date and time format choice: Browser default, 24-hour, 12-hour, or ISO. Browser default is the default. It is saved in this browser only. It is not an environment variable, and it is not written to the diagram folder or the instance config. Every choice uses this browser's time zone. The places that show a time, and the ISO lock timestamp the server sends, are in [Date and time format](features.md#date-and-time-format).

In Docker the image sets `HOST=0.0.0.0`, so the address and port are changed in Docker, not in Settings. `127.0.0.1:8787:8787` keeps the tool port on the host loopback. `<lan-ip>:8787:8787` publishes that address. Add the host address to `NERDGRAM_ALLOWED_HOSTS`, because the process discovers the container's interfaces, not the host's. Browser saves from that published address need `NERDGRAM_CORS_ORIGINS` set to `http://<lan-ip>:8787`. That CORS line is for Docker. On Node.js, `HOST=0.0.0.0` already allows the machine's detected addresses as Host and as Origin.

`NERDGRAM_CORS_ORIGINS` is only for a name, or an address, that was not discovered. The Host list does not add an origin. The steps are [Publish on a LAN](install.md#publish-on-a-lan). A token call from `curl` does not send `Origin`, so the Host allow-list is the check that matters for it. `/mcp` uses those same Host and Origin checks, including GET. With no allowed hosts and a loopback bind, it stays on loopback. Creating a token still has to be done on the machine that runs NerdGram. In Docker that is `docker exec nerdgram1337 nerdgram token create`. GitHub sign-in in Docker is `docker exec nerdgram1337 nerdgram sync login`.

When `NERDGRAM_URL` is unset, `nerdgram` uses `http://127.0.0.1` and `PORT`, or the port saved in Settings, or `8787`. `--url` overrides that. Each MCP setup is in [Use cases](mcp.md#use-cases).

## Settings

The Settings page is `/settings`. It has four groups: **Look and feel**, **Files and sync**, **Network and security**, and **This app**. The cards in each are listed under [Settings page](features.md#settings-page). How each of those works is in [Features](features.md). The variables in the table above are for the process, not that page.

## See also

- [Install](install.md)
- [Security model](security.md)
- [Team use](team-use.md)
- [Git sync](github-sync.md)
