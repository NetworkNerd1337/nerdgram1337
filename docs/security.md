# Security model

NerdGram1337 is a local, single-user personal tool.

[Back to the documentation index](README.md)

## Contents

- [Principles](#principles)
- [What the process binds to](#what-the-process-binds-to)
- [Checks on every request](#checks-on-every-request)
- [Checks on changes](#checks-on-changes)
- [MCP](#mcp)
- [Files](#files)
- [GitHub and updates](#github-and-updates)
- [Repository supply chain](#repository-supply-chain)

## Principles

- NerdGram is a local, single-user tool, and having no login is a deliberate choice.
- Diagram, import, and template files and request parameters are treated as untrusted input. A crafted file must never escape the data folder, run a script in a rendered SVG, or hang the server. The server refuses a thumbnail SVG larger than 8 million characters, or one that nests more than 1,000 levels. A syntax reference sync reads the pages from mermaid.js.org in a separate thread with time and memory limits.
- Your data stays in the data folder, and OS permissions are the access control.
- A configuration pasted into Config explorer stays in that browser. It is not saved, uploaded, or added to a diagram. The map, a copy, and the SVG and HTML exports show the masked text. Masking is best-effort.
- `nerdgram check-config`, `POST /api/v1/ipplans/check-config`, and the MCP tool `nerdgram_ipplan_check_config` send a configuration to your NerdGram server. The server compares it in memory and does not save or log it. A finding names interfaces, addresses, VLANs, and VRFs only.
- **Check neighbors** in a cable map, `nerdgram check-neighbors`, `POST /api/v1/cablemaps/check-neighbors`, and the MCP tool `nerdgram_cablemap_check_neighbors` send pasted CDP or LLDP output to your NerdGram server. The server compares it in memory and does not save or log it. Nothing connects to a device.
- Opening the port beyond loopback is your choice, and NerdGram warns when it is open.
- Supply chain: Actions are pinned to SHAs, npm publishes through trusted publishing, and code owners review `.github/` and `package.json` changes.
- Dependabot and CodeQL run passively and only send alerts. Nothing changes the code automatically, and each finding is triaged: fixed in a release, or dismissed with a written reason.

NerdGram1337 is a local, single-user personal tool. It has no accounts and no login, by design. Diagrams are plain `.mmd` files. An in-app login would not protect anything the operating system does not already protect. Your OS account and the permissions on the data directory are the access control. Automation tokens, described in [Automation API](api.md#automation-api), apply only to `/api/v1`. They do not cover the browser routes.

The browser routes under `/api` have no token. That is on purpose: the page on this computer uses them. These accept only a request from the machine that runs NerdGram:

- creating, listing, and revoking an automation token
- the Git sync sign-in steps, which save a client ID, start the device flow, sign in to another Git server, set the commit name, or disconnect

Disconnect stays on that list because it reads the stored token, revokes a GitHub grant, and deletes the token.

Creating the repository does not take or return a credential. A browser that is not on this machine can create or choose the first private repository, or reconnect the repository already configured, without changing its visibility. A different owner or name, or `private: false`, is **403** with code `local_only`. `nerdgram sync connect --public` is how a public repository is chosen, from the NerdGram machine.

That check starts with the socket address, so a different case or a trailing slash does not skip it, and a `Host: 127.0.0.1` header from another machine does not pass.

A reverse proxy on this machine connects from loopback for everyone it serves, so a request with forwarding headers, or with a `Host` or `Origin` that names another address, is not local either. What a proxy has to send is in [Reverse proxies](https.md#reverse-proxies).

`GET /api/version` includes `isLocalPeer` for that same check. It is a boolean and it carries no secret. Settings hides the sign-in, disconnect, and token buttons when it is false.

`GET /api/sync/status` and the shorter `GET /api/sync/summary` stay readable. Neither one includes the access token. A browser on another machine can pull and turn automatic pull and open file warnings on or off, as it can save a diagram. `GET /api/sync/status` does not include the access token. A remote caller does not receive the device user code. A program on this machine that connects to `127.0.0.1` can still create a token.

**Node.js on a network address.** HTTPS and trusted servers can also be changed from this computer when it opens NerdGram by its own network address. The request counts only when all of these are true:

- the socket's two ends are the same address
- the `Host` and `Origin` are that address and port
- no forwarding header is there
- `NERDGRAM_CORS_ORIGINS` names no address on another port

Another computer cannot connect from this computer's address and get an answer. A program on this computer can, as it can on `127.0.0.1`, so a proxy or tunnel here that hides itself, and rewrites `Host`, still looks local. See [Reverse proxies](https.md#reverse-proxies). Tokens, the Git sync steps, and backup folders do not use this rule, and neither does a container.

**Docker published on `127.0.0.1`.** Docker passes each request on from its own address, so the socket address cannot show that the browser is on this computer. `NERDGRAM_LOOPBACK_PUBLISH=1` says that the port is published on the host's loopback only, and `compose.yaml` sets it. It is ignored outside a container and when `NERDGRAM_ALLOWED_HOSTS` is set.

The Git sync steps, [HTTPS](https.md#docker), and [trusted servers](https.md#trust-another-server) then also accept a request whose `Host` and `Origin` are loopback names and that has no forwarding header. `isSyncLocal` in `GET /api/version` is the answer for the Git sync steps, and `local` in `GET /api/https` and `GET /api/trusted-servers` is the answer for those. Tokens and backup folders do not use it, and stay closed to a browser in Docker.

The container cannot check how its port is published, so remove the setting before you publish any other address. If it stays on while the port is open to a network, another computer can send a false `Host: 127.0.0.1` header and then:

- sign the library in to its own Git server, or disconnect yours
- replace or turn off HTTPS
- add a CA to the trusted servers, which lets its owner pose as your Git server and read the token NerdGram sends

Another container that can reach this one on a Docker network is in the same position.

While Git sync is connected and other computers can open NerdGram, the sidebar and **Settings** say so. Git sync keeps running. What counts as open, and what a container cannot detect, is in [When NerdGram is open to a network](github-sync.md#when-nerdgram-is-open-to-a-network).

In Docker, that program is `docker exec nerdgram1337 nerdgram token` or `nerdgram sync login`. A token on `/api/v1` and `/mcp` does not stop someone who can reach the browser routes, and it does not stop software that is already running as you on this computer.

The ways to share the library, with Git sync first, are in [Team use](team-use.md).

NerdGram was built for one person on one machine. It was not designed as a client/server application, and it does not grow an account system when the port is reachable. The API is a tool port: other programs on a network you trust can ask for a diagram on demand. It is not an always-on service for many users. *DO NOT* forward port 8787 or 5173 from an ISP router. Know what a published port opens before you publish it.

### What the process binds to

With `HOST` unset and no non-default Host setting saved, the API listens on `127.0.0.1` and then `::1` on the same port. If `::1` is unavailable, IPv4 loopback still serves, and the log says to use `http://127.0.0.1:<port>` when `localhost` does not open. Vite's dev server listens on `localhost` only.

`HOST`, when set, wins over the Host saved in the instance config, and the settings page shows that override. A saved `127.0.0.1` is the default pair, not IPv4-only. A saved machine IP listens on that address only. `0.0.0.0` and `::` listen on every interface of that family.

The log then notes that the bind is not loopback, that `/api` has no authentication, and that anyone who can reach the port can change your diagrams. That note is expected. It is there so you know what you opened.

The image sets `HOST=0.0.0.0` so Docker can publish the port. Publish `127.0.0.1:8787:8787` to keep the tool port on the host loopback. Publish `<lan-ip>:8787:8787` when another machine should call it. Publishing `8787:8787` opens every host interface. A bearer token on `/api/v1` does not protect `/api`. In Docker, **Settings** shows the address and port and cannot change them, because the container's environment already chose them.

### HTTPS

Traffic is plain HTTP by default, which stays on this computer with the loopback bind. On a network, add a certificate and NerdGram uses HTTPS only, on the same port. A certificate that cannot be used stops startup instead of falling back to clear text. The private key is never logged or returned. In Docker a certificate from Settings, with its key, is on the data volume under `.meta/https`, readable only by the container's user. See [HTTPS](https.md).

NerdGram checks the certificate of every server it connects to, and has no setting that turns that off. [Trusted servers](https.md#trust-another-server) adds to the public authorities. A CA in it can vouch for any server, so NerdGram shows the fingerprint and says so before it is added.

Only the NerdGram machine can change the list, which includes a browser at a container published on `127.0.0.1` with `NERDGRAM_LOOPBACK_PUBLISH`. In Docker the list is in the data folder, so anyone who can write to that folder can change it.

### Checks on every request

The `Host` header has to be a name the server allows, including the API port (`192.168.1.10:8787` and `192.168.1.10` are the same name plus the port check). Loopback names are always allowed: `localhost`, `127.0.0.1`, and `::1`. A specific saved IP or `HOST` value is allowed as well.

For `0.0.0.0` and `::`, the wildcard itself is not a Host name. NerdGram allows the machine's non-loopback interface addresses discovered at startup, so a caller can use those IPs without `NERDGRAM_ALLOWED_HOSTS`. Values in `NERDGRAM_ALLOWED_HOSTS` are merged in. A star, `0.0.0.0`, and `::` in that list are ignored.

Any other `Host` is **403** (`Forbidden host`). That still blocks a public DNS name that points at your machine unless you add the name yourself. Inside Docker, discovery sees the container's interfaces. Add the host address callers use to `NERDGRAM_ALLOWED_HOSTS`.

Opening the UI on an address this process discovered, or on a saved Host, also allows that origin (`http://<address>:<port>`) for browser edits. A name added only in `NERDGRAM_ALLOWED_HOSTS` does not.

In Docker that is the usual LAN case: the container cannot see the host's addresses, so `http://<lan-ip>:<port>` needs `NERDGRAM_CORS_ORIGINS` even though the origin host equals the published host. A different origin, including a DNS name, needs it on a Node install too. The steps are [Publish on a LAN](install.md#publish-on-a-lan).

A browser page that fails the Host check gets an HTML 403. `/api` and MCP stay JSON. `curl` does not send `Origin`, so a token call only has to pass the Host check.

### Checks on changes

`POST`, `PUT`, `PATCH`, and `DELETE` on `/api` and `/api/v1` require `Content-Type: application/json`. That includes `DELETE` and the POST routes that take no fields:

- `/api/trash/empty`
- `/api/storage/previews/clear`
- `/api/reference/sync`
- `/api/sync/now`
- `/api/sync/pull`
- `/api/sync/device/start`
- `/api/updates/check`
- `/api/updates/skip`
- `/api/updates/later`
- `/api/updates/apply`

Anything else, including a missing header or a browser form, is **415** with `{"error":"Content-Type must be application/json"}`. The curl examples include a JSON body. `{}` is enough when the path or id is already in the URL or the query string.

| Route | Result |
| --- | --- |
| `DELETE /api/item` and `DELETE /api/trash/item` | **204** |
| `DELETE /api/tokens/:id` | **200**, and the token is revoked. The body does not include the token. |
| `POST /api/tokens/:id/delete` | **200** when that token is already revoked, and **409** when it is still active. The body does not include the token. |
| `POST /api/tokens/clear-revoked` | **200** with the number removed |
| `DELETE /api/v1/diagrams` | JSON body `{}` is enough |

Browsers also send `Origin` and `Sec-Fetch-Site`. The origin has to be the API itself (`http://127.0.0.1:8787`, `http://localhost:8787`, or `http://[::1]:8787`, on whatever `PORT` is). A saved Host, or the address this process is bound to, is also allowed when that address is another loopback address such as `127.0.0.2`. `http://127.0.0.3:8787` is not, unless that address is the saved or effective Host. In development, `http://localhost:5173`, `http://127.0.0.1:5173`, and `http://[::1]:5173` are allowed too.

`NERDGRAM_CORS_ORIGINS` adds explicit origins. It is not a wildcard. A foreign origin is **403**. `Sec-Fetch-Site` of `cross-site` is rejected unless that `Origin` is on the list. `same-origin`, `same-site`, and `none` are accepted. A local `curl` that sends neither `Origin` nor `Sec-Fetch-Site` is accepted. It still has to send `Content-Type: application/json`.


```bash
curl -fsS -X PUT "http://127.0.0.1:8787/api/file" \
  -H "Host: 127.0.0.1:8787" \
  -H "Origin: http://127.0.0.1:8787" \
  -H "Content-Type: application/json" \
  -d '{"path":"Notes.mmd","content":"flowchart LR\n  A --> B\n"}'

curl -fsS -X DELETE "http://127.0.0.1:8787/api/item?path=Notes.mmd" \
  -H "Host: 127.0.0.1:8787" \
  -H "Content-Type: application/json" \
  -d '{}'

curl -fsS -X DELETE "http://127.0.0.1:8787/api/tokens/TOKEN_ID" \
  -H "Host: 127.0.0.1:8787" \
  -H "Content-Type: application/json" \
  -d '{}'
```

The diagram curls above run against the browser routes. The token `DELETE` applies on Node, on this machine. That route refuses a connection from another machine, including a browser published by Docker. Revoke that token with `docker exec nerdgram1337 nerdgram token revoke <id>`.

Production does not enable cross-origin browser access, because the UI and the API are the same port. Development CORS allows only the origins listed above.

### MCP

`/mcp` is streamable HTTP for an MCP client. It requires `Authorization: Bearer` and the automation token from Settings or from `nerdgram token create`. A missing, unknown, or revoked token is **401**. The call does not fall back to `/api`.

The token does not stop someone who can reach the browser routes, and it does not let another machine create a token. Token routes, Git sync sign-in, and disconnect accept only a TCP connection from the machine that runs NerdGram. Creating the repository does not, because that call does not take or return a token. The check uses the socket address, not the Host header and not `X-Forwarded-For`.

Host and Origin for `/mcp` use the same checks as `/api/v1`, on every method, including GET. With a loopback bind and no `NERDGRAM_ALLOWED_HOSTS`, the Host has to be loopback (`localhost`, `127.0.0.1`, or `::1`). A missing Origin is allowed. An Origin that is present has to be one `/api/v1` allows. A Host or Origin the API rejects is **403**. When `NERDGRAM_ALLOWED_HOSTS` and the bind let `/api/v1` accept a Host, `/mcp` accepts that Host too.

`nerdgram mcp` is a stdio proxy to `/api/v1` and uses the same token. Point `NERDGRAM_URL` at another machine only when that machine already accepts your Host. MCP stores no new credential. The listen address and the Docker publish `127.0.0.1:8787:8787` are unchanged. How to create the token and connect a client, including Docker and a LAN device, is in [Use cases](mcp.md#use-cases).

### Files

Paths stay inside the data directory. The server rejects null bytes, hidden paths such as `.meta`, and any path that escapes that directory. Diagram writes must be `.mmd` files. A `click` link is checked with that same rule: `nerdgram:` and relative `.mmd` paths cannot leave the data directory, and `javascript:` is not opened.

A certificate added in Settings is kept outside the data directory, readable only by the account that runs NerdGram, and can only be added, replaced, or removed on the NerdGram machine. Editor locks only keep two windows from writing the same diagram.

### GitHub and updates

**Another Git server.** [Git sync](github-sync.md#another-git-server) can use a server other than GitHub. Each kind of server has its own token file and variable, so a token is never sent to the wrong one. A redirect to another server is refused while signing in. An `http://` address is refused unless you accept it. Certificates are always checked.

**Open file warnings.** This Git sync option is off by default. While it is on, anyone who can read the repository can see your commit name and which synced files you have open. See [Where the open file list is kept](github-sync.md#where-the-open-file-list-is-kept).

The sync token is stored as described in [Token storage](github-sync.md#token-storage). Sync and **Update now** use the same Host, Origin, and JSON checks as other changes. Update checks call the public Releases API with no token. Treat the data directory, `.meta`, and `.nerdgram-git` as personal documents: use your OS permissions, and do not share that folder casually.

## Repository supply chain

Actions in `.github/workflows` are pinned to a full commit SHA, with the version in a comment on the same line. `node scripts/check-supply-chain.mjs` fails CI when a `uses:` line is not a 40-character SHA, when any `package.json` adds a `preinstall`, `install`, or `postinstall` script, and when a direct dependency is not on `scripts/allowed-dependencies.json` or its license is not permissive. The allowed stack is [Technology stack](developing.md#technology-stack). Checkout steps set `persist-credentials: false` because no job pushes with the checkout token. Each workflow starts at `contents: read`.

Each publishing job raises only the permission it needs:

- The release job raises `contents: write` to publish the GitHub Release.
- The npm job raises `id-token: write` for provenance.
- The Docker publish job raises `packages: write` to push the image.

Dependabot opens a weekly pull request for Actions and one grouped pull request per npm directory (root, client, server). In the client and server it skips major updates of `@types/node`, which stays on the minimum supported Node. `mermaid` and its `@mermaid-js` plugins open their own grouped pull request, because an update can change the drawn diagrams. `.github/CODEOWNERS` names `@NetworkNerd1337` for `.github/` and the four `package.json` files.

The npm publish tries [trusted publishing](https://docs.npmjs.com/trusted-publishers) first. The job's `id-token: write` permission lets npm mint the OIDC token. `NODE_AUTH_TOKEN` is unset for that attempt, and any project `.npmrc` from setup-node is removed so a stored token cannot hide the OIDC path. The job logs `Published nerdgram1337 with npm trusted publishing (OIDC).`

If that publish fails and `NPM_TOKEN` is set, the job logs the fallback and publishes with the token. If both fail, the npm job fails. The GitHub Release job is separate. After a trusted publish succeeds, delete the `NPM_TOKEN` repository secret.

That npm job runs only when the repository variable `NPM_PUBLISH_ENABLED` is the string `true`. It is set to `true`. Unset it to skip the npm job. The GitHub Release job does not need it, and the Docker workflow does not need it. `NPM_TOKEN` stays in the repository secrets.

These are the owner settings. The files in the repo do not turn them on.

- **Ruleset on `main`.** Require a pull request before merging. Require the **verify** and **docker** checks. Block force pushes. Require a review from code owners so a change under `.github/` or to a `package.json` needs the maintainer.
- **Actions.** Require approval before a workflow runs from an outside collaborator. That setting is under Settings, Actions, General.
- **Secret scanning and push protection.** Turn both on under Settings, Code security. Push protection stops a commit that contains a token.
- **CodeQL.** Default setup is on under Settings, Code security. Copilot Autofix is off. CodeQL sends alerts and does not change the code. Each finding is fixed in a release or dismissed with a written reason.
- **npm trusted publisher.** This is already set on npmjs.com for `nerdgram1337`: GitHub Actions, owner `NetworkNerd1337`, repository `nerdgram1337`, workflow `release.yml`, environment empty. The publish job runs only when `NPM_PUBLISH_ENABLED` is `true`, and then it tries that OIDC path first. `NPM_TOKEN` is only the fallback when that publish fails. After a trusted publish succeeds, delete the `NPM_TOKEN` repository secret.

## See also

- [HTTPS](https.md)
- [Security policy](../SECURITY.md)
- [Configuration](configuration.md)
- [Automation API](api.md)
- [MCP server](mcp.md)
- [Git sync](github-sync.md)
- [Team use](team-use.md)
