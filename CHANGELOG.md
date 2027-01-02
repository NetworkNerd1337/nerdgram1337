# Changelog

Release notes for GitHub Releases. The heading for a release is `## X.Y.Z "Code name" - YYYY-MM-DD`. It has to match the root `package.json` version. `npm run version:check` requires the quoted code name to match the `codenames` map. The notes script also accepts `## X.Y.Z` and `## [X.Y.Z]`, with an optional code name and date. The `vX.Y.Z` tag is the version the update check reads. The GitHub Release title is `vX.Y.Z Code name`, from that tag and the map.

`## Unreleased` is everything that is not in a numbered release yet. Those items are on `main` and are available from a cloned repository. They ship to npm and Docker at the next milestone release. When that list is empty, the section is `_No unreleased items._`, so the heading does not look like it belongs to the release below. That line is not a release note. `npm run version:sync` moves real Unreleased notes under the new version heading when that heading is not there yet, then puts `_No unreleased items._` back.

## Unreleased

- **Changed:** NerdGram1337 is licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`), an open source license. It replaces the MIT + No Capture License in the README, **About NerdGram1337**, the npm package, and the Docker image labels. **About** also says that you can share and change NerdGram, that it comes with no warranty, and where the source code is. Releases 3.5.8 to 3.5.10 were published under MIT + No Capture, and releases through 3.5.7 under MIT.

## 3.5.10 "Lodestar" - 2027-01-01

- **Upgrade:** In Docker published on `127.0.0.1`, add `NERDGRAM_LOOPBACK_PUBLISH: "1"` under `environment` in your own `compose.yaml` to sign in to Git sync, and change HTTPS and the trusted servers, in the browser. Leave it out when other computers can open the port. See [Sign in with a browser in Docker](docs/github-sync.md#sign-in-with-a-browser-in-docker). (#1117, #1130, #1131)
- **Upgrade:** A reverse proxy on the NerdGram machine that forwards to its network address, not to `127.0.0.1`, has to send `X-Forwarded-For`, or people who come through it could change HTTPS and trusted servers. See [Reverse proxies](docs/https.md#reverse-proxies). (#1132)
- **Added:** Git sync sign-in works in **Settings** for Docker published on `127.0.0.1`, as it does with Node.js. `compose.yaml` and the `docker run` commands turn it on with `NERDGRAM_LOOPBACK_PUBLISH`. It is off when `NERDGRAM_ALLOWED_HOSTS` is set, and it does not cover tokens or backup folders. Without it, **Settings** says how to add it. (#1117)
- **Added:** A warning when Git sync is on and other computers can open NerdGram, such as after a restart on a network address. The **Git sync** card in the sidebar is highlighted and names the address. Its link opens a notice in **Settings** that says what people there can do and how to close it. Git sync keeps running. See [When NerdGram is open to a network](docs/github-sync.md#when-nerdgram-is-open-to-a-network). (#1119)
- **Added:** **Settings**, **Address and port** (before, **Host**) saves the port too, for Node.js installs. NerdGram asks before it saves a port that another program uses, and shows the restart command and a link to the new address. `PORT` still wins when it is set, and `nerdgram` and `npm stop` follow the saved port. See [Address and port](docs/configuration.md#address-and-port). (#1121)
- **Added:** In Docker published on `127.0.0.1`, **Settings**, **Servers NerdGram trusts** adds and removes certificates in the browser, as with Node.js. It uses `NERDGRAM_LOOPBACK_PUBLISH`, so it is on where Git sync sign-in is. In any other Docker setup, each certificate shows its own command to remove it. An empty list says that you can remove what you add, and a removal that needs a restart shows the command. See [Trust another server](docs/https.md#trust-another-server). (#1130)
- **Added:** In Docker published on `127.0.0.1`, **Settings**, **HTTPS for NerdGram** makes, uploads, renews, and turns off certificates in the browser, as with Node.js, with no files to mount and no restart. The certificate and key stay on the `/data` volume, and Git sync and backups leave them out. The `NERDGRAM_TLS_` variables still win. For a container that is open to a network, `nerdgram https` does it from the Docker host. See [Docker](docs/https.md#docker). (#1131)
- **Added:** With Node.js on a network address, the computer that runs NerdGram can change HTTPS and trusted servers when it opens NerdGram by that address. Other computers still cannot. When a certificate covers an address that NerdGram does not use yet, the card links to **Address and port**. See [From a new install to HTTPS on your network](docs/https.md#from-a-new-install-to-https-on-your-network). (#1132)
- **Added:** **Storage** shows what the library and its disk use. A thin bar at the bottom of the sidebar, colored by document type, has the library's size and the free space, and opens the page. It names the file system, such as ext4, NTFS, or an SMB share with its server, and has the size of each document type, history, Trash, the Git sync copy, and backups. **Clean up** empties Trash, clears cached previews, and thins out old history. See [Storage](docs/features.md#storage). (#1153)
- **Changed:** **Settings** is in four groups: **Look and feel**, **Files and sync**, **Network and security**, and **This app**. The links along the top follow them. **HTTPS** is now **HTTPS for NerdGram**, and **Trusted servers** is now **Servers NerdGram trusts**. Links to a card still work. See [Settings page](docs/features.md#settings-page). (#1124)
- **Changed:** **Settings**, **HTTPS for NerdGram** asks how you want to set up HTTPS, in place of which files you have: **Quick setup**, **No browser warnings**, **I already have a certificate**, or **Have an authority sign one**. Each choice shows its own steps, and the certificate guide opens from the one it belongs to. The restart help is closed at the bottom. See [Pick a way to set it up](docs/https.md#pick-a-way-to-set-it-up). (#1126)
- **Changed:** When NerdGram cannot start because its port is taken, or the saved address is not on this computer, the terminal says how to start once with another one. (#1121)
- **Changed:** In Docker, **Address and port** is information only, in place of a text box that could not be edited. It shows the address you opened, the port inside the container, and the other names it answers to. **Change the port** and **Open it to your network** have the lines to copy. (#1122)
- **Fixed:** **Settings** opened from a link to a card, or after HTTPS is turned on, no longer goes back to that card every two seconds. The bar along the top is solid, so text behind it does not show through. (#1128)
- **Fixed:** On a phone or a narrow window, the links along the top of **Settings** stay visible while you scroll. Before, they went under the app bar. (#1124)
- **Fixed:** `nerdgram trust remove` works on the NerdGram machine while HTTPS is on. Before, it failed with status 400. (#1131)
- **Fixed:** Deleting the only tool document in a Git sync repository on GitHub moves it to **Trash** on your computer at the next pull. Before, sync paused with a conflict. When several disappear at once, NerdGram still asks. (#1116)
- **Fixed:** Git sync keeps working with a repository whose default branch does not exist, such as one made for `master` that NerdGram fills through `main`. Before, the first sync worked and every later sync and pull failed. (#1136)
- **Fixed:** **Sync now** and **Git sync status** in **Commands** open the **Git sync** card. Before, they opened the top of **Settings**, and **Sync now** did nothing when Git sync was off. (#1137)
- **Fixed:** Site packages are named with the other documents in **Settings**, **Bookmarks**, **Who's editing**, and the tag dialog. (#1138)
- **Fixed:** A new, empty data folder gets only the samples that ship with NerdGram. Before, an install from source also copied the diagrams you had made in its default folder. (#1139)
- **Changed:** Export and Share file names keep the spaces and letters of the document name, such as `Core Site.png`, for every kind of document. Before, diagram exports and shared HTML used underscores. A transparent PNG of a diagram ends in `-transparent`. (#1151)
- **Fixed:** In a PDF of a wide table, each page of further columns starts with the column that names the row, headers no longer run into the first row, and header words are not split. (#1140)
- **Fixed:** Rack elevation, fiber, and diagram PDFs draw semi-bold text in the same font as the rest, not in Times. (#1141)
- **Fixed:** The cable map **Hierarchy** lists a cable at both ends, so rooms that are only a destination show. **Trace a cable** names each port once, and the message after **Export**, **Mermaid** is at the top of the page, with a link that opens the new diagram. Before, the link failed. (#1142)
- **Fixed:** A `nerdgram` command that cannot find a local file says which one in a sentence. (#1151)
- **Fixed:** Dashboard thumbnails show the whole drawing, and a drawing with a dark theme can be read in the light appearance. (#1143)
- **Fixed:** **Replace across diagrams** lines up its options and its list of matches. (#1144)
- **Fixed:** **Trace path** no longer covers the preview toolbar, and a node name typed in full is enough to trace. (#1145)
- **Fixed:** **New diagram** starts on the file name and says when a name is taken before you create it. Hints, tags, and descriptions no longer touch what is next to them. (#1146)
- **Fixed:** Header buttons stay at the right in **Impact view**. On a phone, **About**, **Docs**, and **Commands** show once on pages with a sidebar, and the editor buttons start at the left. (#1147)
- **Fixed:** A link to a **Settings** card no longer hides the top edge of the card. (#1148)
- **Fixed:** **Address and port** and the startup log list only the addresses NerdGram opened. **Bookmarks** and **Automation tokens** no longer show outdated texts. (#1149)
- **Changed:** Tool pages use the same names for the same things, such as **IP and VLAN plan**, **Site package**, and **Back to cable map**. (#1150)
- **Docs:** The guides are easier to read. Long paragraphs are now short ones, lists, or tables, and repeated wording is gone. The Features contents list shows the change runbook sections in their place. (#1159, #1160, #1161)

## 3.5.9 "Lodestar" - 2026-12-31

- **Upgrade:** Upgrade every NerdGram on a shared data folder or a Git sync repository before anyone makes a site package. Releases through 3.5.8 treat the file as diagram data. See [Site packages and older releases](docs/upgrading.md#site-packages-and-older-releases). (#1084)
- **Upgrade:** Upgrade them before anyone runs a change runbook too. Releases through 3.5.8 remove the actual times when they save it. See [Actual times in runbooks and older releases](docs/upgrading.md#actual-times-in-runbooks-and-older-releases). (#1099)
- **Added:** **Warn when a teammate has a file open** for Git sync, in **Settings** under **Pull automatically**, or with `nerdgram sync open-warnings on`. The editor names the person who has the same diagram or tool document open in another NerdGram on the repository. It is a warning, not a lock. It is off by default, needs automatic pull, and each teammate turns it on. Nothing is added to the library or to the branch. See [Open file warnings](docs/github-sync.md#open-file-warnings). (#1074)
- **Added:** **Settings**, **HTTPS** can create a certificate signing request (CSR) for a public authority or a company CA. Download or copy it, then add the signed certificate in the same place. NerdGram keeps the private key, checks that the certificate was made from that request, installs it without a restart, and deletes the request. For Docker, **How to get a certificate** has the command. See [Have an authority sign one](docs/https.md#have-an-authority-sign-one). (#1075)
- **Added:** **Site package**, under **Tools**, puts one site on one page: its diagrams, cable maps, racks, circuits, subnets, VLANs, and upcoming changes. Build it with **Add documents**, from **Add to site package** in any document's ⋮ menu, or from a dashboard selection. It links documents and never copies or changes them, and a shared circuit inventory or IP plan can be included for that site's rows only. **Export** makes a `.zip` or `.tar.gz` with PDF, PNG, HTML, and CSV copies beside each original, so nobody needs NerdGram to read it. `/api/v1/sites`, `nerdgram site`, and the MCP tools cover packages too. See [Site packages](docs/features.md#site-packages). (#1084)
- **Added:** After signing in for Git sync, and before a repository is connected, the sidebar says **Setup is not finished** under the folder tree. Its link opens the card in **Settings** that finishes it. The usual **Git sync** section takes its place when syncing starts. That card also has **Disconnect** for a GitHub sign-in, to undo it. See [Git sync](docs/github-sync.md#in-settings). (#1089)
- **Added:** In **Settings**, **Git sync**, a callout above **Repository name** says what a shared repository needs: the owner in the name, and an accepted invitation on GitHub. Its **How to share** button opens the steps, and says who does each one. **Status** has it too, with your repository's name filled in. The line under the box now says which repository the name means. See [Share a repository with a team](docs/github-sync.md#share-a-repository-with-a-team). (#1095)
- **Added:** Changing a circuit ID can also change it on the cable runs and fiber strands that carry it, and changing a VLAN ID in an IP plan can also change it on the ports of the rack elevations the plan links. The dialog lists every document that uses the old ID, with a checkbox each, and says why a doubtful one starts unchecked. Before, only diagrams were offered. `/api/v1` and MCP calls do the same with `paths`. See [Change a circuit ID everywhere](docs/features.md#change-a-circuit-id-everywhere) and [Change a VLAN ID or a prefix everywhere](docs/features.md#change-a-vlan-id-or-a-prefix-everywhere). (#1097)
- **Added:** A site package says when its documents are not linked, so they do not check each other. **Review links** lists each missing link with what it checks and what already matches, and **Link documents** makes the ones you choose: a plan or cable map to a rack elevation, or a diagram to the documents it matches. It then lists the problems the checks find. A shared plan starts unchecked and says why. `nerdgram site link`, `/api/v1/sites/link`, and the MCP tool `nerdgram_site_link` do the same. See [Link the documents to each other](docs/features.md#link-the-documents-to-each-other). (#1098)
- **Added:** A change runbook has a **Run** tab to follow during the window. **Start change**, **Start step**, **Done**, **Failed**, and **Skipped** record the actual times and statuses and save at once, a failed step offers rollback, and **Finish change** asks for the outcome and close notes. Times use the runbook's time zone. The change record has **Actual start** and **Actual end**, steps have **Started** and **Finished**, and every export shows them. See [Run a change](docs/features.md#run-a-change). (#1099)
- **Added:** **Impact view** takes up to 20 devices, PDUs, cables, and circuits with **Add another**, and works them out as one outage, so a server that both chosen PDUs feed is listed as losing power. **Create runbook** starts a change runbook from the report, with the affected devices, circuits, and locations, an analysis, and a check of each before and after the work. The API, `nerdgram impact`, and MCP do both. (#1100)
- **Added:** **Find a free port** and **Find rack space** in a rack elevation. The first lists ports nothing recorded uses, by type, speed, and PoE, and **Reserve** marks the ones you check. The second lists each gap that holds a device, with the power, weight, and outlets the rack would have left, and **Add device here** adds it. Also `nerdgram free-ports` and `nerdgram rack-space`, two `/api/v1/racks` routes, and two MCP tools. The Ports tab now warns about a port marked Free that a cable or circuit is on. See [Find a free port](docs/features.md#find-a-free-port) and [Find rack space](docs/features.md#find-rack-space). (#1101)
- **Changed:** The picture of a rack elevation draws the ports recorded on each device, one mark for each, with a color and a shape for its status. Firewalls, servers, and other devices with recorded ports show them too. Before, every switch showed 24 squares and every router 8, whatever was recorded. A device with none recorded keeps a faint pattern, and a key explains the marks. Squares no longer cover the unit number on a 1U device. See [Elevation](docs/features.md#elevation). (#1110)
- **Changed:** Renaming, moving, or deleting a cable map, circuit inventory, change runbook, rack elevation, or IP and VLAN plan from its own editor or start screen now lists the files that link it and asks first, as the dashboard does. Before, a rename there failed, and a delete did not say which files linked it. (#1084)
- **Fixed:** Changing a Cable ID, circuit ID, device name, VLAN ID, or prefix right after a document opens always asks about the documents that use it. Before, an edit made while the library was still being read was saved without asking. (#1097)
- **Changed:** **Duplicate** and **Create as template** for a change runbook leave out what a run recorded: actual times, step statuses and results, the outcome, and the close notes. **Clear run record** under **More** does the same for the open runbook. (#1099)
- **Fixed:** An editor stays open when an edit lands just as a save finishes. Before, the browser could go back to the previous page by itself. The work was saved. (#1108)
- **Fixed:** Changing an ID right after a document opens waits until the page can save it. Before, **Update** could answer that the document was not saved. (#1108)
- **Fixed:** In the sidebar's folder tree, every folder says what it holds, as the folder cards do. A folder with only diagrams, with only folders, or with nothing in it had no line. Site packages are counted there too. (#1086)
- **Fixed:** In **Settings**, **Git sync**, the link on the **Confirm on GitHub** card opens in a new tab, so the verification code stays in view. The new OAuth app page and the repository link open in a new tab too. (#1088)
- **Fixed:** **Pull** in Git sync sends the changes that are still waiting. Before, a pull after a refused or failed push cleared the error and said that both sides match, although nothing was sent. **Waiting to send** now says **Yes** until the first push finishes, and a first sync that stops on an error is tried again without a restart. (#1092)
- **Fixed:** Git sync works on macOS and Windows when a file or folder name differs from the repository only in capitals. Before, every pull stopped and the computer never sent its own files. The name now takes the repository's spelling, and different contents are a conflict to settle. See [Everyday use](docs/github-sync.md#everyday-use). (#1093)
- **Fixed:** The server uses `ws` 8.23.4, which fixes two high-severity denial-of-service advisories (GHSA-8862-65x6-997w and GHSA-25qv-j4h4-x525). NerdGram1337 uses `ws` only to talk to the Chromium it starts itself. (#1114)

## 3.5.8 "Lodestar" - 2026-12-30

- **Added:** Git sync on GitHub can use a repository that belongs to an organization or a teammate. Enter `owner/repo` in Settings, or run `nerdgram sync connect --name owner/repo`. It is never created, and an account that cannot push is told so before anything is copied. Settings shows the full name. See [Share a repository with a team](docs/github-sync.md#share-a-repository-with-a-team). (#1064)
- **Added:** For another Git server, an optional commit name and email, in Settings, with `nerdgram sync server`, or with `nerdgram sync author`. (#1063)
- **Fixed:** Git sync commits name the person whose NerdGram sent them. On GitHub that is the signed-in account and its no-reply address, also on a connection made before this release. Earlier commits are not changed. See [Who commits name](docs/github-sync.md#who-commits-name). (#1063)
- **Fixed:** A browser on another machine cannot move Git sync to a repository of the same name under another owner, or start it with an existing public repository. (#1064)
- **Docs:** [Team use](docs/team-use.md) recommends Git sync first, then a shared folder, then one instance on the LAN, and says why NerdGram has no accounts. (#1065)
- **Changed:** The **Support** button is gone from the page header, and the Ko-fi panel is gone from **About NerdGram1337**. The README badge and donation section, and the **Sponsor** button on GitHub, are removed too. The **About** icon is now the same neutral color as the **Docs** icon. (#1067)
- **Changed:** NerdGram1337 is licensed under the [MIT + No Capture License (MITNC-1.1)](https://github.com/NetworkNerd1337/NerdGram1337/blob/v3.5.8/LICENSE), a source-available license. It replaces MIT in the README, **About NerdGram1337**, the npm package, and the Docker image labels. Releases through 3.5.7 were published under MIT. (#1069)
- **Added:** **Pull automatically** for Git sync, in **Settings** under **Status**, or with `nerdgram sync auto-pull on`. It is off by default. With it on, changes from GitHub or another Git server come in about once a minute. It pauses while a file changed in both places, and starts again after the last conflict is settled. It waits for a changed file that is only open in an editor. In Docker, a browser can turn it on and off. See [Automatic pull](docs/github-sync.md#automatic-pull). (#1070)
- **Added:** While Git sync is connected, the sidebar has a **Git sync** section under the folder tree, with the state, **Pull now**, and the automatic pull switch. While a conflict is open, the dashboard shows an alert that opens the conflicts in Settings. (#1071)
- **Changed:** A Git sync conflict choice stays when the server gets a newer commit to other files, and **Use GitHub copy** is available as soon as the file is closed. (#1070)
- **Fixed:** A pull stops when a file is saved here while the pull is running, so it never replaces text it has not compared. (#1070)

## 3.5.7 "Lodestar" - 2026-12-29

- **Fixed:** About, on a ZIP copy, lists every update step, with commands to copy: install and build, stop the old NerdGram, keep the diagrams, and start.
- **Docs:** The Node.js steps in the README and the install, upgrade, and release guides match the website: `npm ci --prefix server`, `npm ci --prefix client`, `npm run build`, and `npm start`. `npm run install:all` still works.

## 3.5.6 "Lodestar" - 2026-12-28

- **Added:** `npm stop` stops a NerdGram that runs with Node.js, from any terminal in its folder. Open saves and Git sync finish first. `npm restart` stops it and starts it again. Neither one touches another install, a container, or `npm run dev`. See [Node.js](docs/install.md#nodejs). (#1056)
- **Docs:** The Node.js steps in the README and the install guide now lead with install, build, start, stop, and restart. `npm run dev` is a separate step for changing the code. (#1056)
- **Added:** **Renew automatically** in **Settings**, **HTTPS**, for a self-signed certificate that NerdGram made. It is off by default. With it on, NerdGram makes the next certificate 10 days before the current one ends, with the same names and key size and no restart, and the 60-day warning is shown only when a renewal fails. Each browser warns once more after a renewal, and a script that trusts the old certificate file needs the new one. See [Automatic renewal](docs/https.md#automatic-renewal). (#1054)

## 3.5.5 "Lodestar" - 2026-12-27

- **Upgrade:** Create API tokens, sign in to Git sync, and choose a backup folder at `localhost` or `127.0.0.1` on the NerdGram machine. Behind a reverse proxy on that machine, have it send `X-Forwarded-For`. See [Upgrading to 3.5.5](docs/upgrading.md#upgrading-to-355-lodestar) (#1041).
- **Added:** Optional HTTPS for the whole application. Supply a certificate, its key, and the CA certificate as files, or one PFX, and the web UI, `/api/v1`, and `/mcp` use HTTPS only on the same port. With no certificate, nothing changes. A renewed file is used without a restart. See [HTTPS](docs/https.md) (#1042).
- **Added:** **Settings**, **HTTPS** takes your certificate, private key, and CA certificate, or a PFX file. It checks them, shows who they are for and when they end, and turns HTTPS on without a restart. A guide with macOS, Windows, and Linux tabs shows how to make a certificate on the machine, where each file goes, and how devices trust it. RSA keys up to 8192 bits, EC keys, PEM, DER, PKCS #7, and PFX files with older encryption all work, and NerdGram says when some browsers cannot use a key. See [Turn it on in Settings](docs/https.md#turn-it-on-in-settings) (#1043).
- **Added:** NerdGram can make its own self-signed certificate. In **Settings**, **HTTPS**, choose **Let NerdGram make one**, with an RSA key from 2048 to 8192 bits. **Renew certificate** makes the next one with the same names, without a restart. Each browser asks you to accept it. See [Let NerdGram make one](docs/https.md#let-nerdgram-make-one) (#1046).
- **Added:** The HTTPS card says when NerdGram has to restart, with commands for Node, Docker Compose, `docker run`, and Podman. See [Restart NerdGram](docs/https.md#restart-nerdgram) (#1046).
- **Added:** The dashboard warns when the HTTPS certificate has 60 days or fewer left. A dismissed warning returns at the next check, every 12 hours, until the certificate is replaced. See [Expiry warnings](docs/https.md#expiry-warnings) (#1046).
- **Added:** **Settings**, **Trusted servers** takes the certificates of other servers that NerdGram connects to, such as a company Git server with a private or self-signed certificate. Adding and removing work without a restart. `nerdgram trust` does the same for Docker. See [Trust another server](docs/https.md#trust-another-server) (#1049).
- **Docs:** [Which certificate goes where](docs/https.md#which-certificate-goes-where) says what each upload in Settings is for (#1049).
- **Fixed:** A person who reaches NerdGram through a reverse proxy on the same machine no longer counts as local, so they cannot create API tokens, sign in to Git sync, or choose a backup folder. The proxy has to send `X-Forwarded-For` or keep the original `Host`. See [Reverse proxies](docs/https.md#reverse-proxies) (#1041).
- **Changed:** On the NerdGram machine, open NerdGram at `localhost` or `127.0.0.1` for those settings. A custom name that points to this machine does not count as local (#1041).

## 3.5.4 "Lodestar" - 2026-12-27

- **Changed:** Client dependencies: `@codemirror/view` 6.44.4, `@uiw/react-codemirror` 4.25.15, `svg2pdf.js` 2.10.0, `@vitejs/plugin-react` 6.4.0, `oxlint` 1.99.0, `typescript` 7.1.2, and `vite` 8.4.5. `font-family-papandreou` leaves the tree (#1039).
- **Changed:** Server dependencies: `@modelcontextprotocol/sdk` 1.32.3, `isomorphic-git` 1.45.16, `@redocly/cli` 2.98.0, `openapi-schema-validator` 13.1.1, and `typescript` 7.1.2 (#1038).
- **Changed:** The release workflow uses `softprops/action-gh-release` 3.1.0 (#1037).

## 3.5.3 "Lodestar" - 2026-12-24

- **Upgrade:** If GitHub sync is on, open Settings after the upgrade and choose whether to back up tool documents. Nothing new is sent until you do. Upgrade every install that shares the repository, because an older release deletes these files from GitHub (#1027).
- **Added:** [GitHub sync](docs/github-sync.md#tool-documents) copies cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans, with history, Trash, locks, and conflicts like a diagram (#1027).
- **Added:** `nerdgram sync now`, `sync pull`, `sync resolve`, and `sync documents`, so a Docker or headless install can sync without a browser. `nerdgram sync status` now shows waiting changes, problems, and conflicts (#1028).
- **Added:** [Scheduled backups](docs/data-and-backups.md#scheduled-backups) of the whole library to a folder you choose, every day or week, with a guided restore. **Settings → Backups** and `nerdgram backup` both run it. Sign-in tokens are left out. It is off until you choose a folder (#1032).
- **Added:** Sync works with [any Git server](docs/github-sync.md#another-git-server) over HTTPS, not only GitHub. Sign in with an access token, or with company sign-in on GitLab and GitHub Enterprise Server. Branches with any name, private certificates, and `nerdgram sync server` for Docker are covered. GitHub connections keep working with no change (#1033).
- **Changed:** GitHub sync is now called **Git sync** in Settings, the command palette, and the guides (#1033).
- **Changed:** GitHub conflict previews start at the first difference, and show JSON with line breaks (#1027).
- **Fixed:** After you disconnect GitHub sync, the link to withdraw access opens the page that lists OAuth apps (#1028).
- **Docs:** [Data and backups](docs/data-and-backups.md) starts with scheduled backups, restore, and Docker (#1032).
- **Docs:** The [GitHub sync](docs/github-sync.md) guide is rewritten with short steps, tables, and troubleshooting (#1028).
- **Fixed:** Choosing a copy for a [GitHub sync](docs/github-sync.md) conflict no longer undoes the other changes in the same pull (#1023).
- **Fixed:** Connecting GitHub sync to a repository that already has files combines the two sides. Files that were only on GitHub used to be deleted from the repository. They are now copied to this computer (#1024).
- **Fixed:** A pull finishes when GitHub deleted a diagram that others link to or that has a data file, and a file deleted on GitHub no longer comes back. **Keep both** keeps the whole extension (#1025).
- **Fixed:** GitHub sync leaves files it does not sync, such as a LICENSE, a workflow, or an edited README, as they are in the repository (#1026).
- **Added:** [Check a cable map against CDP or LLDP output](docs/features.md#check-a-cable-map-against-cdp-or-lldp-output) with **Check neighbors** in the cable map editor. Paste what a device reports, and it lists links that differ, links that are not in the map, and cables that are not seen, following patch panels to the device at the far end. Also `nerdgram check-neighbors`, `POST /api/v1/cablemaps/check-neighbors`, and the MCP tool `nerdgram_cablemap_check_neighbors`. Nothing connects to a device, and the output is not saved or logged (#1016).
- **Added:** [Diagram health](docs/features.md#document-checks) covers every document type. Cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans are checked with the diagrams, each finding opens its row, and a **Type** filter narrows the list. The sidebar count and the dashboard cards include them (#1020).
- **Added:** A document file that is damaged, or is not the kind its name says, is reported as an error. It used to show as an empty card with no reason, updated in 1970 (#1020).
- **Added:** [Mute warnings](docs/features.md#mute-warnings) in every tool document, the same as in a diagram (#1020).
- **Added:** More checks. Cable maps: a repeated Cable ID, and a run on a fiber cable or strand that is not there. Runbooks: steps longer than the planned window. Rack elevations: a serial number, asset tag, or management address on two devices, and a management address that is not valid. IP plans: a linked rack elevation that is missing (#1020).
- **Changed:** `nerdgram lint`, `GET /api/v1/lint`, and `nerdgram_lint` check tool documents too. `nerdgram lint --strict` on a library now also fails on a warning in one of them (#1020).
- **Fixed:** A cable map no longer warns that a circuit is in no inventory when the inventory has more than 200 circuits (#1021).
- **Added:** A progress dialog while a large file is read. In the [Config explorer](docs/features.md#config-explorer) it shows the percentage done. In **From data** and **Check neighbors** it names the step. **Cancel** stops the work (#1018).
- **Fixed:** The Config explorer reads large files much faster. A 4 MB Junos `set` configuration took about 18 seconds and now takes under 1. A configuration with hundreds of trunks and thousands of VLANs could hang the tab (#1018).
- **Fixed:** Typing in the cable map **From data** paste no longer reads the whole paste again on every key (#1018).
- **Changed:** `nerdgram check-config`, `POST /api/v1/ipplans/check-config`, and `nerdgram_ipplan_check_config` take a configuration up to 5 MB, up from 2 MB (#1016).
- **Fixed:** A crafted CDP or LLDP paste with a very long line can no longer block the server while it is read. Only the first 2,000 characters of a line are used. LLDP JSON is read whole (#1016).
- **Fixed:** SVG cleanup for thumbnails and drawings removes blocked elements, such as `<iframe>`, that sit inside a malformed comment, a CDATA section, or a malformed tag. A browser can read those as live elements. Ordinary diagrams come out unchanged (#1014).
- **Changed:** The server reads SVG and the Mermaid docs pages with `htmlparser2`, `css-select`, and `dom-serializer` instead of `cheerio`. This removes the `domutils` release with six open advisories, two of them high severity (#1014).

## 3.5.2 "Lodestar" - 2026-12-23

- **Added:** Right-click a row in any tool table, or use its new **⋮** button, for a [menu of its actions](docs/features.md#table-row-menu): Duplicate, Fill down, Move up, Move down, Impact, Trace, Delete, and more. On one of several selected rows, it acts on all of them. The cell you are typing in and selected text keep the browser's menu, so paste works as before.
- **Added:** Right-click a device or link in the editor's preview, the topology views, or a rack elevation for a [menu of its actions](docs/features.md#drawing-menu): Show in code, Inspect, Add tag, Impact, and its linked documents. Dragging with the right button in the 3-D view still pans.
- **Added:** In a cable map's **Rack and panel** view, click or right-click a port for its cable's [menu](docs/features.md#drawing-menu): Show in schedule, Trace, Impact, and Open in circuit inventory.
- **Added:** Right-click any file or folder in the library to open a [menu of its actions](docs/features.md#file-and-folder-menu). It works on the dashboard, search results, the tool start screens, the sidebar tree, Recent, Bookmarks, Diagram health, Who's editing, and Trash. A **⋮** button opens the same menu for touch and the keyboard, and right-click on a selection acts on all of it.
- **Changed:** Dashboard cards and rows show **Bookmark**, **Present**, and **⋮**. Share, Rename, Move to folder, Duplicate, and Delete moved into the ⋮ menu.
- **Fixed:** Undoing a rename or move, and renaming or moving from a tool's start screen, keeps the entry in Recent.
- **Fixed:** Ctrl, Cmd, or Shift-click on a folder's name selects the folder and no longer opens it.
- **Fixed:** With one dialog open over another, Escape closes only the top one.
- **Added:** [Add shortcut](docs/features.md#add-a-shortcut) puts a NerdGram1337 icon on the desktop, Dock, or Home Screen. It is in Settings, About, and the command palette. It offers an install button in Chrome and Edge, short steps for Safari, iPhone, iPad, and Android, and a shortcut file for any browser on a computer.
- **Fixed:** `npm audit` on an install of the `nerdgram1337` CLI no longer reports `cheerio`, `parse5`, or `css-what`. The CLI bundles the one part of `cheerio` it uses, to clean SVG, instead of installing the package. See [the CLI guide](docs/cli.md).
- **Fixed:** Closing a tab could leave its lock behind, so the file opened read-only for up to 90 seconds. It happened when the tab closed while the file was still opening, just as the lock was refreshed, right after leaving the editor, or after **Take over** (#1003).
- **Fixed:** After **Take over** in a cable map, circuit inventory, change runbook, rack elevation, or IP and VLAN plan, the lock was not refreshed, so another window could take it after 90 seconds while you were still editing (#1003).
- **Added:** Four [CLI commands](docs/cli.md#use) for cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans. `nerdgram check` prints a document's warnings and exits 1 when there are any. `nerdgram impact` lists what depends on a device, PDU, cable, or circuit. `nerdgram trace` follows a cable, and `nerdgram next-free` lists free subnets (#1000).
- **Fixed:** `GET /api/v1/cablemaps/check` and the MCP tool `nerdgram_document_check` report a cable run or fiber strand whose circuit is in no circuit inventory, as the editor does (#999).
- **Added:** Check a device configuration against an IP and VLAN plan from a script or an agent, with [`nerdgram check-config`](docs/cli.md#use), `POST /api/v1/ipplans/check-config`, or the MCP tool `nerdgram_ipplan_check_config`. It finds the same differences as the Config explorer, and the server does not save or log the configuration (#1001).
- **Added:** Trace one fiber strand through its splices, with the splice count and total loss, from a script or an agent: `strand` on `GET /api/v1/cablemaps/trace` and `nerdgram_cable_trace`, and `--strand` on [`nerdgram trace`](docs/cli.md#use) (#1002).
- **Fixed:** A crafted SVG can no longer block the server while it is cleaned for a dashboard thumbnail or a drawing. This covers the high-severity `domutils` advisory GHSA-42h4-gpjh-8xhf. An SVG that nests more than 1,000 levels is refused (#1010).
- **Fixed:** The server uses `hono` 4.13.28, which fixes a low-severity advisory (GHSA-fchq-xxfc-3c5m). NerdGram1337 does not use the affected feature.
- **Fixed:** **Sync Syntax Reference** reads the pages from mermaid.js.org in a separate thread with time, memory, and size limits, so a page that is slow to read cannot block the server. When a page passes a limit, the sync stops and the existing copy stays (#1012).

## 3.5.1 "Lodestar" - 2026-12-22

- **Fixed:** The server uses `parse5` 8.1.1, which fixes a high-severity denial-of-service advisory (GHSA-wp8c-jm64-5g84). The server used the affected version to read pages from mermaid.js.org during a syntax reference sync.
- **Changed:** The 3-D and 2-D [topology views](docs/features.md#how-it-looks) draw devices as network equipment instead of plain boxes: a switch with ports, a router chassis, a firewall, an access point, a desk phone, a server, and an appliance for anything else. The 3-D view has reflections, soft shadows, blinking status lights, and round cables with light running along them. Role and link colors are the same as before.
- **Changed:** In the 3-D topology view, **Top view** and **Reset view** glide and frame every device and name card. Name cards move out of the way of their devices as you orbit. The legend and neighbor list use a symbol for each role. The system's reduced-motion setting turns the motion off.
- **Fixed:** In the topology view's Presentation, the hint sits clear of **Back to diagram**, names have room inside their cards in 2-D, and the 3-D picture is framed again for the taller pane. The middle device's card in 2-D sits straight above it, off its neighbors.
- **Fixed:** In the 3-D topology view, **Short names** left part of the full name on the card.
- **Added:** Drag a diagram, a folder, a selection, or a tool document onto **Trash** in the sidebar to [delete it](docs/features.md#move-to). It asks first, the same as Delete, and **Undo** puts it back.
- **Added:** A rack elevation records [device ports](docs/features.md#device-ports). The new **Ports** tab has a row for each port with its description, type, speed, mode, VLANs, port channel, PoE, IP address, status, and notes. **Add ports** fills a switch from a pattern such as `Gi1/0/1-48, Te1/1/1-4`. The Devices tab shows each device's port count and opens its ports, and ports stay with a device that is renamed or moved. Ports are in CSV, PDF, Print, Share, Present, history compare, and Find a value. The Branch network rack template has two switches with ports.
- **Added:** Each device port shows the cable runs and circuits [connected to it](docs/features.md#device-ports), with links. Warnings name a port that a cable map or circuit uses and the device does not list, a port with more than one cable, and a port VLAN that is in no linked IP plan. `GET /api/v1/racks/ports` and the MCP tool `nerdgram_port_usage` read the same.
- **Changed:** The [sidebar](docs/features.md#sidebar-navigation) takes much less height. Rows are smaller and have icons, Syntax reference, Settings, and Trash stay in a bar at the bottom, and the arrow beside **Workspace** or **Tools** shrinks that section to a row of icons.
- **Added:** The Impact view covers [power](docs/features.md#power-in-the-impact-view). Choose a PDU to see which devices lose power, which stay up on another PDU, which records cannot say, and the connected devices, circuits, cabling, and addresses that go with them. It also names a PDU that would pass 80% of its rating. Open it from search or **Impact** on the rack elevation's **Power** tab. `GET /api/v1/impact` and `nerdgram_impact` take the kind `pdu`.
- **Added:** [Impact view](docs/features.md#impact-view) lists what depends on a device, a cable, a fiber cable, or a circuit before you change it: the devices that lose a connection, the circuits, the cabling followed through patch panels and splices, the addresses, and the diagrams and open runbooks to check. Open it from the sidebar, the command palette, or **Impact** on a row. Also `GET /api/v1/impact` and the `nerdgram_impact` MCP tool.
- **Added:** A circuit inventory [checks its A and Z ends](docs/features.md#circuit-editor) against rack elevations and cable maps. Device and port cells suggest rack devices and their recorded ports. Warnings name a device in no rack elevation, a port the device does not list, and cabling that lands on another port or never reaches the panel the demarc names. The document check in the API and MCP returns the same warnings.
- **Fixed:** Tables in Present have a margin on each side for rack elevations, cable maps, circuit inventories, change runbooks, and IP and VLAN plans. They ran to the edge of the screen.
- **Upgrade:** An older NerdGram release that saves a rack elevation drops its ports. Upgrade every install that shares a folder before you record ports.
- **Added:** A rack elevation's **Where used** lists each device that other documents name, with links that open each use: `device:` tags in diagrams, cable end panels, a circuit's A and Z devices, IP plan hosts, runbook step targets, and other rack elevations. [Device where used](docs/features.md#where-a-rack-device-is-used).
- **Added:** Renaming a device in a rack elevation offers to [rename it in the documents that use it](docs/features.md#rename-a-device-everywhere). Each document has a checkbox. One that could mean another device, or a runbook that already has an outcome, starts unchecked. A document someone is editing is skipped and named, and every saved document keeps a revision. Also `GET /api/v1/racks/usage`, `POST /api/v1/racks/rename-devices`, `nerdgram_device_usage`, and `nerdgram_device_rename`.
- **Added:** The command palette [finds a value](docs/features.md#find-a-value) across the library. An address, a prefix, a VLAN, a circuit ID, a serial number, or a device name lists the documents that hold it, with the row, the field, and the value, and each row opens on that match.
- **Changed:** Dashboard search opens every value match on its row. A circuit inventory, change runbook, rack elevation, or IP and VLAN plan opens the tab and page that hold the row, with the cursor in the matched field, and a cable map also opens on a splice point. A hidden column shows for that visit without changing the document. `GET /api/v1/find`, `nerdgram find --json`, and `nerdgram_find_value` return the place in `target`. See [Find a value](docs/features.md#find-a-value).
- **Added:** [Find a value](docs/features.md#find-a-value) across the library. With **Names only** off, dashboard search also lists the cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans whose fields hold the value, and each card says where it is and in which field. An address matches the subnets that hold it, a prefix matches the subnets and hosts inside it, and `VLAN 30`, `vlan:30`, and a bare `30` match VLAN fields. A cable map hit opens the schedule filtered to that Cable ID, or the fiber cable it matched. The same search is `GET /api/v1/find`, `nerdgram find <value>`, and the `nerdgram_find_value` MCP tool, which also read diagram source lines. There is no index file.
- **Added:** A **Circuit** column on the cable map schedule. It suggests the circuit IDs from the library's circuit inventories, links a known one with **Open in circuit inventory**, and warns about a circuit that no inventory lists, the same way the fiber strand Circuit cell does. A blank Circuit is left out of the file, so older maps save unchanged. CSV import, CSV export, the PDF, Print, Share, History, and library search include it. See [Cable maps](docs/features.md#start-screen).
- **Added:** **Physical path** in a circuit inventory's [Where used](docs/features.md#where-a-circuit-inventory-is-used) replaces the **Fiber strands** list. For each circuit it shows the A and Z site, demarc, device, and port from the inventory, the cable runs that carry it with their panels and ports, including a run patched to a strand that carries it, and each strand's trace through its splice points with the total loss. **Open in cable map** opens a run on the schedule filtered to its Cable ID. `GET /api/v1/circuits/usage` and the `nerdgram_circuit_usage` MCP tool add `runs` and each strand's `route`.
- **Added:** Tool templates in the [template gallery](docs/features.md#cards) have a picture of their own in Grid and List, drawn from the template's document instead of a line of text. A cable map shows its buildings, floors, and rooms with the runs between them. A circuit inventory shows its sites, carriers, and circuits. A change runbook shows its phase timeline and first steps. A rack elevation shows its racks with each device on its units. An IP and VLAN plan shows its address blocks and its first subnets with VLAN chips. The pictures use the theme colors, and user templates are drawn from their saved documents. Diagram template previews are unchanged.
- **Changed:** The app loads its PDF libraries, jsPDF and svg2pdf, only when you first export a PDF, instead of on every page load. The startup bundle is about 486 kB smaller, and `npm run build` no longer prints the two "ineffective dynamic import" warnings. The libraries still ship with the app and work offline.
- **Changed:** The [template gallery](docs/features.md#categories) opens on an overview of category folders on three shelves, Diagrams, Tools, and Yours, instead of one long page of every template. Each category is drawn as a folder with its name, one line about what it holds, and a template count, without a template preview or type chips, so it never looks like a template. Opening a folder shows that category at `/templates?category=<name>`, with a breadcrumb back and a list of every category beside it. Search, the Type menu, and the Tag menu cover every category, from the overview and from inside a category, with the matches grouped by category. Inside a category, its own matches come first. Opening a category clears the search. Older `#template-<category>` links still open that category. The category menu, the jump chips, and **Expand all** and **Collapse all** are gone.
- **Added:** **Grid** and **List** in the [template gallery](docs/features.md#grid-and-list), named as on the dashboard. On the overview, List shows one row per category with a small folder, its description, and its count. In a category and in search results, List shows one compact row per template with a small preview, the description, tags, the diagram type, and the actions. The choice applies to the whole gallery and is saved in this browser.
- **Added:** **Sort** on the template gallery overview orders the categories by gallery order, name A to Z or Z to A, or most or fewest templates. Each shelf sorts on its own. The category list inside a category and the search result groups follow the same order, and the choice is saved in this browser. See [Categories](docs/features.md#categories).
- **Added:** An **AI & ML** template category with 13 templates under **Agents & Pipelines**, **Model Architectures**, and **Evaluation & Data**. They cover two agentflows with tool calls, decisions, and failure paths, an MLOps pipeline, an LLM tool call sequence, a CNN, a transformer block, and an LSTM drawn layer by layer, a model benchmark radar, training loss and inference latency charts, an AI use case quadrant, a model routing Sankey, and a training data treemap. Mermaid 13 has no neural network diagram type, so the architecture templates are flowcharts. No new package was added. See [Shipped templates](docs/features.md#shipped-templates).
- **Added:** Three template categories, **Project Planning**, **Workflows**, and **Data, Analytics & Frameworks**, and six Network templates. They cover packet header layouts, a SysML requirement diagram, railroad syntax diagrams, a Gantt chart, a Kanban board, a timeline, a mindmap, a treemap, a tree view, a user journey, an event model, an agentflow, JSON and YAML data cards, a Git graph, an `info` diagnostic view, pie, XY, radar, quadrant, and Sankey charts, and Venn, Ishikawa, Wardley map, and Cynefin diagrams. Every one uses a diagram type that already ships with Mermaid 13, so no new package was added. See [Shipped templates](docs/features.md#shipped-templates).
- **Added:** A shipped template can set `group` in its `nerdgram` front matter. The gallery lists a category's templates under those [subgroup](docs/features.md#subgroups) headings, such as **Topologies** and **Protocols & specifications** in Network. The type menu and the template cards name the newer diagram types, such as Radar, Treemap, Tree view, Venn, Ishikawa, Wardley map, Cynefin, Event modeling, Agentflow, JSON, YAML, Railroad, and Info.
- **Added:** [Present](docs/features.md#present-the-map) in the Config explorer shows the map full screen and keeps it interactive. The wheel zooms, a drag pans, and a click on a circle opens or closes a branch. It opens with the branches that were open on the page, has zoom, **Fit**, **Expand all**, **Collapse all**, and **Title** controls, follows Appearance, and leaves with **Exit**, **Esc**, or leaving full screen.
- **Fixed:** The Config explorer map pane zooms with the mouse wheel and pans with a drag again, instead of scrolling or zooming the page. Showing a map built it twice, and the first copy's cleanup removed the second copy's zoom and pan. Opening a branch no longer shrinks the whole tree back into the pane. The map refits on a resize only until you zoom, pan, or open a branch, and a node with many lines scrolls in the lines pane without resizing the map. The cable map **Hierarchy** view gets the same zoom and pan fix.
- **Changed:** About no longer repeats the version three times on an up-to-date install. The "This install is running …, the latest release." sentence is left out when the **latest** badge shows, and the update checkboxes in About no longer repeat the version, commit, and install line. The sentence still explains every other state, such as an available upgrade, a skipped release, or a failed check, and **Settings** still shows the version line.
- **Changed:** The Config explorer map and the cable map **Hierarchy** view use Markmap 1.1.2 (`@markmap/core`, `@markmap/render`, and `@markmap/view`), up from the deprecated `markmap-lib` and `markmap-view` 0.18. `npm ci` in `client/` no longer prints deprecation warnings. Labels are drawn as SVG text and are never read as Markdown or HTML. Lines take the theme line colour, and a long line wraps at a wider width. About lists **Markmap 1.1.2**. Exported SVG, PNG, PDF, and HTML maps have every colour written in.
- **Changed:** The CDP and LLDP topology view bundles three.js 0.188.0, up from 0.187.0. Device boxes can look a shade lighter, because the ambient light now adds a little reflection.
- **Changed:** `npm ci` in `server/` no longer warns that `whatwg-encoding` is deprecated. The server overrides `cheerio`'s `encoding-sniffer` to 1.x, which `cheerio` already uses on its main branch.
- **Fixed:** [Diagram checks](docs/features.md#warning-rules) read text written inside a flowchart link as the link's label, as Mermaid draws it, instead of as a node. A dotted link such as `A -. text .-> B` or `A -. text .- B` no longer warns that the text is an unconnected node. A thick link such as `A == text ==> B`, a link that ends in an `x` or `o` head such as `A -- text --x B`, and `A <-- text --> B` no longer warn that the text is an unlabeled endpoint. In the preview, clicking a link that comes after one of these links jumps to its own line, not the next one.
- **Fixed:** The **Link data** panel in the diagram editor no longer cuts off the **Remove tags** and **Link a document** menus. Each menu opens inside the panel, on its own row, the panel fits inside the window, and a shadow at its top or bottom edge shows when there is more to scroll.

## 3.5.0 "Lodestar" - 2026-12-21

- **Added:** [Linked-data checks](docs/features.md#linked-data-checks) run across the library. A diagram that links an IP plan, cable map, or circuit inventory gets a warning for a linked file that is not in the library, a cable or circuit ID that no linked document defines, a circuit term that is ending or has ended, and a VLAN or subnet that no linked plan defines. Diagram health lists them, the sidebar and card badges count them, the editor's problems list shows them, and **Mute warnings** mutes them. `nerdgram lint` through a server, `/api/v1/lint`, and the MCP lint tool report them, with rule IDs that start with `linked-`. The check is run again when a linked document changes, and circuit terms when the day changes. They never block a save.
- **Added:** **Where used** in the cable map and circuit inventory editors lists the diagrams that link the document and, for each Cable ID or circuit ID, the diagrams and elements whose tags name it. Changing an ID that a diagram uses asks first: **Update diagrams** saves the document, then rewrites the matching `cable:` or `circuit:` tags, and skips and names a diagram that someone is editing or that changed since it was read. **Change only this document** leaves the diagrams as they are. The same usage and retag are in `/api/v1` (`GET /api/v1/cablemaps/usage`, `POST /api/v1/cablemaps/retag`, `GET /api/v1/circuits/usage`, `POST /api/v1/circuits/retag`) and MCP (`nerdgram_cablemap_usage`, `nerdgram_cablemap_retag`, `nerdgram_circuit_usage`, `nerdgram_circuit_retag`). See [Where a cable map is used](docs/features.md#where-a-cable-map-is-used) and [Where a circuit inventory is used](docs/features.md#where-a-circuit-inventory-is-used).
- **Added:** **Escalate to change runbook** is in the Version history compare footer for cable maps, circuit inventories, rack elevations, and IP and VLAN plans, as well as diagrams, when the two versions differ. The draft lists the changed cables, circuits, racks, devices, PDUs, subnets, VLANs, and hosts as configuration items, gets one implementation step per changed row with the fields that changed, then a Validation step and a Rollback step that restores the From version. It keeps the cap of 100 steps plus one that points at the plan. A tool editor saves open edits before it opens **New change runbook**. See [Escalate to change runbook](docs/features.md#escalate-to-change-runbook).
- **Added:** A diagram can link a [rack elevation](docs/features.md#link-a-diagram-to-a-rack-elevation). **Add from rack elevation**, in **Diagram tools** and under **Link a document**, tags nodes with `device:<name>` and writes the elevation's path under `nerdgram.rackElevations`. Choosing a device also picks the node with the same name. The inspector's **Physical** section and the hover text show the device's rack, units, face, status, model, and power feeds, with **Open in rack elevation**. The linked data panel has a **Rack elevation** section with **Unlink** and a check for device names that no linked elevation lists, which is also the new **Unknown devices** rule in Diagram health and `nerdgram lint`. Device tags are not a view and do not lock layers, and **Remove tags** has **Device tags**. Renaming or moving an elevation rewrites the link. Nothing in the elevation changes.
- **Added:** **Present this lens** on the preview toolbar and **Use current lens** in the diagram Export menu take the lens or finer view the preview shows out of the editor. Present, SVG, PNG, JPG, PDF, and HTML draw that view's labels with the rest of the diagram dimmed in place, and name the lens in a caption, the title, and the file name. Plain **Present**, the thumbnail, and the default exports still draw the full diagram. See [Present and export a lens](docs/features.md#present-and-export-a-lens).
- **Added:** The fiber strand Circuit field is checked against the circuit inventories in the library. The Circuit cell and **Bulk edit** suggest their circuit IDs, a known circuit shows **Open in circuit inventory**, and a circuit that no inventory lists gets a warning under the strand table. Free text still saves. A circuit inventory's **Where used** lists the fiber strands that carry its circuits, with **Open in cable map**, and `GET /api/v1/circuits/usage` and `nerdgram_circuit_usage` return them as `strands`. See [Fiber strands and splices](docs/features.md#fiber-strands-and-splices).
- **Added:** A cable map can link [rack elevations](docs/features.md#check-a-schedule-against-rack-elevations) with **Rack elevations** in the schedule toolbar. The schedule then warns about a rack the linked elevations do not list and an RU where the rack has no device or patch panel, without blocking a save. A rack elevation's **Where used** panel lists the cable maps that link it and how many ports they use on each patch panel, with **Open in cable map**. Renaming or moving a linked rack elevation rewrites the link after the same confirmation as an IP plan's.
- **Added:** Rack elevations and IP and VLAN plans now compare device management addresses. In a plan, a host whose device has a different **Management address** in a linked rack elevation is flagged. In a rack elevation, the Devices warnings flag a management address that is in no subnet of a plan that links the elevation, or that a host row for another device in that plan already uses, each with **Open in IP plan**. See [Management addresses and IP plans](docs/features.md#management-addresses-and-ip-plans).
- **Added:** A change runbook step whose **Target or CI** is the path of a diagram, cable map, circuit inventory, rack elevation, or IP and VLAN plan shows **Open**, and typing a target suggests library paths. **Where used** in those tools lists the runbooks with a step that targets the document, also in the usage routes of `/api/v1` and MCP. Renaming or moving a document rewrites the step targets that name it, after the same confirmation as other link rewrites. Free text such as a hostname or a CI number stays a target.
- **Added:** [Check against IP plan](docs/features.md#check-against-an-ip-plan) in the Config explorer compares a pasted Cisco IOS, IOS-XE, NX-OS, Arista EOS, or Junos configuration with an IP and VLAN plan from the library. It lists addresses in no planned subnet, prefix lengths and gateways that differ, subnets in another VRF, addresses used twice, VLANs not in the plan (trunk VLANs included), and VLAN names that differ. Each finding shows its line and opens the plan. The comparison runs in the page, and the configuration still stays in the browser.
- **Added:** Scripts, agents, and the CLI can read and edit diagram tags and linked documents. `GET` and `PATCH /api/v1/diagrams/tags` list every node and link with its tags and add or remove tags with the same edits as the inspector chips. `GET /api/v1/diagrams/inspect` returns what the inspector shows for one element. `POST` and `DELETE /api/v1/diagrams/links` link or unlink an IP and VLAN plan, cable map, circuit inventory, or rack elevation. Writes keep a revision, honor the editor lock, and return a conflict for a stale `expectedHash`. The matching MCP tools are `nerdgram_tags`, `nerdgram_tags_update`, `nerdgram_inspect`, `nerdgram_link_document`, and `nerdgram_unlink_document`, and the CLI command is `nerdgram tags`.
- **Added:** The CDP, LLDP, MAC-table, and routing topology view has the same **Lens** row and **View** picker as the editor when the diagram has layers on and tag lines. A lens dims the devices and links outside it in 3-D and 2-D without moving the layout, and the topology view and the editor follow the same stored lens.
- **Added:** [Tag for lenses](docs/generate-from-data.md#tag-for-lenses) on a CDP or LLDP diagram from data tags every device and link `l1`, adds `l2` for switches and `l3` for routers and firewalls from the reported capabilities, and turns layers on, so the lenses work in the editor and the topology view right away. It is off by default. **Refresh from data** writes those tags again and keeps tags you added. The API and MCP take `lensTags: true`, and the CLI takes `--lens-tags`.
- **Added:** A [lens or view](docs/api.md#render-a-lens-or-view) renders outside the browser. `lens` (`physical`, `switching`, `routing`, `wan`, or `everything`) and `view` (`l1`, `l2`, `l3`, `circuits`, `vlan:<id>`, `vrf:<name>`, `site:<name>`, or `subnet:<prefix>`) on `GET` and `POST /api/v1/render`, `--lens` and `--view` on `nerdgram render`, and the same arguments on the `nerdgram_render` MCP tool dim the nodes and links outside the view, draw only the lens's labels, and caption the SVG, the same as **Use current lens** in the editor. The API sends the view's name in `X-NerdGram-View`, and a lens or view the diagram has nothing tagged for is a **400** that lists the ones it has.
- **Fixed:** The diagram renderer refuses a drawn SVG that declares a DOCTYPE or an entity, and never hands one to an XML parser, so a crafted diagram cannot make the renderer expand entities. The server no longer runs the edge label padding parse, which only the browser needs. Diagrams render as before.
- **Fixed:** **Ctrl+F** in Present no longer outlines `sw-1` when the match is `sw`. Present, the editor preview, Side by side compare, link marks, and lens renders now find drawn nodes and links through one shared lookup.
- **Upgrade:** NerdGram now ships Mermaid 13, with the hand-drawn look and the ELK layout built in. Diagrams keep their colors: the app's `dark` and `default` fallbacks map to Mermaid's `classic-dark` and `classic` themes, and a theme in front matter still wins. SVG and HTML exports, and SVG and HTML renders from the API, CLI, and MCP, now draw labels as SVG text with fixed colors, and those renders no longer start Chrome. PNG and lens renders still use Chrome. A syntax error now shows Mermaid's own line, column, and message. Mermaid 13 drops `htmlLabels`, so NerdGram ignores it.
- **Changed:** Clicking a shape in the preview finds its line through Mermaid 13's own source map, so a sequence message, a class member, an ER attribute, a state transition, and an edge label jump to the exact statement. Lens dimming, trace, the inspector, Side by side compare, link marks, and hover titles mark Mermaid 13 links and labels, and `hubLayout` moves Mermaid 13 nodes, links, and link labels.
- **Changed:** Share pages and PNG and JPG exports use each Mermaid 13 theme's page color: `dark` is navy (`#13141f`), `classic-dark` is the familiar `#333333`, and `default`, `auto`, and `classic` are light. A diagram with no theme still uses `classic-dark`.
- **Changed:** The Theme, Look, and Layout menus list Mermaid 13's choices. Theme adds **Auto (light or dark)**, **Classic**, and **Classic dark**, and its empty choice reads **App default (classic dark)** in Diagram info and **App default** on the preview toolbar, where hovering a menu shows the full name of its choice. Layout lists **Layered**, **ELK**, **ELK stress**, **ELK force**, **ELK tree**, and **ELK radial**. A file that still sets `dagre` or `look: neo` keeps that value and shows it as **Layered (dagre)** or **Neo (Mermaid 12)**. The ELK options show for every ELK layout, and `rounded` is a flowchart curve. See [Upgrading to Mermaid 13](docs/upgrading.md#upgrading-to-mermaid-13).
- **Changed:** Mermaid 13 no longer applies `themeCSS`, so the Theme CSS box is gone from Diagram info and style presets. A file that sets `themeCSS`, or `look: neo`, gets a front matter warning that names the replacement, and applying a style preset removes an old `themeCSS` value.
- **Changed:** `npm install -g nerdgram1337` installs Mermaid 13 with its ELK and hand-drawn plugins, so offline `nerdgram lint` and `render` draw the same picture as the server. An SVG render from the server, the CLI, `/api/v1`, or MCP no longer starts a browser. PNG and lens renders still do.
- **Changed:** Dependabot opens one grouped pull request for `mermaid` and its `@mermaid-js` plugins, including a major version, so they move together.
- **Fixed:** Clicking a shape in the preview again goes to where the node is defined, such as its label, its ER attribute block, or its class block, not an earlier bare mention on an edge line. Mermaid 13 names a node's first mention, so this broke with the upgrade.
- **Fixed:** SVG and PDF exports paint the background over the whole drawing. A drawing that starts above or left of zero, such as one with a title or a sequence diagram, had an unpainted band where the title sits, which showed in a PDF and in drawing programs.
- **Changed:** Tests now cover every export format (SVG, PNG, transparent PNG, JPG, PDF, and HTML), the export render of each diagram kind, and the server SVG and PNG renders that the API, the CLI, and MCP use.
- **Fixed:** Find in the preview and in Present (Ctrl+F) finds every node of a flowchart by its label. A node written after another node's shape, as in `Core[Core] --> Atlanta[Atlanta]`, or at the end of a chain or an `&` group, was not found, and a node defined on the right of a link could not be found by its label.
- **Fixed:** Hub layout keeps the rank layout when the diagram has a subgraph or any node besides the hub and its leaves. The grid or rings had drawn those nodes and subgraph boxes on top of the hub, or cut them off. Import and From data offer Compact and Radial only when they would apply.
- **Fixed:** Radial rings no longer draw leaves on top of the hub or of each other, and nodes at the edge of a Compact grid or Radial rings picture are no longer cut off. Both layouts are now spaced by the size of the drawn nodes.
- **Changed:** A PNG from `/api/v1/render`, `nerdgram render`, or the `nerdgram_render` MCP tool is drawn on the diagram theme's own page color, the same as an editor export, when no `background` is given. A front matter `themeVariables.background` hex color is used too. Before this, a dark theme always got `#1b1e27` and every other theme `#ffffff`. Pass `background=#1b1e27` for the old dark page. See [PNG page color](docs/api.md#png-page-color). (#910)
- **Changed:** The syntax reference is now the whole Mermaid 13 syntax reference: 46 pages, up from 35, grouped under **Getting started**, **Diagram syntax**, and **Customization** as on mermaid.js.org. New pages include **Quickstart**, **Common Label Handling**, **Embedded Diagrams**, **JSON & YAML**, **Themes**, **Configuration**, and **Fonts**. **Sync Syntax Reference** reads the page list from the site's sidebar, so a page Mermaid adds is copied by the next sync. (#898)
- **Fixed:** **Sync Syntax Reference** and `npm run sync:reference` try a page again after a dropped connection or a server error. A page that still fails stops the sync and keeps the copy you have, instead of leaving that page out of the mirror. (#898)
- **Fixed:** The 15 shipped templates that set `theme: default` or `theme: dark` now set `classic` or `classic-dark`, so a diagram made from them keeps the look the template was written with. Mermaid 13 gave `default` and `dark` new designs. Diagrams already made from these templates are not changed. See [Upgrading to Mermaid 13](docs/upgrading.md#upgrading-to-mermaid-13) (#913).
- **Fixed:** A 3.2.10 install that shares a data folder with this release no longer resets the style presets when one uses a Mermaid 13 theme. The preset file moves to `schemaVersion` 2 after a backup, and an older install leaves it unchanged and asks to be upgraded (#916).
- **Fixed:** After the upgrade to Mermaid 13, the syntax reference no longer shows a copy synced on Mermaid 12. A synced copy is used only when it was made for the bundled Mermaid major version. Otherwise the reference page shows the bundled pages and says why (#917).
- **Fixed:** `$$…$$` math labels draw again on Mermaid 13, in the editor, exports, the server, the CLI, and MCP. Mermaid 13 moved math into a plugin, which is now bundled. The `grid` and `tidy-tree` layouts are bundled too and are in the **Layout** menu. Nothing loads from the network (#918).
- **Fixed:** A theme set in a `%%{init}%%` directive now shows in the Theme menu, and the preview, Present, HTML share, and exports use its page color. Picking another theme moves the directive into the front matter, so the change shows. The `look: neo` warning names the theme NerdGram draws, and a Mermaid 12 style preset with `look: neo` applies as that theme (#919).
- **Changed:** The rack elevation and server storage rack templates start with `block` in place of `block-beta`. Import from a `.txt` file or a paste, the Generate preview, and code completion know the Mermaid 13 diagram keywords, such as `block`, `packet`, `venn`, and `wardley`, as well as the older `-beta` names. A CSV whose first column is named `block` is still read as CSV (#920, #925).
- **Docs:** [Upgrading](docs/upgrading.md#upgrade-a-shared-data-folder) has a section for upgrading a shared data folder, and [Team use](docs/team-use.md#mode-b-several-instances-on-one-library) states that every install on a shared folder must run the same release (#927).
- **Added:** NerdGram warns when installs on one shared data folder run different releases (#928). Each running install writes `.meta/instances/<instance id>.json` with its release and **Instance name**, refreshed every minute and removed when it stops. The data folder banner, **Settings > Data folder**, and `nerdgram doctor` name each install that runs another release and say which one to upgrade. The banner checks again when the tab gets focus or another page opens, with no timer. **Who's editing** has a **Release** column, and editor locks record the release. 3.2.10 and earlier record no release and are named as an older release. A new instance name reaches the other installs as soon as it is saved. See [Upgrade a shared data folder](docs/upgrading.md#upgrade-a-shared-data-folder).

## 3.2.10 "Sextant" - 2026-12-19

- **Docs:** [Supported versions](docs/releases.md#supported-versions), the security policy, and the install guide now match what GHCR holds. No GHCR release tag has been removed so far, older tags are not supported and can be removed at any time, only the previous release's tag is kept on purpose for 30 days, and removing a tag or unpublishing an npm version happens only when the maintainer decides.
- **Docs:** [Tag syntax](docs/features.md#tag-syntax) now says what a `site:<name>` tag does. It adds a view under **View** > **Sites**, Suggest groups uses it, and the inspector shows it as a chip. It draws no label on the diagram.
- **Fixed:** In a cable map's [Export](docs/features.md#export) menu, Up and Down stopped on the first item that was turned off, such as **PNG (transparent)** and **JPG** on the schedule, so **PDF**, **Print**, **Labels**, and **Share (HTML)** could not be reached by moving down. Turned-off items are now skipped.
- **Docs:** The [linked data panel](docs/features.md#linked-data-panel) section now says what a read-only diagram shows: **Link a document**, **Unlink**, and **Write labels into file** are hidden, and the labels buttons and **Remove tags** are turned off.
- **Docs:** A picture in [How linked data fits together](docs/features.md#how-linked-data-fits-together) shows how a diagram uses a linked IP plan, cable map, and circuit inventory: tags pick the rows, typed tags share the same `%% nerdgram:tag` lines, and the five lenses pick the view and the labels. **How linked data works** at the foot of the linked data panel opens it.
- **Changed:** [Diagram tools](docs/features.md#preview-toolbar) groups its items under **View**, **Linked data**, **Navigate**, and **Assist**, with a line between groups. The Add from items show their lens color. No item is removed or renamed, and each works as before. Up and Down skip the headings.
- **Fixed:** In [Diagram tools](docs/features.md#preview-toolbar) on a read-only diagram, Up and Down stopped on the first item that was turned off, so **Links** and **Trace path** could not be reached from the keyboard. They now skip turned-off items.
- **Changed:** The layer picker's VLAN box, **Show VLAN** button, and one button per VRF, site, and subnet are now one [View](docs/features.md#lenses-and-the-layer-picker) button on the lens row. It names the view in effect and opens a searchable list of VLANs, subnets, VRFs, and sites, with plan names and how many nodes and links carry each, a **Lens view** row to go back, and **+ N more** for a long subnet list. Up, Down, Enter, and Escape work in the list. In a narrow preview, the Lens title and the label hint are hidden so the row stays on one line.
- **Added:** An [inspector](docs/features.md#inspector) in the diagram editor. With layers on, clicking a node or a link in the preview opens a panel at the right of the preview that shows its cable, VLANs, subnets, VRFs, and circuit from the linked documents, grouped by lens, each with **Open in** for the document that defines it. Its tags are chips you can remove, **Add tag** adds more, **Show in code** selects its tag line, and **Add from** opens the Add from dialogs. Edits go through the code, so they save and undo like typing. The clicked element is outlined. Escape, the close button, or a click on the empty canvas closes it.
- **Added:** [Lenses](docs/features.md#lenses-and-the-layer-picker) in the layer picker. **Physical**, **Switching**, **Routing**, **WAN**, and **Everything** each pick the view and the labels together: L1 with cable labels, L2 with VLAN labels, L3 with IP labels, circuit-tagged links with circuit labels, or the whole diagram with every label. A hint names what the preview draws, a lens with nothing tagged is disabled with the reason, and the choice is stored in this browser per diagram. The lens changes the preview only: the file, thumbnail, Present, and exports keep the full diagram and the file's labels. VLAN, VRF, site, and subnet views sit under **View** and keep the current lens's labels.
- **Changed:** The layer picker's per-kind chips, **Add from** menu, and **Labels** buttons are now one [N linked](docs/features.md#linked-data-panel) button, with ✓ when every check passes or a ⚠ count. It opens one panel with **Link a document**, a section per linked kind with its documents, checks, summary, and labels toggle, and a **Maintenance** row with **Remove tags** and **Write labels into file**. **Remove tags** moved there from the layer row.
- **Changed:** [Present](docs/features.md#what-follows-the-choice) for cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans uses a softer palette in light Appearance: a sage-gray page and off-white tables, cards, and control bar instead of bright white, with softer text that still keeps at least 7:1 contrast for body text. Dark Appearance, the editors, diagram Present, and Print are unchanged.
- **Changed:** The [Write labels into file](docs/features.md#write-labels-into-the-file) confirmation is shorter and clearer. It no longer lists each label kind or the settings it turns off. It says the file then shows the labels on its own, that the labels become plain text you edit by hand, and that Undo or Version history takes it back. What the command does is unchanged.
- **Fixed:** The [Trash](docs/features.md#sidebar-navigation) count in the sidebar, such as **Trash (3)**, now shows on every page with the sidebar, not only the dashboard: Settings, the Template gallery, each tool, the Config explorer, Diagram health, and Who's editing. From Settings and the Template gallery, **Trash** now opens the trash view, not the dashboard.
- **Fixed:** [Present](docs/features.md#leaving-and-drill-down) on a cable map, circuit inventory, change runbook, rack elevation, or IP and VLAN plan card, on the dashboard or a tool's start screen, now opens full screen at `/present/<path>`, the way a diagram does. **Exit** or **Esc** returns to the view you left, not the tool's editor. It is read-only and no longer takes the edit lock, so a teammate can still edit the document. Present inside a tool's editor is unchanged.
- **Changed:** Every [folder chooser](docs/features.md#folder-chooser) is now a collapsible tree, like **Link to diagram**: **Use template**, **Move to folder**, **Import diagrams**, the new diagram and new tool pages, **Generate from data**, and **Export as Mermaid** in a cable map. It opens with the top-level folders and the path down to the chosen folder. Chevrons open and close folders, a folder's name chooses it, and Right and Left open, close, and step in and out. **Workspace root** is always first, and refused folders stay visible with their reason.
- **Fixed:** [Present](docs/features.md#what-follows-the-choice) for cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans follows Appearance (light, dark, or match system), including a change made while Present is open. Before, it was always light. The tables, the cable pictures, and the control bar use the app theme. Diagram Present keeps its light control bar and the diagram's own theme, and Print stays black on white.
- **Changed:** [Remove tags](docs/features.md#layered-views) replaces **Clear view**, **Clear free tags**, and **Clear all layers** on the layer row. It is one menu that lists only the kinds of tag the diagram has, with counts, including cable and circuit tags, plus **Every tag**, and **Tags that keep Layers on** while the toggle is locked. It asks in the app's dialog. Each linked chip's panel can also remove that kind's tags and keep the document linked. A kind with no tags is never offered, so there is no more "Remove 0 tags" confirmation.
- **Fixed:** Unlinking the last IP plan, cable map, or circuit inventory now also removes `ipLabels`, `cableLabels`, or `circuitLabels`, so the labels turn off instead of staying on with no button left to turn them off. The Unlink confirmation says so.
- **Changed:** The layer picker shows linked IP plans, cable maps, and circuit inventories on one compact [Linked](docs/features.md#link-a-diagram-to-an-ip-plan) row instead of a line per kind and a block of checks. Each kind is a chip that names the document or counts several, with a ⚠ badge for checks. A chip opens a panel with Open, Unlink, Remove link, the checks and their actions, and Add from. **Add from** covers the kinds with nothing linked, and the IP, Cable, and Circuit label buttons stay on the row.
- **Added:** [Hosts](docs/features.md#hosts) in IP and VLAN plans, an IPAM-lite table with one row per planned address: address, VRF, hostname, device, interface, role, status, MAC address, and notes. Each host shows the subnet that holds it, **Add host** fills in the next free address in that subnet, and the checks name duplicate addresses in a VRF, addresses outside every subnet, network and broadcast addresses, addresses inside a DHCP scope, a wrong gateway role, and bad MAC addresses. Overview and the Subnets grid show host counts and free addresses per subnet. The Hosts table is in CSV import and export, PDF, Print, Present, and Compare. NerdGram does not ping, scan, or resolve anything.
- **Added:** IP and VLAN plans link [rack elevations](docs/features.md#hosts). Host device names are checked against the linked racks and suggested from them, each host gets **Open rack**, and **Add from rack devices** adds the devices' management addresses as hosts. Renaming or moving a linked rack elevation updates the plans that link it. A plan with no hosts and no rack links is saved exactly as before.
- **Added:** [Hover details](docs/features.md#hover-details-for-tagged-nodes-and-links) for tagged nodes and links. In the preview and Present, hovering a node, link, or link label shows what the linked IP plans, cable maps, and circuit inventories say about each VLAN, subnet, cable, and circuit tag, or that no linked document defines it. SVG exports keep the text as `<title>` elements. The file does not change.
- **Added:** [Write labels into the file](docs/features.md#write-labels-into-the-file) for a `.mmd` file shared outside NerdGram. **Diagram tools → Write labels into file** writes the IP, cable, and circuit labels into the text and turns the label settings off, after a confirmation, and Undo puts it back. **Export → Mermaid with labels (.mmd)** downloads a copy. `GET /api/v1/diagrams/content?labels=bake`, `nerdgram get --bake-labels`, and `nerdgram_get` with `bakeLabels` return the same text without changing the file.
- **Added:** [Config snippets](docs/features.md#config-snippets) in IP and VLAN plans write VLAN, SVI or IRB, and DHCP relay config for Cisco IOS / IOS XE, Arista EOS, or Juniper Junos, with a vendor choice, a VRF filter, section choices, and Copy, Download, and Print. No secret is written: unknown values, such as a route distinguisher or a missing relay target, are `CHANGE_ME`. Skipped rows are listed as notes. The same text is `GET /api/v1/ipplans/config` and the read-only MCP tool `nerdgram_ipplan_config`.
- **Added:** A [Block usage map](docs/features.md#block-usage-map) on the IP plan Overview. **Map** draws each address block as up to 256 cells, used (colored by purpose), partly used, or free, with the percent used, the number of free ranges, the largest free prefix, a **Fragmented** badge, and the free ranges as CIDR. A used cell opens its subnet, and a free cell opens **Next free subnet** for that block. Present and Print show the map when **Map** is chosen.
- **Added:** [Next free subnet](docs/features.md#next-free-subnet) in IP and VLAN plans finds the lowest free prefixes of a size, or for a number of hosts, inside an allocation or another block in one VRF, and adds them as Planned rows. Every subnet in that VRF counts as taken, so it keeps the overlap protection. The same search is `GET /api/v1/ipplans/next-free` and the read-only MCP tool `nerdgram_ipplan_next_free`.
- **Added:** [Add from cable map](docs/features.md#link-a-diagram-to-a-cable-map) tags diagram links with Cable IDs from a cable map in the library. With **Cable labels** on, each tagged link shows its Cable ID, media, and length from the map, such as `B1-02-R3-P1-12 · OS2 · 30 m`. The diagram links the map in `nerdgram.cableMaps`, and the layer picker gets a **Cable map:** line with **Unlink**, the labels toggle, and checks for a missing map or an unknown Cable ID.
- **Added:** [Add from circuit inventory](docs/features.md#link-a-diagram-to-a-circuit-inventory) tags WAN links with circuit IDs. With **Circuit labels** on, each tagged link shows the carrier, bandwidth, and circuit ID, with `⚠ ends` when the term ends within 90 days, `⚠ ended` when it has passed, and `⚠ not in inventory` for an unknown ID. The layer picker lists the same warnings.
- **Added:** IP, cable, and circuit labels combine on one link. All three draw in the preview, exports, Present, thumbnails, and API and MCP renders, and none of them go into the file. Renaming or moving a cable map or circuit inventory updates the diagrams that link it.
- **Added:** [IP labels](docs/features.md#ip-labels) show a diagram's tagged VLANs and subnets as text on its nodes and links. Turn them on with **IP labels** in the layer picker or in **Add from IP plan**. VLANs that both ends of a link carry, and point-to-point subnets such as a /31, go on the link, and each node keeps the rest. VLANs become ranges, and plan names and VRFs are optional. The labels come from the tags and the linked plans each time the diagram renders, in the preview, exports, Present, thumbnails, and API and MCP renders, so they follow plan changes and never go into the file. **Add from IP plan** can also tag the links between the chosen nodes.
- **Changed:** The [Syntax reference](docs/features.md#syntax-reference) tab shows only the Syntax Reference Library. The workspace sidebar and its library drawer are gone from that tab, and the NerdGram1337 name in its header is no longer a link, so the tab can stay open beside the editor without turning into a second dashboard.
- **Changed:** Action labels no longer end in a typed "…". **Generate from data**, **Move to folder** (was **Move to…** and **Move…**), **Tag**, and **Replace across diagrams** keep their full names. The dashboard's **Replace across…** and the find panel's **Replace in all diagrams…** now share the command palette's name. Dropdown prompts read **Move to folder**, **Choose an action**, and **Custom**. Progress text such as **Loading…** and **Saving…** keeps its ellipsis.
- **Added:** [IP and VLAN plans](docs/features.md#ip-and-vlan-plans), a new tool. A `.ipplan.json` plan lists subnets and VLANs with VRFs, gateways, DHCP scopes, reserved ranges, and the address blocks they come from. It works out masks and usable ranges for IPv4 and IPv6, checks the plan as you type, and shows block use by VRF. It has the same dashboard section, start screen, folders, tags, search, trash, history, locks, Present, templates, CSV import, and CSV, JSON, PDF, Print, and Share export as the other tools.
- **Added:** Overlap protection for IP plans. Two subnets that overlap in one VRF need an approval with a note. An allowed overlap keeps a different background, border, and badge, and the server refuses a plan with an overlap nobody allowed.
- **Added:** [Add from IP plan](docs/features.md#link-a-diagram-to-an-ip-plan) in Diagram tools and the layer picker. A two-step dialog picks a plan, then its VLANs and subnets and the nodes and links to tag. The diagram links the plan in `nerdgram.ipPlans`, and layered views gain `subnet:` tags, subnet views, and plan names.
- **Added:** **Where used** in each IP plan lists the diagrams and elements that carry its VLANs and subnets. Changing a used VLAN ID or prefix offers to update those diagrams, and renaming a plan keeps diagram links working.
- **Added:** [Unlink](docs/features.md#link-a-diagram-to-an-ip-plan) an IP and VLAN plan from a diagram. **Unlink** sits after each plan on the layer picker's **IP plan:** line and on each linked plan in **Add from IP plan**. After a confirmation, it removes the plan link and every VLAN and subnet tag value from that plan. Layers stay on, and so do values another linked plan also defines.
- **Added:** [Tool documents](docs/api.md#tool-documents) in `/api/v1`. Cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans each get list, read, create (blank or from a template), save with conflict checks, trash, check, CSV export, CSV import, and template routes, plus cable trace, rack elevation SVG, and IP plan Where used and retag. Rename, move, duplicate, history, and baselines already work for these files through the existing routes.
- **Added:** 12 [MCP tools for tool documents](docs/mcp.md#tool-documents), such as `nerdgram_documents`, `nerdgram_document_get`, `nerdgram_document_put`, `nerdgram_document_import`, `nerdgram_rack_elevation`, and `nerdgram_cable_trace`. They work on `/mcp` and on `nerdgram mcp`.
- **Fixed:** The OpenAPI document lists every field the generate and refresh routes already accept: `description`, `edgesFormat`, `edgesMapping`, `dataName`, `sourceFile`, `edgesFile`, `split`, `acceptProposal`, and `childName` on generate, and `diagramText` and `edgesText` on refresh. `shape`, `mapping`, and `grouping` now have descriptions.
- **Docs:** [MCP server](docs/mcp.md#tools) has an arguments and results table for every diagram tool, notes that `nerdgram_lint` with no arguments checks the workspace, and says how to undo a replace. [Automation API](docs/api.md#endpoints) lists the export, convert, generate, refresh, and replace fields it left out, documents generate split, says the rename, move, duplicate, trash, and history routes also take tool documents, and drops a stale note that a diagram `DELETE` needs a JSON body.
- **Fixed:** **Link to diagram** and **Add from IP plan** leave the standard dialog gap above their buttons. Before, the buttons touched the list above them.
- **Changed:** [Link to diagram](docs/features.md#link-to-diagram) has the same dialog header and close button as the other dialogs, and its diagram tree looks like the folder list in **Use template**: rounded rows, folder icons, a highlighted pick, and **This diagram** on the current file. The **Diagram tools** menu is as wide as its longest item, and **Add from IP plan** and **Link to diagram** no longer end in an ellipsis, in the menu, the dialog title, the layer picker, and the command palette.
- **Changed:** The tool start screens and tool tables now use the dashboard's [page controls](docs/features.md#dashboard). Cable map, circuit inventory, change runbook, rack elevation, and IP plan start screens page each tag section at 20. The cable schedule, circuit, step, rack, IP plan, fiber strand, and splice tables page at 50 rows, with **20**, **50**, **100**, and **All**. Adding, duplicating, or moving a row opens its page. Paste, Fill down, Copy, and selection still cover every row the filter keeps.

## 3.2.5 "Sextant" - 2026-12-17

Milestone release. The code names are Latitude for 3.1.0 through 3.1.4, Longitude for 3.1.5 and later 3.1 patches, Equator for 3.2.0 through 3.2.4, and Sextant for 3.2.5 and later 3.2 patches. 3.0.y stays Horizon. This release ships four roadmap milestones at once: 3.1.0 Latitude (circuit inventory), 3.1.5 Longitude (change runbooks), 3.2.0 Equator (rack elevations), and 3.2.5 Sextant (fiber strands and splices in cable maps). There was no separate 3.1.0, 3.1.5, or 3.2.0 release. Their notes are in the 3.2.0, 3.1.5, and 3.1.0 sections of [CHANGELOG.md](https://github.com/NetworkNerd1337/NerdGram1337/blob/v3.2.5/CHANGELOG.md), and every one of those changes is part of this release:

- **3.1.0 Latitude:** Circuit inventory, a new tool for carrier circuits, with circuit templates.
- **3.1.5 Longitude:** Change runbooks for CAB review, a circuit export column picker, escalating a diagram comparison to a runbook, and form fields that are easier to see in light and dark.
- **3.2.0 Equator:** Rack elevations with devices, PDUs, A and B power, and an elevation drawing.
- **3.2.5 Sextant:** Fiber strands and splices in cable maps, below.

Changes in 3.2.5:

- **Added:** Fiber strands and splices in Cable maps. The cable editor has two new tabs, and both are stored in the same `.cablemap.json` file. **Fiber strands** shows each fiber cable's buffer tubes and strands in TIA-598 colors, with tracers past 12 strands, numbered strands, and marks for lit, reserved, spare, damaged, and circuit-assigned strands. Each cable has a fiber type, connector, strand count up to 288, strands per tube, construction, jacket, length, A end, Z end, and notes, and each strand has a status, circuit, service, A end, Z end, wavelength, loss, and notes, with **Bulk edit** and the schedule rows and splices that use it. **Splices** records splice points (closures, panels, pedestals, and vaults) with their location, trays, and status, and a strand-to-strand splice table with tray, slot, both strand colors, type, loss, and date. **Splice straight through** joins a range of strands, and a splice diagram draws each cable pair. **Trace** follows a strand through every splice from A end to Z end with the total loss. Warnings name unknown cables and splice points, strands past a cable's count, and strands spliced too often. Export on these tabs offers a strand or splice report as CSV, the picture as SVG, PNG, transparent PNG, and JPG, and a PDF and Print with a page per cable or splice point and then the report. Share, Present, library search, and History include the fiber details. A map without fiber data is unchanged (#787, #788).
- **Fixed:** The client lockfile no longer installs a nested KaTeX 0.16.47 under Markmap (GHSA-238p-pmpm-9mq7, low). An npm override puts every KaTeX copy on 0.18.10, the version Mermaid already uses. The app does not load Markmap's math plugin, so the built client and math in Mermaid diagrams are unchanged (#785).

## 3.2.0 "Equator" - 2026-12-17

Milestone 3.2.0 Equator. It was not published on its own. It ships in 3.2.5 Sextant, the release where these changes first reach npm, GHCR, and a GitHub Release.

- **Added:** Rack elevation. It is a new tool under Tools for the racks in a room. A rack elevation has a **Site** tab (site, building, floor, room, cage, tenant, contacts, and defaults), and **Racks**, **Devices**, and **Power** grids: racks with row, height, U numbering, role, status, max weight, and power budget; devices at their rack unit with height, front or rear face, full depth, role, model, serial, asset tag, status, weight, typical and max power, and the PDU and outlet for each power supply; and PDUs with A, B, or single feed, mounting, voltage, amps, phase, and outlets. The **Elevation** tab draws each row as you would see it standing in the aisle, front from the cold aisle or rear from the hot aisle, with rails, a number on every rack unit, each device at its units colored by role, A and B PDU strips, and the units, power by feed, and weight under each rack. **Space and power by rack** totals each rack and shows each feed on failover with PDUs planned to 80%. Warnings name overlapping devices, devices past the top of a rack, reused outlets, and racks over their power budget or weight. Each elevation is a `.racks.json` file in the library, with the same dashboard section, cards, search, tags, folders, drag and drop, rename, move, duplicate, trash, history, locks, Present, and templates as the other tools. Export offers SVG, PNG, transparent PNG, and JPG of the elevation, a PDF and Print with one row per page and then the tables, CSV, JSON, and Share (HTML). **Import CSV** reads a device table or a whole exported elevation. The Template gallery has a **Rack elevations** section with five starters (#782, #783).

## 3.1.5 "Longitude" - 2026-12-17

Milestone 3.1.5 Longitude. It was not published on its own. It ships in 3.2.5 Sextant, the release where these changes first reach npm, GHCR, and a GitHub Release.

- **Fixed:** Form fields are easier to see and match across the app in light and dark. Text boxes, drop-down lists, and text areas have a border with at least 3:1 contrast (#778), and placeholder text meets 4.5:1 (#777). The Diagram health filters, the Style preset list, the Config explorer **Platform** list, and the **Choose File** upload buttons use the app's field and button styles instead of the browser's, and **Platform** has space between its label and list (#776). The editor preview toolbar no longer pushes **Theme** past the left edge of the pane at 1280 and 1366 pixels (#775). Settings card summaries use the body font instead of the display font (#779). The **Generate a diagram from data** title is no longer cut short; the header buttons wrap under it when they do not fit (#780).
- **Added:** A diagram comparison in Version history can become a change runbook. **Escalate to change runbook** sits in the compare footer for Mermaid diagrams when the two versions differ. It opens the standard **New change runbook** dialog with a file name and folder picker, starting in the diagram's folder. The new runbook has the short description, description, configuration items, in scope, implementation plan (with the changed text lines), and backout plan filled in from the difference, plus an implementation step per change, a validation step, and a rollback step. The rest is left for you. The diagram is not changed (#773).
- **Added:** Circuit inventory export asks which columns to include. CSV, PDF, Print, and Share (HTML) open an **Export columns** dialog with a side-by-side picker: **Available columns** and **Columns to export**, with **>**, **>>**, **<**, and **<<** between them, double-click and keyboard moves, **Move up** and **Move down** for the order, and **Reset to suggested**. It opens with the common columns chosen (Circuit ID, Carrier, Service type, Bandwidth, Status, A and Z site, Contract end, and Monthly cost), and the export stays off until at least one column is chosen. JSON still exports the whole inventory (#771).
- **Fixed:** Change runbook PDF, CSV, and Print exports include the whole runbook. The PDF and the printout start with the change record, grouped, with long plans in full, and the steps start on a new page. Print no longer prints only the open tab. CSV is one `-runbook.csv` file with a Change record section and then the steps, and **Import CSV** reads it back, record and steps, as well as a plain step table (#770).
- **Added:** Change runbook. It is a new tool under Tools for method of procedure (MOP) documents. A runbook has a **Change record** tab with the fields an ITSM change request asks for (change number, type, state, priority, risk and impact, people and CAB approvers, CAB date and planned window, scope, justification, implementation, test, backout, and communication plans, rollback trigger, and closure), and a **Steps** tab with numbered steps by phase (pre-check, implementation, validation, rollback, communication, post-implementation), each with details or commands, target, owner, expected result, duration, status, and actual result. Each runbook is a `.runbook.json` file in the library, with the same dashboard section, cards, search, tags, folders, drag and drop, rename, move, duplicate, trash, history, locks, Present, and templates as cable maps and circuit inventories. The grid adds **Move up** and **Move down**, and warns about a missing change number, a high risk change with no backout plan, and a runbook with no rollback or validation steps. **Import CSV** reads a step table, and Export offers Markdown (MOP), CSV, JSON, PDF, Print, and Share (HTML). The Template gallery has a **Change runbooks** section with five starters (#767).

## 3.1.0 "Latitude" - 2026-12-17

Milestone 3.1.0 Latitude. It was not published on its own. It ships in 3.2.5 Sextant, the release where these changes first reach npm, GHCR, and a GitHub Release.

- **Fixed:** The Version history compare view for diagrams, cable maps, and circuit inventories no longer crowds its buttons. Merged, Side by side, and Text have space between them. The export buttons, **Back to history**, and **Close** sit in one footer row under a divider. That footer stays at the bottom of the dialog while the comparison scrolls, so **Back to history** is no longer cut off (#765).
- **Added:** Circuit inventory templates. The Template gallery has a **Circuit inventories** section with five starters (branch internet, dual-carrier data center, MPLS hub and spokes, SD-WAN underlay, and voice trunks), and **Use template** creates a new `.circuits.json` file from one. **More** → **Create as template** in the circuit editor saves the inventory to **User created**, where it can be used, renamed, or deleted. The command palette lists each circuit template (#764).
- **Changed:** The circuit inventory editor's back button reads **Back to circuit inventory**, to match the Tools entry (#764).
- **Added:** Circuit inventory. It is a new tool under Tools for carrier circuits: circuit ID, carrier, account, service type, bandwidth, status, A and Z sites, demarcs, devices and ports, handoff, VLAN, contract term and dates, monthly cost, support contacts, and notes. Each inventory is a `.circuits.json` file in the library, with the same dashboard section, cards, search, tags, folders, drag and drop, rename, move, duplicate, trash, history, locks, Present, and export as cable maps. The grid warns about duplicate circuit IDs, bad dates, and contracts that end within 90 days. **Import CSV** reads a spreadsheet export, and Export offers CSV, JSON, PDF, Print, and Share (HTML).
- **Docs:** A release, a merge, a tag, or an npm deprecation is allowed only when the maintainer asks for that action in the current task. The releases guide describes the annotated tag and how to deprecate the previous npm version (#760).
- **Docs:** AGENTS.md is a harness-neutral guide for any coding agent, with a short start path, current checks, and the library-first rule for new tools. CLAUDE.md only points at it (#760).
- **Fixed:** The cable map start screen leaves a gap between Expand all / Collapse all and the empty-state box (#758).
- **Docs:** The roadmap lists milestones, not every patch. Patch notes stay in this changelog. Supported versions, deprecation dates, and code names stay in the releases guide (#752).
- **Docs:** The roadmap plans 3.1.0 Latitude as carrier circuit inventory, 3.1.5 Longitude as change runbooks, and 3.2.0 Equator as rack elevations (#754).
- **Docs:** The roadmap plans 3.2.5 Sextant as fiber strands and splices inside Cable maps, not as a separate tool. 3.1.0 through 3.2.0 store their documents in the existing library, next to diagrams and cable maps (#756).

## 3.0.5 "Horizon" - 2026-12-16

- The cable map editor tag field stays a compact width, with Add beside it, and shrinks on a narrow window (#749).

## 3.0.4 "Horizon" - 2026-12-15

- The cable map rename dialog uses the same title, file name field, and button order as a diagram rename. The Move dialog on the cable start screen does not mention dragging. An empty library names Generate from data, Start a cable schedule, and templates, and the tag row says **No tags in this folder**. The cable editor command is **Present cable map** (#731, #732, #734, #737).
- The cable map start screen says it is loading instead of showing an empty library, and a load or action error is a dismissible banner. Rename, move, and trash show a toast with Undo (#728, #729, #730).
- **Names only** limits cable map search to the file name and path. The cable search field matches the tag filter. Diagram health shows its count on the cable start screen, Config explorer, and Who's editing (#735, #736, #739).
- A cable map card on the cable start screen can be dropped on a folder in the left pane, including Root. That uses the same move as **Move to…**, with the same toast and Undo. A name already in that folder is left where it is, and the red banner says to use **Move to…** to keep both. Dropping a card on its current folder does nothing (#744).
- Releasing a cable map card on a folder that already has that name shows the red banner. The browser does not complete that drop, so the message is shown when the drag ends. Releasing the card outside a folder shows nothing (#746).
- Cable map Generate from data uses one heading, then the intro, then the step trail, and a dismissible note. Cable map previews on the dashboard, the cable start screen, and Recent already follow the light and dark theme. Bookmarks show a themed icon rather than the preview. Print and the shared HTML export stay paper-white (#733, #738).

## 3.0.3 "Horizon" - 2026-12-15

- The iTop and TeemIP translator reads TeemIP interface speed, management IP, and OS family, and the guide has a copy-paste export recipe (#725, #588).

## 3.0.2 "Horizon" - 2026-12-15

- The cable map editor header says **Back to cable maps** and returns to the cable map start screen. A map at the workspace root uses that same link on the logo. Editing a template still says **Back to gallery**.
- An empty Diagrams section says to create one, import a .mmd file, paste Mermaid markdown, or browse templates. **templates** opens the template gallery.
- **Security:** The client and the server pin `css-what` to 8.1.0 with an npm override. Nested KaTeX stays on 0.16.47, because 0.18 changes the math class names that Markmap and Markdown still style as 0.16.
- **Security:** `/mcp` is rate limited per client address and token. A cable export, and the other user-supplied paths and URLs that stripped a trailing slash with a regex, now trim those slashes in linear time.

## 3.0.1 "Horizon" - 2026-12-15

- The Cable map start screen puts Grid and List on the right of the search row, with space between that row and the maps. In an empty library, **templates** is a link to the Cable maps section of the gallery.
- The Cable map start screen uses the same Auto-refresh setting as the dashboard, the same Filter by tag row, and collapsible tag sections with Expand all and Collapse all. A map with several tags is listed in each section. Maps with no tags are in Untagged, last.
- **Upload a file** on From data, and on cable map Generate from data, lists the extensions for the source you picked. The file chooser accepts those same types. Auto-detect lists every built-in type. A translator uses its metadata, or `.txt` when it does not declare any.

## 3.0.0 "Horizon" - 2026-12-13

### Breaking changes

**CLI exit codes and flags.** Scripts that passed unknown flags, or that treated an empty list as "folder missing", need to handle exit 2 and 404.

- Unknown CLI flags, including `--flag=value`, and extra positional arguments exit 2.
- `-q` and `--quiet` are flags. They are not folder names.
- `--json` sets `ok` to true only when the process exits 0. `status` is a number or null. `code` is included when one is known.
- `nerdgram list` and `nerdgram export` of a missing folder, and the matching HTTP routes, are not-found. A file path used as a folder is 400 and the message has no filesystem path. History of a missing diagram is 404.

**API error body and versioning.** JSON clients that branched on `status: "error"` should branch on `status === null`. `ok: true` on a lint or doctor failure is no longer returned.

- `/api` errors are JSON with `error` and `code`, including unknown paths, 415, and 500. A 500 message has no filesystem path.
- `Accept-Version` other than `1` is rejected. Responses send `X-API-Version: 1`.
- History diff `to` defaults to `current` when it is omitted.
- `DELETE /api/v1/diagrams?path=` needs no JSON body.
- Lint reports an error when no Mermaid diagram type is detected, and a warning when the file is empty. Create and put refuse both.
- `GET /api/v1/whoami` returns the token scope. `nerdgram mcp` uses it instead of a write probe.

**MCP.**

- `nerdgram_replace_preview` is a read tool.
- MCP tool errors include `code`, `errors`, and `lock`, and a read token that calls a write tool gets `forbidden`. Malformed MCP params are JSON-RPC `-32602`. A missing diagram resource is `-32002`.
- MCP sessions expire after 30 idle minutes and stop at 32 open sessions. Revoking a token closes its sessions. `resources/list` is paged, and the server sends `notifications/resources/list_changed`.
- MCP prompts reject a path with a control character. `data` and `localDevice` match the tools. `text` and `local_device` stay as aliases. A read token does not see the LLDP prompt.

**schemaVersion.** Existing diagram files and schemaVersion 1 data keep loading. NerdGram backs up a `.meta` file before it migrates that file.

- Settings JSON gains `schemaVersion`. A newer `schemaVersion` is left untouched. Network JSON version errors name a missing value, a bad type, or a newer file.

### Also in this milestone

- Concurrent saves and baselines on one diagram keep every revision the server acknowledged. A lock still blocks save, rename, move, trash, and restore. Saving, naming, renaming, and removing a baseline still works while another client holds the lock.
- Optional `limit` and `cursor` page `/api/v1` list results. Omitting them returns the full list. Unnamed history and the baseline cap both default to 100 for diagrams and cable maps. The History dialog shows 5 revisions per page, with 5, 10, 20, and All.
- The sidebar folder tree starts with Root, the library top level. It stays expanded. Dropping a diagram, cable map, or folder on it moves that item to the top level. A folder named Root is unchanged.
- The Recent dialog keeps a gap between the empty-state box and Clear all and Close.
- The History dialog scrolls the revision list to the top on each page, shows all 5 revisions without an inner scroll at desktop size, keeps keyboard focus inside the dialog, and fits the pager on one row on a narrow screen. Docs and help say the revision limit is 100.
- The Recent dialog uses that same pager: 5 per page, with 5, 10, 20, and All. The filter pages the matches and returns to the first page.
- Trash uses that pager, plus sort, a name and type filter, and bulk restore and permanent delete. A deleted folder reports how many diagrams and cable maps it holds. Each row shows how long ago it was deleted, and a note when the original folder is gone.
- Trash and Recent page changes scroll the window or the dialog so the top of the list is visible. Bulk restore continues after a path is taken. Cancel skips that item, a message gives the counts, and the skipped items stay selected. Recent keeps the last 100 opened diagrams and cable maps. A destructive confirm focuses Cancel.
- Recent, History, and the Bookmarks pop-up share one empty-state box and the same gap above the footer. The Bookmarks pop-up uses that box when it has no bookmarks and no folders. An empty Bookmarks list still accepts a drop.
- The Bookmarks pop-up empty box lines up with Recent and History. A new or renamed bookmark folder cannot repeat a sibling's name. Move… shows the folder path. An empty list shows one drop highlight. Up and Down close the Actions menu and return to that row's Actions button.
- On a narrow window the page comes first. Library in the top bar opens the sidebar and folder tree, closed until you ask for it. Choosing a folder, Escape, a tap outside, or × closes it. A wide window keeps the sidebar beside the page.
- The dashboard remembers Grid or List in this browser. A missing or invalid choice starts on Grid. The choice stays across folders, Trash, and a reload.
- The dashboard pages Folders, Diagrams, and Cable maps, and search pages Diagrams and Cable maps. Each section has its own pager. The size starts at 20, with 20, 50, 100, and All, remembered in this browser. Search can reach every match. The browser search route accepts optional limit and cursor. /api/v1, the CLI, and MCP search stay as they are.
- A page change leaves the section heading below the sticky bar on a narrow window, and a little below the top of the window on a wide one. The same offset is used wherever a pager scrolls the window. A size other than 20 keeps the size control when the section fits on one page. The page status is announced as the page number.
- `GET /api/v1/search`, `nerdgram search`, and `nerdgram_search` page every match when `limit` or `cursor` is set. `total` is then the full match count, and `nextCursor` is null only on the last page. Omit both and the response stays the capped list of at most 40 hits. `nerdgram search --all` follows `nextCursor` until every match is returned.
- Dragging a diagram, cable map, or folder on the dashboard scrolls the window when the pointer is near the top or bottom. The speed increases toward the edge, and the top edge sits below the sticky bar. The sidebar tree scrolls the same way when it is taller than its box. Scrolling stops when the pointer leaves the edge, the drag ends, Escape is pressed, or the page cannot scroll further. Reduced motion uses one slower speed. Bookmark dragging is unchanged.
- **Fixed:** Version history for a diagram and a cable map leaves the same gap between the pager and Close that Recent uses, with or without the page buttons. The pager sits in the shared dialog footer. Compare, the empty history box, Trash, and the dashboard pagers stay as they are.
- A cable map can be shared as one offline HTML file. **Share** is on dashboard cards and list rows, including search results, and **Share (HTML)** is in the cable map editor's Export menu. The file has the map name, the grid and rack pictures, and the schedule table. Diagram share files stay as they are.
- **Fixed:** Version history Compare keeps **Close** in the dialog footer for diagrams and cable maps. Close leaves the dialog. **Back to history** still returns to the list. Escape is unchanged.
- The dashboard can select folders, diagrams, and cable maps and move, tag, or trash them together. **Select**, Ctrl or Cmd-click, and Shift-click choose items. **Select all** covers a section, including other pages. The bar shows the count and a ×. A locked item does not stop the rest. Each result keeps the path and the tags or destination so it can be undone later.
- A dashboard toast offers **Undo** after trash, move, rename, and a bulk move, tag, or trash. It lasts about 8 seconds, pauses on hover and focus, stacks up to 3, and has a ×. Ctrl+Z undoes the newest toast when focus is not in a text field. Undo does not overwrite a name that is taken, a locked or edited item, or an item that has left the trash.
- **Fixed:** Cable map rows in dashboard List view no longer show a preview thumbnail. They match diagram rows. Grid cards still show the preview.
- **Fixed:** The tag field stages the text you typed when you press Enter, including when the pointer is over a suggestion. In bulk Tag, suggestions sit under the field instead of covering **Will add:** or **Will remove:**. Remove lists the tags on the selected items.
- Folder, diagram, and cable map cards and list rows show an accent ring on hover and when focus is inside the item. The ring stays inside the edge, so a selected outline and a warning or error border remain visible. A drop target keeps its own outline. Reduced motion skips the card lift.
- **Fixed:** The grid hover ring on a diagram or cable map card is drawn above the thumbnail, so all four sides show. Clicks still reach the thumbnail, the checkbox, and the buttons. Folder cards and list rows are unchanged.
- The template gallery Network section adds a dual-datacenter hub-and-spoke with a labeled DCI, a datacenter east-west breakout, a three-tier campus, a collapsed-core branch, an enterprise SD-WAN overlay, dual-ISP BGP, and an out-of-band management network. Names, addresses, and ASNs are synthetic.
- The Azure, AWS, and GCP hub templates are in Internet and Cloud, after the cloud VPC template.
- The template gallery adds a physical security system and an IT and OT segmentation map (Security), an electric cooperative SCADA network, a water treatment plant, and an oil refinery (OT and Industrial), and radial planning maps for a project, a network refresh, and an incident postmortem (Operations and Planning). Names and addresses are synthetic.
- **Fixed:** Changing pages in Recent or History no longer scrolls the dashboard behind the dialog, including the first change when the list is not overflowing. Dashboard and Trash paging still bring the list top into view.

## 2.7.19 "Chronometer" - 2026-12-12

- **Changed:** Preview Theme, Look, and Layout selectors fit their longest choice (#618).
- **Changed:** Dashboard Folders, Diagrams, and Cable maps fold with a count at every folder depth. Expand all and Collapse all use that same setting (#619).
- **Changed:** Cable map header buttons sit on the right. Config explorer, Diagram health, and Trash include Back to dashboard. Page headings share one size (#620).
- **Changed:** Dashboard tag chips list only the tags in the folder being viewed. A selected tag that the next folder does not use is cleared (#621).
- **Added:** A translator reads a saved iTop or TeemIP `core/get` export (#588). Requested by @Hipska.
- **Changed:** Page headings, dialogs, empty states, and editor toolbars use one set of sizes and theme colors. Diagram health counts and the last-checked time follow the same wording as the rest of the app (#624).
- **Fixed:** Dialog titles and their close button share one header row, with space before the first field (#626).
- **Fixed:** The Commands palette keeps the round close button visible, with the same padding as the other dialogs (#628).
- **Changed:** Settings, the Template gallery, and Syntax reference keep the library sidebar. Editors, Present, Paste, Generate, New cable map, and the topology view stay full screen (#629).
- **Changed:** The topology view puts About, Docs, Support, Commands, and Back to diagram on the right (#630).
- **Changed:** Config explorer keeps the map in the viewport. The Configuration pane scrolls on its own, and the divider remembers its width (#631).

## 2.7.18 "Chronometer" - 2026-12-12

- **Changed:** Version history names the summary Change Summary and copies those lines. Cable map history adds a Merged comparison next to Side by side and Text (#613).
- **Changed:** In the Bookmarks dialog, a folder name is a chip with a folder icon, and diagram and cable map rows show a type icon (#614).
- **Changed:** A dashboard warning clears on the next auto-refresh tick, a new message replaces the previous one, and every top message has a close button (#615).

## 2.7.17 "Chronometer" - 2026-12-11

- **Fixed:** The Bookmarks dialog lists folders, diagrams, and New folder under its own heading, without a second Bookmarks collapse. Manage stays clear of Actions and Close (#609).

## 2.7.16 "Chronometer" - 2026-12-11

- **Fixed:** In the Bookmarks dialog, New folder is a normal button, and the Actions menu opens above the dialog so its items can be used (#606).

## 2.7.15 "Chronometer" - 2026-12-11

- **Fixed:** Recent shows Clear all, then Close. Close is the default action, so Enter in the filter does not clear history. Bookmarks still has a single Close (#599).
- **Fixed:** Template gallery categories use the same text links as Settings. A link opens that section, highlights it, and leaves the other sections as they were. Cable map templates no longer offer a style preset (#600).
- **Fixed:** Settings uses worded Expand all and Collapse all buttons. The page description sits under the header, so the NerdGram1337 name stays intact. The syntax reference and docs headers do the same (#601).
- **Fixed:** Dialogs stay on screen when the window is shorter than full screen. A tall dialog scrolls inside itself.
- **Changed:** The server now typechecks with TypeScript 7.0.2. The client was already on 7.0.2. Compiler options and strictness are unchanged.
- **Changed:** Server `@redocly/cli` is 2.88.0. Dependabot ignores major updates of `@types/node` in the client and server, so server types stay on Node 22, the minimum supported runtime. Minor and patch updates still open.
- **Changed:** The server now uses Puppeteer 26 for diagram SVG and PNG rendering. Chrome for Testing is 158. Launch, the headless shell, and the browser cache path are unchanged.
- **Changed:** The server now runs Express 5.3. The client page fallback uses the Express 5 catch-all route and is limited to 600 requests a minute per address. `express-rate-limit` is declared directly because that fallback imports it; it was already installed transitively. API routes and static files are unchanged.
- **Fixed:** Recent dialog thumbnails match the dashboard cards, including each cable map's own preview. Each recent item can be removed on its own. Clear all, or removing the last item, closes the dialog (#584, #585, #586).
- **Fixed:** Creating or renaming a bookmark folder in the Bookmarks dialog no longer reloads the page. Bookmark commands are themed buttons, and the dialog stays above the dashboard (#587).

## 2.7.14 "Chronometer" - 2026-12-11

- **Changed:** Server dependencies were updated: Mermaid 12.4.1 to match the client, isomorphic-git, Redocly CLI, and vitest.
- **Changed:** Node.js 22 or newer is now required. Node 20 is end of life. CI tests Node 22 and Node 24. The Docker image runs Node 24. GitHub Actions moved off the deprecated Node 20 runtime (#374, #578).
- **Added:** **Recent** dialog now shows entries in a responsive grid with real thumbnails — Mermaid render for diagrams and cable map preview for `.cablemap.json` items — with pending/empty/failed states and retry, plus per-item type badges (#574).

## 2.7.13 "Chronometer" - 2026-12-10

- **Added:** New cable maps write `.cablemap.json` to disk right away — a name and folder dialog opens first, then the file is created and the editor opens on it (#549).
- **Removed:** The cable editor **Save** button, the "Not saved yet" hint, and the `sessionStorage` draft path (`cableDraft.ts`); autosave starts from the first edit (#549).
- **Changed:** **Use template** on a cable map opens `/tools/cables/new` and writes the file immediately after you confirm the name and folder, instead of opening an unsaved draft (#549).
- **Added:** History, Bookmark, Move to trash, and all exports are available immediately on a new cable map (#549).
- **Removed:** **Starter templates** and **Browse cable map templates** are removed from the cable maps start page (`/tools/cables`); cable map templates open from **Template gallery** instead (#560).
- **Added:** Creating a cable map template in the cable editor now shows a confirmation banner — **Saved as a cable map template.** with an **Open gallery** link to `/templates` and a **Dismiss** button (#564).
- **Changed:** **Use template** on a cable map template now opens the same `Use <title>` dialog chooser popup as a diagram (a **File name** field and a **Folder** picker), then opens the cable map in `/tools/cables/new`, writing the `.cablemap.json` file right away (#565).
- **Added:** Exporting the Mermaid connection view from a cable map opens a **Folder** picker plus a file name, so the new `.mmd` lands in the folder you choose (a taken name gets "2", "3", … after it); the cable map itself is never changed (#553).
- **Changed:** **Recent** and **Bookmarks** in the sidebar are now compact rows that open roomy dialogs when clicked; all existing behavior is preserved (#554).
- **Fixed:** The config explorer structure map no longer renders off-screen or disappears after a node click or Collapse all. The map panel fills the space left in the window and the detail aside scrolls inside the same height, and the map is re-fitted to its bounded box on load, on window or sidebar resize, and on expand/collapse/level change (#555).

## 2.7.12 "Chronometer" - 2026-12-10

- **Added:** `AGENTS.md` at the repo root is restored for coding agents, with commands, rules, and a definition of done (#556).
- **Removed:** **Move to trash** is removed from the cable editor command palette (the **More** menu) and from the editor **More** menu; delete a cable map from its dashboard card instead (#550).
- **Changed:** User-created cable map templates now appear under **User created** in the template gallery; **Cable maps** lists only the built-in starters (#552).

## 2.7.11 "Chronometer" - 2026-12-09

- **Fixed:** A long diagram file name stays inside the editor at 390px and at 320px, including while the lock banner is showing. Local files stays readable, a long folder name can shorten, a second folder collapses to an ellipsis on a narrow window instead of one letter, and on a wide window that folder link stays. A long name does not stack the NerdGram wordmark. The current file name stays visible, including beside Read-only, and a folder link stays when the actions wrap onto the next row. A very long root name stays on the actions' row when the window is wide enough, and a shorter name stays whole instead of being squeezed. A shortened name ends in an ellipsis, including a nested file name when the row is too narrow for it. The Read-only pill stays fully visible beside that name. A window narrower than 320px fits the page. The More menu stays inside the window below 300px. A long card name, including a folder card, ellipsizes, and list view does too. Undoing a cable map move to the trash says the map was restored. The cable editor More menu says Remove bookmark while that map is bookmarked, and it follows a bookmark change made in another window. A dashboard address that names a folder opens that folder.

## 2.7.10 "Chronometer" - 2026-12-08

- **Fixed:** Create as template works for a diagram that has no nerdgram front matter. Opening a cable map from the dashboard does not heartbeat a lock this window already released. A 320px page does not scroll sideways. A name or trunk change is marked in the cable Compare Text view.
- **Fixed:** Cable history Compare does not number the tag row as a schedule row. A tags-only compare does not lead with a zero schedule count, and a cleared tag list says no tags, including in a diagram's front matter. Name, label pattern, panel size, hidden columns, and trunk changes are listed in Changes. Side by side highlights the copy of a repeated line that changed. Dashboard search lists Diagrams before Cable maps, each under its own heading (#544).
- **Fixed:** The cable template editor says it is a template, and Back returns to the Cable maps gallery. Rename applies immediately, a refused name clears that note, and Escape clears the error. The unsaved-draft line is not shown after Save. Palette export names use Mermaid and Labels, matching the Export menu.
- **Fixed:** Hierarchy Present fits and centers the tree, including after a quarter turn. Fit keeps that rotated tree on screen. Connection and Hierarchy Present stay readable when the app is dark, including hierarchy leaf dots and branch rings, and Hierarchy Present rotates with the other picture views.
- **Fixed:** A saved cable template can be edited, renamed, and deleted. Edit opens the cable editor and Save writes the template. An invalid template name stays in the dialog. Cable Present ignores Ctrl+K. Palette names match the diagram editor, and the schedule does not offer JPG or a transparent PNG.
- **Fixed:** Schedule Present keeps the Cable ID column wide enough to read, and the title sits above the schedule, clear of the control bar. Every cable export uses the file name. Reloading a cable map does not heartbeat a lock this window already released.
- **Added:** The cable editor command palette lists History, Present, Rename file, Move to trash, Bookmark, exports, Print, each view, Add row, and Create as template. Cable templates are named New cable map from template. Create as template saves a copy in the Cable maps category.
- **Fixed:** A transparent cable PNG leaves off the page background and downloads as `name-transparent.png`. Present can rotate a picture, and a narrow window puts the extra controls in More. The schedule in Present uses the screen height, hides the row checkboxes, and keeps the title off the column headers.
- **Fixed:** Cable Present is read-only. The schedule hides its edit toolbar. A picture view uses the diagram presentation bar for zoom, Fit, and Title. F5 and Ctrl+Shift+Enter start Present, the same way they do for a diagram. Picture views can export JPG and a transparent PNG.
- **Fixed:** Dashboard search that finds only cable maps counts those matches. Cable maps use the same collapsible heading as Folders and Diagrams, including in search results, and that section sits below Folders, after Diagrams. A cable card does not show a folder line. Names only matches the file name and path, not the stored document name, and a file name match is labeled File name. The sidebar says Search, Recent items, and Bookmarked items. The dashboard command is Search. Trash from the cable map sidebar opens the dashboard trash. A long tag wraps instead of widening the page. Move to trash, on a card and in the cable editor, says you can restore it later.
- **Fixed:** Renaming a cable map from the breadcrumb keeps the edit lock, and the stored name is saved with the file name. The Export menu takes keyboard focus. A narrow window keeps the breadcrumb readable, and the schedule sits in from the window edge. A rename error clears when the rename is cancelled. The logo says Back to dashboard at the workspace root. A missing cable map is not locked. Move to trash confirms, then the cable start page offers Undo.
- **Fixed:** The cable editor uses the diagram editor's header: a breadcrumb, a status pill, More, and Export, with no sidebar. The breadcrumb renames the `.cablemap.json` file and refuses `.mmd`. The stored name follows that file name, and there is no separate Name field. The status pill stays hidden until the first edit, then shows Saving… while a save is waiting. A missing file uses the Can't read file panel. Closing the tab does not ask when the schedule cell already matches the saved file.
- **Fixed:** Opening a cable map no longer shows a notice just because this tab holds the lock. A conflict, a lost lock, and read-only mode still show a banner, and a lost lock uses the same wording as the diagram editor. A heartbeat that is not a lock refusal stays quiet and retries. The lock note is announced when it appears. The schedule warning list stays quiet when it is empty, and a screen reader can still hear a warning when one appears. A refused heartbeat stops polling (#521).
- **Added:** Cable map templates are a Cable maps section in the template gallery. The start page links there. Choosing one opens an unsaved cable draft and does not create a `.mmd` file. Edits to that draft stay in this tab across a reload until you save. Branch office, campus backbone, data center row, and multi-floor riser sit with the two existing starters. The MDF trunks have a length and a jacket. A cable card shows its run count and site once. The saved confirmation is shown once (#523).
- **Fixed:** The shared page header wraps on a narrow window. Settings and Syntax Reference put the title under the logo. The dashboard toolbar, including Grid, List, and auto-refresh, wraps so a 390px page does not scroll sideways. Cable map presentation draws one hierarchy, and Markmap fits that picture only when it has a size. Leaving Present exits fullscreen, and Present closes if the browser leaves fullscreen (#529).
- **Added:** A saved cable map autosaves about 500 ms after a change, the same wait as a diagram. A schedule cell waits for blur or Enter. A draft stays unsaved until the first Save. A lost lock stops autosave, and a file that changed on disk pauses it. Closing the tab flushes a pending save. The diagram editor and the cable editor share one lock notice. A refused lock is one sentence, and it names the other instance when that instance has a name. Who's editing shows that instance name on every row. A schedule cell that has not been committed yet counts as unsaved and is included when the tab closes. A failed save says it is retrying and tries again. A lost lock reads Read-only in both editors. Who's editing fits a narrow window. A schedule cell keeps later keystrokes when a save runs while it is focused. Leaving after that save does not ask again (#525).
- **Added:** Cable maps on the dashboard and the cable start page use the same cards as diagrams, with a short preview, the folder, and the last modified time. Grid and list follow the dashboard toggle. An empty folder links to the cable map templates. Rename, move, and duplicate keep the `.cablemap.json` extension. A copy is named `Name (copy).cablemap.json`. Typing `.mmd` on a rename is refused. A folder card and the sidebar on every page count cable maps in that folder. A cable card uses the file name, including the preview picture, with no second line for a stored name that does not match. Closing Present removes `?present=1` (#527).
- **Fixed:** A duplicate cable history baseline says the name already exists on this cable map. A schedule diff counts a change in any column, including rack (#531).
- **Fixed:** Cable history Compare reports a tags-only edit. Changes names the added, removed, and changed tags, and Text and Side by side highlight those lines, including when the last tag is removed (#538).
- **Added:** Cable maps keep version history the same way diagrams do. Autosave and Save store the previous file. History lists the time and instance name, previews the JSON with line breaks, diffs schedule rows, and restores through the lock without dropping the current copy. Compare can show the two versions side by side. Rename and move keep that history, and a duplicate starts without it (#531).
- **Added:** A cable map can store tags in its JSON. Files without tags load unchanged. The tag list, tag filter, search, and cable cards treat those tags the same as diagram tags. The suggestion count names diagrams and cable maps separately. A numeric tag is kept as text, and a cable map is not limited to 40 tags or 80 characters (#534).

## 2.7.9 "Chronometer" - 2026-12-07

- **Docs:** Support dates sit in one grace-period table. Packed sections in the features, security, API, configuration, GitHub sync, and install pages use headings and shorter paragraphs. The facts are the same (#516).
- **Added:** The guides ship with a git clone and the Docker image. Every Docs button opens that copy in a new tab, including its section, and the pages do not load from the internet. The npm package does not include the guides (#518).

## 2.7.8 "Chronometer" - 2026-12-07

- **Changed:** The preview refs, the link-dialog search, style-preset loading, the settings status request, and the editor's cancel-render callback no longer trip the React hooks lint. The first paint and the commits those effects run on are unchanged (#514).
- **Fixed:** Config explorer hides an NX-OS SNMP host community after `use-vrf` or `source-interface`, a Junos `password-hash`, an NTP key after `aes-cmac` or Junos `type cmac`, a Junos NTP key that continues on the next line, and a quoted secret that contains an escaped quote. A comment before a secret does not leave it visible. A Junos secret with no semicolon hides the value on the next line. A semicolon, or a `{` that opens a block, does not hide that next line. `password { format sha512; }`, MACsec `ckn`, and `community password { clients ...; }` stay visible, and MACsec `cak` stays hidden. An all-digit Junos IKE pre-shared key is hidden after `ascii-text`, `hexadecimal`, or `cak`. A digit after `trusted-key`, `ntp … key`, a key-chain `key`, or `authentication-key N` stays visible. The config map sets a pixel size only while Markmap reads it, then removes it, so the map follows the window and an export does not keep that size. On IOS, NX-OS, and EOS an NTP key that is the word `type` or `value` stays hidden when a comment follows it. A Junos IKE `pre-shared-key ascii-text sha1` hides `sha1` when it is the key, and hides the token after `sha1` when one follows. `cak` hides a key only on a MACsec `cak` or `pre-shared-key cak` command. A `message-digest-key`, a MACsec `cak`, or a community name with no semicolon still hides the value on the next line; a following command such as `authorization` stays visible. An SNMP `set-key` and `authentication-key type 7` hide the token that follows. `md5 value 7` still hides `value` and keeps `7`. The server lockfile drops extraneous optional peer entries (`@opentelemetry/api`, `happy-dom`, and the types that only that peer pulled in). No installed package changed version. A description stays under the same fail-safe. `version:check` fails when the releases doc names a stale GHCR tag for this tree. Long documentation paragraphs are split, and the facts are the same (#513).

## 2.7.7 "Chronometer" - 2026-12-06

- **Changed:** The README names Config explorer, Who's editing, the topology view, Share a diagram, Suggest groups, Dashboard refresh, and New release notice. Syntax reference sits under Workspace. Config explorer is in the features contents, and Save conflict is listed under Editing. The long Config explorer, cable export, Diagram health page, diagram health cards, Diagram info, dashboard header, Docker install, and security sections are split into shorter paragraphs. The facts are the same (#511).
- **Fixed:** Config explorer hides a password that sits in the secret slot even when that password is a keyword, a cipher name, a key length, or a type word. `auth sha 7`, `standby authentication text 7`, and `security wpa psk` hide the value after the type digit. A Junos NTP `value` introduces the key in either order with `type`. On IOS, NX-OS, and EOS the word `value` after the algorithm is the key. A type digit or `key-string` before an HSRP or VRRP key still hides that key, and so does a `key-string` in the secret slot or a Junos `authentication-key type`. A description that reads like a sentence still hides the next word after `secret`, `password`, or `key`, so a real password in that spot stays hidden (#510).

## 2.7.6 "Chronometer" - 2026-12-06

- **Fixed:** Config explorer hides both SNMP user passwords for every privacy cipher, an SNMP host community in any order, NTP keys after md5, sha, sha1, sha2, sha256, sha384, sha512, hmac-sha1, hmac-sha2-256, hmac-sha2-384, hmac-sha2-512, cmac-aes-128, and cmac-aes-256, RADIUS and TACACS keys, WLAN `set-key`, HSRP authentication, both OSPFv3 IPsec keys, a Junos `firewall-user` password, and `plain-text-password-value`. A description stays visible only when no secret command follows it. Public keys stay visible (#508).

## 2.7.5 "Chronometer" - 2026-12-06

- **Fixed:** A NetBox cable export stores colour with a leading `#`. A wrapped hierarchy link stops at the label instead of crossing the text (#507).
- **Fixed:** Config explorer hides an `encryption vlan` PSK when `key` comes before `transmit-key`. A mid-line description stays visible only when no secret keyword follows it, in any case. A one-line Junos brace block is part of the tree, including a quoted `{` or `;`. An exported map writes the open-circle colour as a colour, and the Markmap bundle does not include a remote script loader (#506).
- **Changed:** The README shows the Config explorer screenshot (#506).
- **Added:** Cable map, under Tools, keeps a cable schedule in its own `.cablemap.json` file. From data reads labels, CDP or LLDP with interface descriptions, a NetBox cable export or cable trace, or a schedule CSV. The grid, connection, trace, rack, and hierarchy views, and CSV export, do not change `.mmd` files. Saved SVG keeps the labels as text and resolved colours. A tall picture is more than one PNG. The PDF includes every filled column. An open map can be locked and is listed in Who's editing. The window that holds the lock can save and trash it, and overwriting keeps that lock. Another window is read-only. A NetBox 3.3 trace hop is a near-end list, a cable, and a far-end list, and keeps length and colour when the cable has them. Hierarchy label plates sit behind the circles and links (#490).

## 2.7.1 "Octant" - 2026-12-06

- **Changed:** Fraunces, IBM Plex Sans, and IBM Plex Mono are bundled with the app. Pages do not request Google Fonts (#501).
- **Fixed:** `encryption vlan` keeps `size` and hides the PSK. `ip msdp password peer` hides the password, not the word peer. A description on the same line, and the address on `pre-shared-key address ... key`, stay visible (#504).
- **Changed:** The sidebar groups Dashboard, Recent, Bookmarks, Template gallery, Syntax reference, Settings, and Trash under Workspace. Config explorer, Diagram health, and Who's editing sit under Tools (#502).
- **Added:** Config explorer reads Arista EOS, including secret masking and the policy reference tree. A synthetic spine and leaf sample is in `docs/samples/configs/eos-spine-leaf.cfg` (#502).
- **Fixed:** Config explorer masks the secret after an encryption type, including EOS SNMP, TerminAttr, OSPFv3 IPsec, and `secret 8a` forms. Management ACLs, interface NAT, VLAN ranges, and VRF lines no longer create false missing or orphaned objects. Workspace and Tools use the same header style as Folders (#502).
- **Fixed:** Config explorer treats an EOS `! device:` header, and other EOS-only commands, as EOS. Descriptions, names, banners, public keys, and key-chain ids are not masked. A username named secret still hides the password. OSPFv3 `key 7` keeps the word key and hides the value. Keyword masking still hides the other secret forms, including privilege and VRF options, `shared-key`, `key-string`, and `wpa-psk` (#503).

## 2.7.0 "Octant" - 2026-12-06

- **Added:** Config explorer opens from Tools and shows a pasted Cisco or Junos configuration as a Markmap. The engine is bundled. About lists the Markmap and three.js versions and credits John Capobianco's mind_nmap (#487).
- **Added:** Config explorer can show a policy reference tree for the same paste, in both directions, and lists missing and orphaned objects (#488).
- **Fixed:** A Config explorer search with no match keeps the toolbar. Configuration text is not drawn as Markdown. More password and SNMP secrets are hidden. Policy references cover NX-OS service-policy and neighbor blocks, IOS prefix-lists, filter-lists, NAT, and SNMP ACLs, and Junos OSPF and IS-IS policies (#487, #488).

## 2.6.9 "Quadrant" - 2026-12-06

- **Fixed:** The Docker image includes the bundled OUI snapshot. If that file cannot be read, the MAC view still opens with unknown vendors and says the snapshot is missing (#485).
- **Added:** A MAC-table diagram can open the 2-D and 3-D views as a port inventory. Vendor names come from a bundled IEEE OUI snapshot dated in the view, and an optional IEEE refresh writes a local cache, rebuilds that view, and does not run on its own (#485).
- **Fixed:** A collapsed routing prefix node says "1 prefix" when there is only one (#492).
- **Added:** A Routing (L3) diagram, including OSPF and BGP-LS, can open the 2-D and 3-D views. Unknown neighbors, one-sided links, and an upstream cloud stay visible, with a coverage line. An active trace can be highlighted (#492).
- **Docs:** Auto-detect names the OSPF database and BGP-LS inputs (#486).
- **Added:** Routing (L3) also reads a Cisco OSPF link-state database and BGP-LS. Trace path on those diagrams is link-state SPF over the link costs, including equal-cost paths (#486).
- **Fixed:** An OSPF transit network is drawn once, and a prefix advertised as both a stub and a summary shares one node. Bare IOS-XR BGP-LS lines are recognized without the show command. Routing (L3) and Auto-detect name OSPF and BGP-LS (#486).
- **Docs:** The roadmap plans 2.7.0 Octant as the Markmap integration: a config explorer (#487) and a policy reference tree that builds on it (#488).
- **Docs:** The roadmap plans 2.7.5 Chronometer as cable maps: From data, a cable schedule grid, visual views, and CSV export (#490).

## 2.6.8 "Quadrant" - 2026-12-04

- **Fixed:** 3-D topology links, bundles, and pulses keep their colour at every orbit angle. A 2-D label sits next to its device along the spoke, and a label that moves to avoid a collision draws a line back to that device (#482).

## 2.6.7 "Quadrant" - 2026-12-04

- **Fixed:** A 2-D topology label stays wider than its name after the picture is fitted to the pane, for a small diagram and for a large one, with short or full names (#474).
- **Fixed:** Topology colours follow the light and dark themes. Each role has its own hue, including a firewall reported as Firewall, ASA, FTD, or Firepower. Links and port-channel bundles use their own colours, selection uses the theme accent, and label text stays readable on its card. Short names and theme changes measure the cards again, and the 3-D camera frames the nodes and cards more tightly (#478).

## 2.6.6 "Quadrant" - 2026-12-03

- **Changed:** The topology views use role-coloured chassis, curved and fanned links, label cards that fit the whole name, and a lit floor in 3-D. Short names and Top view are optional. Selection highlights that device in the picture and the list (#466).
- **Fixed:** Topology label cards are measured to the text. Short names are remembered in this browser. Crowded labels move out along the spoke, and the 3-D view opens with nothing selected so the picture is not dimmed (#466).
- **Fixed:** A topology label that still collides after that offset stays hidden until the device is selected, focused, or hovered. Hovering shows the full name. The 3-D frame includes the cards, so Top view does not clip one on the pane edge (#466).
- **Fixed:** Back to diagram in the topology view closes that tab and returns to the open editor, including from presentation. With no editor tab left, it opens the editor in this tab (#465).
- **Fixed:** The 3-D topology view measures the diagram pane after layout, draws only at a non-zero size, and shows the reason with **Switch to 2-D** instead of a blank tab or a silent swap (#469).
- **Fixed:** A topology of about 100 or more neighbors stays on the screen. The force layout no longer runs away, and the camera fits the real bounds (#469).
- **Fixed:** Neighbor names in the topology panel use the theme colors and show which one is selected.
- **Changed:** The topology diagram and the details panel scroll on their own. A plain wheel moves the picture. Ctrl or Cmd and the wheel, or a pinch, zooms it (#463).
- **Changed:** The line between the topology diagram and the details panel drags, keeps a minimum width, and remembers the width in this browser (#464).
- **Fixed:** Topology presentation is the same split with the toolbar hidden. Camera, zoom, and selection stay when you leave it (#467).
- **Docs:** The roadmap returns 2.7.0 Octant to features to be determined. The failure what-if simulator (#447) moves back to future ideas.

## 2.6.5 "Quadrant" - 2026-12-03

First release on the Quadrant line.

- **Added:** Who's editing lists the open diagrams in this library, including other instances on a shared folder, and marks a stale lock (#445).
- **Added:** A CDP or LLDP diagram can open a 3-D or 2-D topology view. It is opt-in, saved beside the diagram, and rebuilt when the data changes (#455). The saved path can only be that diagram's own `.topology.json`.
- **Fixed:** Editing a user-created template hides History and Refresh from data. The logo returns to the template gallery (#454).
- **Docs:** The Linked diagrams example is a screenshot of the link mark, not a live Mermaid block (#457).
- **Docs:** The roadmap plans 2.6.5 Quadrant (who's editing, 3-D and 2-D topology visualizer) and 2.7.0 Octant (failure what-if, after a research spike) (#445, #455, #447).

## 2.6.4 "Astrolabe" - 2026-11-30

Maintenance release on the Astrolabe line. The code name stays Astrolabe.

- **Fixed:** Deleting the last layer tag while a layer view is selected returns the preview to All, at full opacity (#444).
- **Fixed:** Suggest groups closes on Escape, without applying a group, and focus returns to the control that opened it (#443).
- **Changed:** A Docs button next to About opens the documentation for the page you are on. The dashboard opens the docs index (#449).

## 2.6.3 "Astrolabe" - 2026-11-30

Maintenance release on the Astrolabe line. The code name stays Astrolabe.

- **Fixed:** A long line in the Generate from data Mermaid preview scrolls inside the preview, and the column stays centered (#435).
- **Fixed:** About, Support, Commands, and Back to dashboard wrap under the brand on Generate from data and New diagram at phone width (#437).
- **Docs:** Team use is the two setups: one instance on the LAN, and several instances on one shared library (#439).

## 2.6.2 "Astrolabe" - 2026-11-30

Maintenance release on the Astrolabe line. The code name stays Astrolabe.

- **Docs:** features.md is split into shorter topics, with a table of contents (#424).
- **Changed:** When GitHub sign-in is not available in the browser, the Settings card lists the OAuth app and the sync commands, and shows **Not set up** once. The Settings jump bar uses short labels and stays on one line (#426).
- **Changed:** The editor preview canvas uses the diagram theme's page color, with a grid tinted for that surface. The toolbar and the code pane stay on the app theme (#432).
- **Changed:** Folders and Diagrams on the dashboard fold. The Import note is not printed on the page. It is shown only while **Import** is hovered or focused (#428).
- **Changed:** Trace, Clear, and Cancel stay on one row under From and To in Trace path (#430).

## 2.6.1 "Astrolabe" - 2026-11-29

Maintenance release on the Astrolabe line. The code name stays Astrolabe.

- **Fixed:** A shared HTML file uses the diagram theme's background (dark for the dark fallback) and fits the diagram inside the window without stretching the SVG first (#413).
- **Fixed:** A Lucid connector with no text has no edge label, matching Visio (#414).
- **Fixed:** Visio and Lucid imports drop a trailing `.N` from a master name, label a nameless shape `(no text)`, and label a one-ended connector stub `unconnected` while the connector text stays on the edge (#414).
- **Fixed:** **Trace path** closes from **Cancel** or a click outside the panel, and the highlighted path stays. **Clear** still removes it. Escape still closes the panel (#416).
- **Fixed:** Links in dialogs, banners, and pop-ups use the same accent, underline, hover, and focus as the help links, including the data-folder details note (#423).
- **Fixed:** The layers help link, the link-to-diagram help link, and the cloud-synced folder note use the theme accent, an underline, a focus ring, and an external-link icon (#419).
- **Docs:** Linked diagrams and layered views explain that both are lines in the diagram, and how to change or delete them (#420).
- **Changed:** The hidden Present label stays inside its button so it never intercepts clicks on **Fit** (#417).
- **Fixed:** `nerdgram sync connect --confirm-non-empty` confirms a repository that already has commits. The error names that flag. `--public` creates a public repository. The default stays private (#411).
- **Security:** A browser that is not on the NerdGram machine can create the first private GitHub repository, or reconnect the repository already configured, without changing its visibility. A different repository, or a public one, is refused. A second concurrent non-local connect cannot create another first repository. Settings hides sign-in, disconnect, and token buttons that this connection cannot use. `GET /api/version` reports `isLocalPeer` from the socket address (#411).
- **Fixed:** Token routes and the GitHub steps that save a client ID, start the device flow, or disconnect accept only a connection from the machine that runs NerdGram. The guard is on those routes, so a different case or a trailing slash does not skip it. Creating the repository does not take or return a credential, so that route stays open for a Docker browser. Sync status stays readable and does not include the device code for a remote caller (#408).
- **Added:** `nerdgram token create`, `nerdgram token list`, and `nerdgram token revoke`, and `nerdgram sync status`, `nerdgram sync login`, `nerdgram sync connect`, and `nerdgram sync disconnect` (#408).
- **Changed:** Docker Settings no longer creates tokens or starts GitHub sign-in. Use `docker exec`. Creating the repository still works in the browser. Disconnect stays on `nerdgram sync disconnect` (#408).
- **Added:** `/mcp` accepts a Host when `/api/v1` accepts that Host. A loopback bind with no allowed hosts stays localhost only. A LAN call still needs an automation token (#408).
- **Docs:** MCP use cases cover the same machine, a Node LAN client, Docker on the LAN, Docker on the host only, token scope, revoke, CORS, and a non-default port (#408).
- **Fixed:** Install samples set `NERDGRAM_INSTALL_HINT`, generate examples use upsert, Diagram tools lists Links, and `nerdgram --help` includes `template` and optional duplicate and delete data flags (#406).
- **Fixed:** The automation API table lists `route` and `arpmac` on generate preview, create, and upsert, and it lists `hosts` (`ports`, `port-counts`, `vlan-counts`). `view` is required for network on those calls, and `direction` and `groupBy` name the values the server accepts (#404).

## 2.6.0 "Astrolabe" - 2026-11-29

First release on the Astrolabe line. A diagram can link to another diagram in this library, and a large import can be split across those diagrams.

- **Added:** **From data** can split one import into an overview and child diagrams. An optional diagram column names the child file. The plan lists the files, the links, and any problem with the exact fix, and nothing is written until you confirm. Without that column, a device with 50 or more neighbors only proposes a split (#398).
- **Added:** **Link to diagram…** writes a Mermaid click as a path relative to the current diagram. A linked node shows a link mark, and clicking it opens that diagram in this window with a back trail. A link that leaves the library shows a quieter mark and a short note (#396).
- **Changed:** **Link to diagram…** finds diagrams with the same search as the dashboard, and lists this library as a folder tree. Home and End move through that tree, Escape closes the picker, and the link mark follows Light, Dark, and Match system (#396).
- **Added:** **Links** lists the diagrams this file opens and the diagrams that link here, including when Diagram info is closed. Diagram health names a missing target and how to fix it. Renaming or moving asks before updating those links, and skips a file that is open in an editor. **Move to…** hides the folder list while that confirmation is open, and Escape cancels it. Those surfaces follow Light, Dark, and Match system (#397).
- **Fixed:** Lock times and large-diagram counts use the browser's locale and time zone. The server sends the lock time as an ISO timestamp and no longer formats a clock (#394).

## 2.5.7 "Theodolite" - 2026-11-29

Maintenance release on the Theodolite line. The code name stays Theodolite.

- **Added:** **Show upgrade steps** for a Docker install uses the container name, volume, port, and image tag it can see without the Docker socket. Compose, docker run, and a pinned tag are separate. Set `NERDGRAM_INSTALL_HINT` to open the matching steps. Without it, both ways are shown. **Copy** is on each command. Diagrams in the /data volume are kept (#391).
- **Changed:** The editor header uses an Export button instead of the wide Export as list. Image and document formats, and lab files, open in that menu. Lab files stay disabled until the diagram is built from network data (#389).
- **Changed:** The save state sits beside the path in the editor header. **Layers**, **Suggest groups**, and **Trace path** are in **Diagram tools** on the preview header. **Fit** names the diagram view. At 1280 pixels, **Preview** stays on the same row as that toolbar, and **Present** is a play icon.
- **Fixed:** The update check does not keep a latest release from an older install. The server asks when it starts, and again when the saved answer is older than about 12 hours or was saved by a different version. The page only reads that answer (#387).

## 2.5.6 "Theodolite" - 2026-11-29

Patch on the Theodolite line. The code name stays Theodolite.

- **Fixed:** A folder caret in the sidebar opens and closes that branch again, including a branch you have open. The choice stays in this browser. Expand all and Collapse all show when a folder has anything inside it (#381).
- **Changed:** The editor header keeps Export as, and puts Diagram info, History, Create as template, Syntax reference, and Refresh from data under More. Layers, Suggest groups, and Trace path sit on one preview row. Trace path opens over the canvas (#382).
- **Fixed:** A Trace path chip fills From or To, shows the name once, and stays marked while it is selected. The id is shown only when it differs from the name. The list narrows as you type. Arrow keys and Enter pick a node. Clear empties both fields and the outlines. Trace path is in the command palette (#383).

## 2.5.5 "Theodolite" - 2026-11-29

First release on the Theodolite line. 2.5.0 and 2.5.1 stay Crossstaff.

- **Docs:** The roadmap adds automatic clustering to 2.5.5 Theodolite. NerdGram can suggest groups, for example by site, tier, zone, or naming pattern, as an opt-in step that writes ordinary subgraphs. Multi-language support is no longer planned. Which signals to use, whether the step is a suggestion or a rewrite, and how it relates to an existing group column, are not decided.
- **Added:** A diagram can be shared as one HTML file. The editor export menu, the dashboard Share button, and `nerdgram render -o file.html` write it. The file is read-only, works offline, and includes pan and zoom (#377).
- **Added:** Suggest groups in the editor proposes subgraphs by site, tier, zone or VLAN, or a shared name, and writes them only after you accept. `nerdgram cluster` prints the same preview (#378).

## 2.5.1 "Crossstaff" - 2026-11-28

Patch on the Crossstaff line. The code name stays Crossstaff.

- **Docs:** The roadmap adds linked diagrams to 2.6.0 Astrolabe. A large topology can be split across diagrams and followed from one to the next. How a link is written, and how you move between diagrams, are not decided.
- **Added:** The dashboard shows a Layered tag on a diagram with layered views turned on, an accent border on that grid card, and a Layered only filter that works with search (#367).
- **Removed:** The root `AGENTS.md` file is gone. The application does not use it.

## 2.5.0 "Crossstaff" - 2026-11-28

First release on the Crossstaff line. 2.1.y stays Azimuth.

- **Changed:** The dashboard auto-refresh control shows a refresh icon and the words Auto-refresh inside its pill. On a narrow window only the icon stays (#355).
- **Added:** A flowchart can turn on layered views. Tags on nodes and links dim the preview to L1, L2, L3, a VLAN, a VRF, or a site. The choice stays in this browser. Layers stay on while any view except L1 still has tags (#357).
- **Added:** Generate from data can build a layered network diagram. It draws the Layer 2 links and the Layer 3 edges together and tags nodes and links for the layer picker (#359).
- **Added:** The editor can trace a path between two nodes on a flowchart. A routing-table diagram uses that data. Anything else follows the links drawn in the diagram (#358).
- **Fixed:** An L1, L2, or L3 view no longer includes a link tagged for a different layer. A link with no layer tag is still shown when both ends are in the view, and the path trace uses that same set (#363).
- **Docs:** The roadmap marks 2.5.0 Crossstaff released. 2.5.5 Theodolite is the next planned line. Path tracing stays in the editor. CLI and MCP path tracing is not planned.

## 2.1.28 "Azimuth" - 2026-11-28

Patch on the Azimuth line. The code name stays Azimuth.

- **Added:** The dashboard toolbar can auto-refresh the diagram list every 30 seconds, 60 seconds, or 5 minutes. Off is the default, and the choice stays in this browser. The editor and Present do not refresh on that timer (#349).
- **Added:** The allowed stack and dependency policy are in the developing guide. CI fails when a direct dependency is not on `scripts/allowed-dependencies.json`, or when its license is not permissive (#348).
- **Added:** `AGENTS.md` at the repo root with commands, rules, and a definition of done for coding agents. Closes #350.
- **Changed:** Copy-and-paste Docker examples, including `compose.yaml`, use `ghcr.io/networknerd1337/nerdgram1337:latest`. Pin `:vX.Y.Z` when every instance on a shared folder should run the same version, or when you want to choose when to upgrade. A cached `:latest` moves only after `docker pull` or `docker compose pull`.

## 2.1.27 "Azimuth" - 2026-11-26

Patch on the Azimuth line. The code name stays Azimuth.

- **Added:** The side pane shows "New release available!" when this install is behind the latest GitHub release. It uses the same update check as About. An equal or newer version, including a pre-release that is ahead of the latest release, shows nothing. A failed check shows nothing.
- **Changed:** The light-theme "New release available!" title stays at least 7:1 on the chip. The version line stays at least 4.5:1. Dark stays at least that strong. The chip stays accent-tinted.
- **Changed:** The bottom update toast stays hidden while the side pane is showing "New release available!". About and Check for updates are unchanged.
- **Fixed:** A Docker restart of the same container can edit an open diagram again immediately. Recreating the container on the same volume still waits until the heartbeat is 90 seconds old. A second live boot that shares the instance id still holds its lock until then.

## 2.1.26 "Azimuth" - 2026-11-24

Patch on the Azimuth line. The code name stays Azimuth.

- **Fixed:** A long data-folder details dialog stays inside the window. The findings scroll, and the title and Close stay visible. Other tall dialogs use the same limit.
- **Fixed:** The data-folder Details dialog closes on Escape, the same as the other dialogs.
- **Fixed:** Docker, and a home directory on `/tmp`, keep the instance id this process uses off the library, at `/tmp/.nerdgram/instance.json` unless `NERDGRAM_INSTANCE_FILE` is set. A copy under `<data>/.meta/instance.json` keeps the name, Host, and id when the only container is recreated. A second live container does not rewrite that copy. A fresh lock heartbeat is held. A pid is used only for this install on this computer (#336).
- **Fixed:** A 423 on the editor heartbeat goes read-only and stops writes. The lock is taken again only by Take over, or by the read-only poll after the lock is released or stale (#337).
- **Fixed:** Lock heartbeats update the lock file in place and do not keep a `.bak`. A bad or partial lock read is retried and then treated as held, so it is not quarantined or taken over. A second install on a shared folder is a note. Two processes with the same instance id stay a warning (#338).
- **Upgrade:** On Docker, the instance id this process uses moves off the data volume to `/tmp/.nerdgram/instance.json`. The saved name is kept, and the copy at `<data>/.meta/instance.json` is left alone. A second install on a shared folder is a note, not a warning. A lock file that cannot be read is treated as held. Stop every NerdGram, then delete that lock file. exFAT and FAT are not supported for shared locking.

## 2.1.25 "Azimuth" - 2026-11-24

Patch on the Azimuth line. The code name stays Azimuth.

- **Fixed:** Export as uses the same select colors as Theme and Look. The closed control and the option list follow the light and dark theme, including disabled options.
- **Docs:** npm publishing resumed. The next release publishes to npm again.
- A synced or shared data folder says cloud-synced folders such as OneDrive, iCloud Drive, Dropbox, and Google Drive are not supported, and that an SMB or NFS share is a real shared folder. The details dialog links to why, and `nerdgram doctor` prints that same text with the URL.

## 2.1.24 "Azimuth" - 2026-11-24

Patch on the Azimuth line. The code name stays Azimuth.

This release is Docker, GHCR, and the GitHub Release only. npm stays at 2.1.21 while npm publishing is paused.

- A settings file that cannot be read, including an iCloud file that is still only in the cloud, no longer stops startup. NerdGram warns, keeps the diagrams where they are, and says to move the data folder to a local folder or an SMB or NFS share.
- **Docs:** A data folder in iCloud Drive, Dropbox, OneDrive, Google Drive, or another cloud-synced or on-demand folder is not supported. Cloud-only placeholder files cannot be downloaded through a Docker bind mount, so reads fail. Use a local folder or an SMB or NFS share.
- The dashboard says Import supports Mermaid, Lucid CSV or JSON, and Visio .vsdx, and that From data opens CSV, JSON, CDP/LLDP, routing tables, ARP and MAC tables, and .network.json.

## 2.1.23 "Azimuth" - 2026-11-23

Patch on the Azimuth line. The code name stays Azimuth.

This release is Docker, GHCR, and the GitHub Release only. npm stays at 2.1.21 while npm publishing is paused.

- A case-insensitive disk is an info note, not a data-folder problem, so it no longer raises the dashboard banner. The banner and Details say what NerdGram checked, what it found, and whether you need to do something. The banner has a dismiss control that stays hidden for that set of problems, and it goes away on its own once the problems are gone.

## 2.1.22 "Azimuth" - 2026-11-23

Patch on the Azimuth line. The code name stays Azimuth.

This release is Docker, GHCR, and the GitHub Release only. npm stays at 2.1.21 while npm publishing is paused.

- **Fixed:** `nerdgram doctor` no longer reports an instance conflict just because the server is already running. It reads that server's doctor report when the lock has a port, and it does not take or refresh the lock. `--repair` and `--restore` refuse while that server is live (#321).
- **Changed:** The tag workflow publishes to npm only when the repository variable `NPM_PUBLISH_ENABLED` is `true`. Otherwise it skips npm, still publishes the GitHub Release and the GHCR image, and says so in the release notes. Set the variable to `true` to publish to npm again. `NPM_TOKEN` stays.
- **Fixed:** The sidebar does not draw an empty folder bar when there are no folders or the folder list cannot be loaded. When folders exist, a Folders header shows the count, a New folder button, and a collapse caret. This browser remembers whether that section is open (#313).
- **Fixed:** An empty, invalid, or unreadable `updates.json` no longer hides the version in About. The server moves the bad file aside, logs one warning, and answers with the defaults. A write syncs the temp file before the rename. About still shows Version, Code name, and Engine, and says when update status is unavailable (#314).
- **Changed:** Settings, the template gallery, From data, Paste Mermaid, and the editor put Back to dashboard on the top header row, after About, Support, and Commands. The syntax reference and Diagram health do not. Diagram health shows those buttons at every width, plus Rule settings, and does not repeat them in the narrow bar. The template gallery header no longer has Paste Mermaid (#316).
- **Docs:** Docker and install docs say to keep `/data` on a local folder or volume, not a cloud-synced folder shared by more than one machine. Troubleshooting says what to do when About cannot show update status.
- **Added:** Startup checks the data folder before it seeds diagrams. A read-only mount, a permissions problem, a full disk, low free space, a synced folder, and a conflict-copy name are reported. `GET /api/health` still returns ok for the Docker health check and adds a data report. `GET /api/doctor` returns the same report. A banner and Settings → Data folder show it (#315).
- **Fixed:** A broken symlink or a file that disappears while the folder is scanned no longer stops startup. Sample seeding and diagram sightings that cannot be written become a data-folder issue instead of a crash. Empty, invalid, unreadable, or wrong-shape app-state files under `.meta` are copied to `.meta/quarantine` at startup and replaced with defaults. Favorites are copied aside before a later save can overwrite them. A corrupt `api-tokens.json` does not make bearer auth succeed or return 500 (#315).
- **Changed:** A data folder that cannot be written no longer stops the process. The container stays up, the data report is degraded, and a save is refused. `nerdgram doctor` prints that report and exits 2. State files under `.meta` keep a one-step `.bak` when they are replaced. Orphaned NerdGram temp files older than 10 minutes are removed at startup. Diagrams are not moved or deleted. In Docker, or when the home directory is on `/tmp`, the instance file lives at `<data>/.meta/instance.json`, and an existing `~/.nerdgram/instance.json` is copied once (#315).
- **Added:** `.meta/instance-lock.json` is a heartbeat. A second live instance warns and pauses GitHub sync, the update checker, and diagram sightings. `NERDGRAM_STRICT_INSTANCE=1` refuses to start. App-state files carry `schemaVersion`. Older files are migrated after a backup under `.meta/backups`. A newer `schemaVersion` is left unchanged. `nerdgram doctor` accepts `--json`, `--repair`, `--restore`, and `--url`. The update dialog and the Docker upgrade steps list blockers first. Settings and the data-folder dialog can restore a quarantine set. Case-only diagram names and sync conflict copies are listed, and neither file is deleted (#315).

## 2.1.21 "Azimuth" - 2026-11-23

Patch on the Azimuth line. The code name stays Azimuth.

- **Added:** History records the instance name that saved each revision. The History list shows that name next to the time. A revision with no name, including an older one, says Unknown instance (#307).
- **Changed:** Instance names you type are at most 32 characters. Token names are 1 to 40. Style preset names you create or rename are at most 40. A hostname, a stored or imported name, and a history name already saved are kept. Duplicating a preset trims the generated Copy of name so it fits (#309).
- **Docs:** 2.5.5 Theodolite also plans multi-language support. The interface comes from bundled language files and works offline. Diagram labels and descriptions can be translated. Hostnames, addresses, and other identifiers stay as written. Machine translation stays opt-in through the person's own tools.

## 2.1.20 "Azimuth" - 2026-11-23

Patch on the Azimuth line. The code name stays Azimuth.

- **Fixed:** Overlapping token writes no longer drop a token. Creating a token and recording that it was used share one queue per token file, and a write stays in the directory it read.
- **Fixed:** Duplicating a folder copies its regular files and nested folders, not only diagrams. Hidden names such as `.meta` and `.git` are left out, symlinks are not followed, and a file that cannot be read is skipped. Companion data files still follow the copy or share choice (#302).
- **Fixed:** Settings cards on a wide window fill two columns of about the same height, including when cards are expanded. Below about 1100 pixels they stay in one column. The anchor bar and scroll-spy are unchanged (#303).
- **Changed:** About shows latest or upgrade available next to the version after a successful update check. The tagline describes the current app. The copyright line links to ryanthomashuff.com (#295).
- **Changed:** From data shows Data, Options or Columns, and Preview as one step row. The current step is accent and bold. A finished step can be clicked to go back (#296).
- **Changed:** Commands stays in the top-right header, on the same row as About and Support, and is removed from the sidebar. The Your space and Folders headings are gone. A divider separates the navigation links from the folder tree (#297).
- **Changed:** Template gallery has Expand all and Collapse all for the category sections that are showing, including while a search or filter is active (#298).
- **Changed:** Settings cards collapse to a title, a one-line summary, and a chevron. Appearance starts open and the others start collapsed. The choice is remembered in this browser. The anchor bar stays pinned. It marks the card whose header is at the line under the bar, Appearance at the top of the page, and the last card at the bottom. Clicking an anchor, a card, or opening a deep link marks that card immediately and keeps the mark until you scroll yourself. The card opens first. Once that layout settles, its header lines up under the sticky bar (#299).
- **Docs:** Roadmap for 2.5.0 Crossstaff through 3.0.0 Horizon. 2.5.0 plans layered views and path tracing. 2.5.5 plans a read-only share. Later milestones say features to be determined. Future ideas stay uncommitted, including bring your own output.
- **Docs:** Release policy. Changes merge to main through issues and pull requests and stay under Unreleased. A clone of main gets them immediately. npm and the GHCR images update only at the next milestone release, which is when the version, the code name, and the git tag move.
- **Docs:** Support and deprecation. Support covers the life of a major.minor line. Every 2.1.x patch is supported until the next minor or major release, for example 2.2.0 or 3.0.0, and then 2.1.x gets no support or fixes. Within a line, only the newest patch is published. When a milestone release is published, the previous release is deprecated immediately and loses support that same day. `npm deprecate` marks it with an "upgrade to latest" message. Its npm version and GHCR version tag stay published for 30 days, so pinned installs and lockfiles keep working while people upgrade. After 30 days, that version is unpublished from npm where npm allows it, and its GHCR version tag is removed. Only the previous release gets that grace period. Older npm versions are deprecated and are not supported. Their GHCR tags have been removed. Pinning an older version is not supported long term.

## 2.1.13 "Azimuth" - 2026-11-23

Patch on the Azimuth line. The code name stays Azimuth.

- **Added:** About lists the Mermaid engine version bundled with this copy. The row is Engine, and the value reads Mermaid plus that version. The version links to the matching mermaid-js release. The row is left out when the build did not record a version (#290).

## 2.1.12 "Azimuth" - 2026-11-23

Patch on the Azimuth line. The code name stays Azimuth.

- **Changed:** Diagram health in the sidebar shows a count only when there is at least one issue. A check that has not run, or that found nothing, leaves the link as Diagram health. The accessible name is Diagram health, or Diagram health, N issues (#281).
- **Fixed:** The published CLI depends on zod ^4.6.6, and its Puppeteer range matches the server so the install does not also pull zod 3. zod before 4.6.6 can accumulate validation issues without a bound (GHSA-mrhx-c7xc-m3w5, #279).
- **Changed:** Version labels show the code name without quotes, as in v2.1.11 Azimuth. That includes About, the upgrade panel, toasts, `nerdgram --version`, the startup log, and the generated GitHub release title. An up-to-date install says it is running that version, the latest release. A newer release is named on its own. The dialog does not say up to date twice (#283).
- **Changed:** Paste Mermaid no longer shows a mode pill under the heading. The heading, description, and spacing match From data. Each screen keeps its own heading. On the dashboard the create row is New diagram, New folder, Templates, From data, Paste Mermaid, Import, then Replace across…. About, Support, and Commands stay in the top-right. Commands also stays in the sidebar (#285).
- **Fixed:** `nerdgram mcp` from an installed CLI package finds its own package.json. The packed bundle no longer looks for `../../package.json` and exits before the protocol starts. A packed `nerdgram --version` includes the code name, because the pack build writes that label into the bundle (#287).

## 2.1.11 "Azimuth" - 2026-11-22

Patch on the Azimuth line. The code name stays Azimuth.

- **Fixed:** A browser page whose Host is not allowed gets a self-contained HTML 403 that names that host and the Docker or Node fix. `/api`, MCP, and other non-HTML requests still get `{"error":"Forbidden host"}` (#276, #277).
- **Docs:** The Docker LAN steps are in one place. Publish the address as `<lan-ip>:8787:8787`, set `NERDGRAM_ALLOWED_HOSTS` to that address, and set `NERDGRAM_CORS_ORIGINS` to `http://<lan-ip>:8787`. That origin is required for saves even when it equals the published host, because a name added only in `NERDGRAM_ALLOWED_HOSTS` is not an allowed origin. Troubleshooting points at those steps (#276, #277).

## 2.1.10 "Azimuth" - 2026-11-22

Patch on the Azimuth line. The code name stays Azimuth.

- **Changed:** Your space is the only sidebar section. The order is Dashboard, Recent, Bookmarks, Template gallery, Diagram health, Syntax reference, Settings, and Trash, then Folders. Needs attention is gone. Its problem-count badge is on Diagram health: no count until a check has run, and zero only after a check that found nothing. An old `?attention=1` link opens Diagram health. Settings is one link to `/settings`. On a wide window the shorter settings cards flow down two columns, and GitHub sync is the full-width card at the bottom. Below about 1100 pixels the cards stack in one column (#273).
- **Docs:** Support policy in `SECURITY.md`. 1.7.5 and later are supported. 1.7.4 and older are deprecated on npm, and their container images are removed from GHCR. GitHub releases and tags stay. Security fixes land in the latest release, so a supported copy should upgrade to the latest 2.1.x (#272).

## 2.1.9 "Azimuth" - 2026-11-22

Patch on the Azimuth line. The code name stays Azimuth.

- **Fixed:** A user template id stays inside `.templates/`. `../`, a nested name, `..`, a backslash, and a null byte are rejected, and nothing is written outside that folder.
- **Fixed:** Trimming slashes from a path, and hyphens from a template name, walks the string once. A long run of `/` no longer stalls the process.
- **Fixed:** SVG sanitizing repeats until the markup stops changing. A nested or spaced `script` tag, a rebuilt `on…` handler, and a `data:` URL that is not a png, jpeg, gif, or webp image are removed. A raster `data:image/png` URL stays.
- **Fixed:** The editor preview and SVG, PNG, and PDF export drop a click link that uses `javascript:`, `vbscript:`, or a `data:` URL that is not a png, jpeg, gif, or webp image. An https link, a `nerdgram:` link, and a relative `.mmd` link stay.
- **Fixed:** An editor tab id uses `crypto.getRandomValues` when `randomUUID` is missing. It does not use `Math.random`.
- **Docs:** [Security model](docs/security.md) opens with Principles. The owner-settings list includes CodeQL default setup, with Copilot Autofix off.

## 2.1.8 "Azimuth" - 2026-11-22

Patch on the Azimuth line. The code name stays Azimuth.

- **Changed:** Server dependencies move to the versions from the open Dependabot updates: `@redocly/cli` 2.82.0, `puppeteer` 25.18.1, and `zod` 4.6.7. `@faker-js/faker` and `basic-ftp` leave the tree. `js-yaml` is no longer pulled in at 4.1.0.
- **Fixed:** The image installs `unzip` before the Puppeteer 25 browser download, and the amd64 build stops if chrome-headless-shell is missing. Without that, SVG and PNG render in the container answered 503.
- **Changed:** The npm publish job tries trusted publishing (OIDC) first, with no `NODE_AUTH_TOKEN` on that attempt. `NPM_TOKEN` is used only if that publish fails. The log names which method published the package.

## 2.1.7 "Azimuth" - 2026-11-22

Patch on the Azimuth line. The code name stays Azimuth.

- **Changed:** GitHub Actions stay pinned to a commit SHA. Dependabot opens a weekly update. Checkout does not keep a push token. A workflow starts at read permission and a job raises it only to publish. npm publish prefers trusted publishing and still uses `NPM_TOKEN` until that publisher is configured. CI rejects an unpinned Action and a package install hook.

## 2.1.6 "Azimuth" - 2026-11-21

Patch on the Azimuth line. The code name stays Azimuth.

- **Fixed:** After Rename, or Rename all, the import row shows the free name it will save and drops "This name is taken". The warning stays only while the choice would still collide.
- **Fixed:** Editor preview **Fit** shows the whole diagram when that zoom stays at least 25%, and it does not open past 200%. A page fit below 25% uses the shorter side, and you pan. A hub of 50 or more leaf neighbors says Default rank is one long column and points at Compact or Radial. The node count in that note matches the diagram.
- **Fixed:** About lists the version as v2.1.6 and the code name on its own row.
- **Fixed:** From data, the import dialog, and the summaries name ARP and MAC tables with the other inputs. The Mermaid preview on the confirm step shows the flowchart line in full.

## 2.1.5 "Azimuth" - 2026-11-21

First release on the Azimuth line. 2.1.0 through 2.1.4 stay Zenith.

- **Added:** Import reads a Lucid CSV of shape data or Lucid JSON, and a Visio `.vsdx` drawing, into a Mermaid flowchart. Each page can be its own diagram, or you pick one page. Shapes with no text and connectors with a missing end are listed. A free end is a stub. Older `.vsd` and `.vss` files ask you to save as `.vsdx`. A large result still offers the hub layouts (#258).
- **Changed:** From data splits **Routing table (L3)** from **ARP and MAC tables (L2)**. The layer 2 source draws switches and places hosts from the MAC table. A port with many MACs is an uplink stub. ARP alone asks for a MAC table. A `.route` file that already mixes both still refreshes. Layer 2 files are `.arpmac`.
- **Changed:** **Your diagram reflects your data** is shown for every From data source, with a tip that opens that source's section. **Don't show again** still remembers each source on its own.
- **Changed:** **Syntax reference** is in **Your space**, after Dashboard and Diagram health. The Reference section is gone. The command palette and the editor link use the same name and still open `/reference` in a new tab.
- **Fixed:** Lucid and Visio import accepts the file upload. The import dialog states the 4 MiB limit for those files. The Visio sample is a normal zip with two pages.
- **Added:** The Docker install docs show a sample `compose.yaml` and explain each key, the `.env` placeholders, a bind mount owned by uid 1001, and the everyday Compose commands.

## 2.1.0 "Zenith" - 2026-11-21

First release on the Zenith line.

- **Changed:** From data labels the first source **Auto-detect**. A paste that matches none of the supported inputs says so and lists them. Choosing **Routing table** still names the Cisco formats it accepts. The large-diagram radios sit on the same row as their labels.
- **Added:** From data accepts a Cisco IOS, IOS-XE, or NX-OS `show ip route` paste from several devices. Prompts split the devices. Connected and local routes supply subnets. A matched next hop is an adjacency. Many prefixes behind one next hop become one edge with a prefix count. An unmatched next hop is an unknown-next-hop stub. One device still draws, with a note. ARP plus a MAC address table can place hosts on switchports, or as counts per port or VLAN. ARP alone does not infer links. A port with many MACs is an uplink. The paste uses the same 4 MiB limit as the other From data sources. CDP and LLDP are unchanged (#257).

## 1.8.19 "Meridian" - 2026-11-21

Patch on the Meridian line. The code name stays Meridian.

- **Fixed:** Save baseline Name and Note follow the app theme in dark, light, and the default theme. Typed text, the placeholder, and the focus ring stay readable (#251).
- **Fixed:** Compare stays inside the window. The title, From and To, and the view choices stay put, and Export and Back to history stay visible. The comparison scrolls inside the modal. From, To, and the picture follow the theme (#254).
- **Fixed:** Side by side scales each diagram to its column and colours added, removed, and changed nodes and links to match the legend (#253).
- **Fixed:** Text compare names From as the older side and To as the newer side, with the version label and time, and colours added, removed, and changed lines to match the legend (#255).
- **Fixed:** Move to trash, delete permanently, empty trash, and the reload warning use a themed dialog. Escape cancels, Enter confirms, and a destructive action uses the danger button (#252).

## 1.8.18 "Meridian" - 2026-11-21

Patch on the Meridian line. The code name stays Meridian.

- **Added:** Import recognizes a file by its contents. Mermaid, including a `.txt` paste and a Markdown `mermaid` fence, is imported as a diagram. CSV, JSON, CDP, LLDP, and network JSON open in From data. A style-preset JSON file opens in Style presets. Lucidchart is recognized from its product name or from pages of block shapes (`FreehandBlock`, `ProcessBlock`, and other names ending in `Block`) and lines (`endpoint1`/`endpoint2`, `from`/`to`, or `source`/`target`), whether those lists are arrays or id-keyed objects, so that export is not sent to From data. Network JSON and a plain nodes-and-links file still open in From data. draw.io and Visio are recognized from their file structure. PlantUML, Graphviz, D2, Excalidraw, and images are named and left unsupported. Anything else says it is not a recognized format (#248).
- **Changed:** About sits in the top-right header next to Support. On a narrow dashboard it stays in a bar above the sidebar, so it is on screen without scrolling. The sidebar no longer has an About row. The tooltip uses the running version (#249).

## 1.8.17 "Meridian" - 2026-11-21

Patch on the Meridian line. The code name stays Meridian.

- **Added:** A diagram of about 200 nodes or more shows the node count and Cancel on the editor preview, in Present, and during export before the draw starts. Cancel during the draw is kept and applied when it returns: the picture is dropped and the editor says the render was cancelled, including over a preview that was already drawn. Leaving Present or fullscreen during the draw does the same. The elapsed time does not tick while Mermaid blocks the page. A smaller diagram stays quiet (#244).
- **Added:** Ctrl+F (Cmd+F on a Mac) in the diagram preview or in Present finds a node by name or id, and by IP, platform, or interface from the data file named on that diagram, in the same folder. Next, Previous, Up, and Down cycle the matches. Esc closes the box. In Present the box sits in the top-right corner. The same shortcut in the code pane stays with the code editor's own find (#245).
- **Added:** From data warns on the preview step when the diagram has 200 nodes or more, or a hub with 50 or more leaf neighbors, and offers Default rank, Compact hub layout, or Radial hub layout before the file is created. Compact and radial write `nerdgram.hubLayout`. A smaller import does not ask (#246).

## 1.8.16 "Meridian" - 2026-11-21

Patch on the Meridian line. The code name stays Meridian.

- **Changed:** **From data** accepts a file up to 4 MiB, up from 512 KB, about 3,000 CDP detail neighbors. A larger paste says it is over 4 MiB. Mermaid `maxTextSize` is 4 MiB and `maxEdges` is 5,000 in the app config, and front matter cannot raise them. Rendered SVGs and thumbnails can be up to 8,000,000 characters. PNG, JPG, and PDF scale down from 2× when the canvas would be too large, and a note says the scale that was used (#240).
- **Added:** Diagram info can set **Hub layout** to a compact grid or radial rings. The choice is stored in the file under `nerdgram.hubLayout`. A hub with hundreds of leaf neighbors then draws roughly square in the editor, Present, and SVG and PNG export. Diagrams that leave it unset stay on the usual rank layout (#242).

## 1.8.15 "Meridian" - 2026-11-20

Patch on the Meridian line. The code name stays Meridian.

- **Fixed:** Renaming the open diagram from the editor header no longer says it is open in another window. The lock moves to the new path, the address updates, and unsaved edits stay in the editor. A second window is still blocked. Dashboard rename is unchanged (#227).
- **Fixed:** Present **Fit** cycles page, height, and width, so a wide diagram on a phone can be read and panned sideways. A pinch zooms around the fingers, one finger pans while zoomed, and a double-tap switches between fit and 100% at that point. A wide diagram in portrait shows a dismissible rotate hint under the diagram (#236).
- **Fixed:** Present **Fit height** and **Fit width** stop at 200%, so a short wide diagram no longer opens past 800% and fills the screen with one arrow. **Fit** skips a mode that matches the whole page, or that would only hit that cap (#236).

## 1.8.14 "Meridian" - 2026-11-20

Patch on the Meridian line. The code name stays Meridian.

- **Fixed:** The bookmark drop line is drawn over the list, so a row's top edge no longer flickers or misses the drop. No line is shown when the item would stay where it is, and the before, after, and inside zones keep a little extra room so the target does not flip on a small pointer move. Sidebar bookmarks, folder drags, and Settings → Bookmarks all use it (#232).
- **Fixed:** Bookmark **Actions** opens over the list, so the rows below stay put. With one menu open, one click on another row's **Actions** switches to that menu. Escape closes the menu and returns to its button (#233).

## 1.8.13 "Meridian" - 2026-11-20

Patch on the Meridian line. The code name stays Meridian.

- **Fixed:** Dragging a bookmark or a bookmark folder no longer changes the list height when the drag starts. Drop targets highlight with an outline, the end of a list stays a small drop area, and the bookmark box scrolls when the pointer is near its top or bottom. The same bookmark can be moved again, including into the lowest folder. Settings → Bookmarks uses the same drag (#228).
- **Fixed:** **Export as** shows **Lab and automation** when the diagram has no network JSON. Those entries are disabled, with a note that points to **From data**. A diagram that has network JSON exports as before (#229).

## 1.8.12 "Meridian" - 2026-11-19

Patch on the Meridian line. The code name stays Meridian.

- **Fixed:** A lab or automation export that returns warnings shows them in a dismissible note after the file downloads, for example **Exported containerlab topology, 6 things to review**. An export with no warnings adds nothing (#219).
- **Fixed:** A broken settings block is reported once. The editor, the preview, Diagram health, Diagram info, and Present say **Settings error**, and the parser detail stays in a tooltip. Each problem shows **Line N, column M** once. Needs attention counts the diagrams in its list, and a row separates errors and warnings, for example **1 error · 2 warnings** (#220).
- **Fixed:** Present controls stay on one row at a phone width, with rotate, title, and full screen under **More**. The bar sits under the diagram so fit uses the space above it. The editor preview toolbar stays on one row at a desktop width (#221).
- **Fixed:** The sidebar has a **Folders** heading above the folder tree, so those folders are not read as part of Trash. Bookmarks **New folder** lines up with the other sidebar actions (#222).
- **Fixed:** The browser tab names the page. The editor tab is the diagram name, and Present is **Present ·** that name. Renaming the file or opening another page updates the tab (#223).
- **Fixed:** On the dashboard, the command palette can present a diagram with **Present:** and the diagram name (#224).

## 1.8.11 "Meridian" - 2026-11-19

Patch on the Meridian line. The code name stays Meridian.

- The dashboard warning pill updates after mute, unmute, or another edit, in grid and list view, without opening Diagram health. `GET /api/diagram-lint/summary` re-checks only the diagrams that changed and patches those counts. A check that already started cannot publish the pre-edit result as current. Diagram health still runs the library-wide check, and the server runs that check once at startup so edits made outside NerdGram are included after a restart (#216).

## 1.8.10 "Meridian" - 2026-11-19

Patch on the Meridian line. The code name stays Meridian.

- The list uses the same labels as the grid. A diagram Mermaid cannot parse says **Parse error**, with the same red pill and red border. A diagram whose only error is a broken settings block says **Settings error**. The tooltip names that block as front matter and gives the line when the file has one. Unmuted warnings stay a yellow pill. Muted warnings stay hidden. (#213)
- A card and a list row for that settings error also say **Settings need a fix**. They do not say **Front matter needs a fix**. The tooltip still names the settings block (front matter) and the line. (#213)

## 1.8.9 "Meridian" - 2026-11-19

Patch on the Meridian line. The code name stays Meridian.

- Bookmark folders can be nested. An older bookmarks file still loads, and a missing or unknown parent is the top level. Dragging a bookmark into a folder no longer snaps it back to the top level. Dragging also reorders within a folder and across folders. While a bookmark is dragged, the top level and each folder, including an empty or collapsed one, grow a taller drop zone. Settings → Bookmarks no longer has a Reload button (#206, #208).
- Bookmark folders can be dragged in the sidebar and in Settings → Bookmarks. The middle of a folder row nests the folder you are dragging, and the row highlights. The top or bottom edge reorders it among the folders beside it, with the same insertion line as a bookmark. Dropping it on the top level moves it back there. A drop on the folder itself, or on a folder inside it, is refused and does not highlight. Actions → Move… still moves a folder from the keyboard (#210, #212).
- A diagram card with an error, including a parse error, keeps the red pill and uses that same red for the card border. Unmuted warnings show a yellow pill and a matching yellow border. Muted warnings and a clean diagram stay plain. The card reads the workspace check summary. A diagram whose only error is a broken YAML header says **Front matter error** on the grid and in the list, and it does not say **Parse error**. The thumbnail still draws the diagram when the body can be drawn with the broken header left out (#207, #208, #211, #212).

## 1.8.8 "Meridian" - 2026-11-18

Patch on the Meridian line. The code name stays Meridian.

- **Fixed:** SVG and PNG render on the linux/arm64 image with Debian's native chromium. The image sets `PUPPETEER_EXECUTABLE_PATH` to `/usr/lib/chromium/chromium`. Chrome for Testing does not publish a linux-arm64 headless shell, and the file Puppeteer downloaded was an x86-64 binary. linux/amd64 still uses chrome-headless-shell. A renderer that fails to start is logged with the launch error. CI renders inside the built image for linux/amd64 and linux/arm64 (#202, #204).
- `nerdgram_duplicate` takes an optional `to` path. The copy is written there, and a path that already exists is **409**. Omitting `to` still uses `Name (copy)`. `POST /api/v1/diagrams/duplicate` accepts the same field (#203, #204).
- MCP tool calls accept an extra argument such as `_rationale` and ignore it (#203, #204).
- MCP docs name `netclaw mcp permissions`, show a Docker stdio command, and say a loopback `POST /api/tokens` can be called by any local process. NetClaw's "not granted to any audience" warning is expected on the Personal posture (#203, #204).

## 1.8.7 "Meridian" - 2026-11-18

Patch on the Meridian line. The code name stays Meridian.

- **MCP server.** `/mcp` is streamable HTTP and `nerdgram mcp` is a stdio proxy to `/api/v1`. An automation token lists, reads, lints, renders, creates, and updates diagrams. A read token sees only read tools. PNG render returns a file path, not base64 (#199, #200).

## 1.8.6 "Meridian" - 2026-11-18

Patch on the Meridian line. The code name stays Meridian.

- The roadmap ends with one Future ideas section. That section adds network snapshot diff, failure what-if, and design rules as code (from #182). The See also list at the end of the roadmap is removed.

## 1.8.5 "Meridian" - 2026-11-18

Milestone release. The code name for 1.8.y is Meridian. 1.7.y stays Navigator. This release includes the 1.8.0 export framework and the 1.8.5 export targets. There was no separate 1.8.0 release.

- **Fixed:** The server starts when a diagram in the data folder cannot be read. The log names that file. Search, sync, and link checks skip it instead of stopping (#194).
- **Fixed:** Diagram health uses the same sidebar and divider as the dashboard, so the findings fill the window (follows #191, #193).
- **Fixed:** A diagram that cannot be read no longer fails the dashboard diagram list, the tag list, or Repair links. The file is listed as unreadable and the rest of the library is still returned (#193).
- **Fixed:** **Lab and automation** appears when a sibling `.network.json` exists. Exporting from the diagram path reads that file on the server. `/api/file` still accepts only `.mmd` (follows #184, #193).
- **Export as** can write a lab or inventory file from a diagram that has network JSON beside it. `nerdgram export <target>` does the same with the server down. Targets are one file each under `server/src/exporters/`. pyATS, containerlab, CML, Ansible, Nornir, GNS3, and EVE-NG are included. Passwords and images are `CHANGE_ME`. Nothing is contacted. `nerdgram export <folder> -o dir/` is unchanged (from #184, #185, #186, #187, #188, #189, #190).
- The folder tree has **Expand all** beside **Collapse all**, as one control. A disabled action stays in place (from #183).
- **Diagram health** is a page at `/health`, linked under Dashboard. The library-wide check runs when that page opens or when **Check again** is clicked. The dashboard does not call it. Needs attention reads `GET /api/diagram-lint/summary` and says when the library was last checked, or that it has not been checked. A second check of an unchanged library does not re-parse the files (from #191).

## 1.7.5 "Navigator" - 2026-11-18

Milestone release. The code name for 1.7.y is Navigator. 1.6.y stays Galileo. This release includes the 1.7.0 translator framework. There was no separate 1.7.0 release.

- `nerdgram convert <source>` and `POST /api/v1/convert/<source>` turn a saved export into canonical network JSON. Each translator is one file under `server/src/translators/` and is discovered from that directory. NetBox and LibreNMS are the first two. They store no credentials and make no outbound calls. `GET /api/v1/translators` lists the installed modules (from #165, #166).
- More translators read a saved export from Nautobot, SolarWinds Orion, Observium, Netdisco, Zabbix, Cisco Catalyst Center, Meraki Dashboard, Cisco pyATS, PRTG, Terraform `show -json`, and Batfish question JSON. Each one is its own file. None of them store a credential or call the source. A link can set optional `inferred`. `true` draws a dashed edge. Files that omit it stay on `schemaVersion` 1 and draw solid edges. **From data** lists the installed translators, shows mapper warnings before save, and can hide the data-completeness note per translator (from #167, #168, #169, #170, #171, #172, #173, #174, #175, #176, #177, #178).

## 1.6.1 "Galileo" - 2026-11-18

Patch on the Galileo line. The code name stays Galileo.

- `GET /api/v1/schema/network.json` and `GET /api/v1/schema/graph.json` set `$id` from the host and port of the request. The files in `docs/schema/` keep `http://127.0.0.1:8787/...`. The Host check is unchanged. A foreign Host is still **403** (from #153).
- Bug reports and feature requests use the forms in `.github/ISSUE_TEMPLATE/`. Blank issues are off. Pull requests start from `.github/pull_request_template.md` (from #154).
- `SECURITY.md` is the vulnerability reporting policy. Fixes go to 1.6.x. The security model stays in `docs/security.md` (from #155).
- `docs/faq.md` answers the questions that come up first and links to the longer pages (from #156).
- The README and the docs index link [Discussions](https://github.com/NetworkNerd1337/NerdGram1337/discussions). `.github/DISCUSSION_TEMPLATE/q-a.yml` is an optional Q&A form. Turning Discussions on is a repository setting (from #157).
- The README's opening paragraph describes the local, code-first Mermaid app and the generate and export behavior that 1.6.x ships (from #158).
- `docs/images/social-preview.png` is the 1280×640 social card. `scripts/make-social-preview.py` regenerates it. The script is not in the npm package or the Docker image. Uploading it as the repository social preview is a setting (from #159).
- **Mute warnings** in the editor hides that diagram's warnings everywhere they were listed, including the dashboard counts, Needs attention, and `nerdgram lint`. The file keeps `%% nerdgram: warnings=muted`. Errors are not muted (from #160).
- The sidebar edge can be dragged. The width is saved in this browser, a double-click or Home or Enter restores 280 pixels, and a narrow window hides the divider. Bookmark actions sit behind **Actions** so the name stays readable (from #161).

## 1.6.0 "Galileo" - 2026-11-18

Minor release. The code name for 1.6.y is Galileo. 1.5.y stays Compass. The public schema routes and the campus push sample are in this release.

- The OpenAPI document omits an empty `required` list, types the nullable baseline `revision`, and references `Error`, `NetworkDocument`, and `GraphDocument` with `$ref` so a generated client can type them. `npx @redocly/cli lint` on the served document reports no errors (follow-up to #148).
- `GET /api/v1/openapi.json` now has response schemas, request examples, and the network document as the `NetworkDocument` component. `groupBy` lists platform, capability, vrf, site, and role. Upsert is the create-or-update call in that document.
- `GET /api/v1/schema/network.json` serves `docs/schema/network.schema.json` with no token. The `$id` is `http://127.0.0.1:8787/api/v1/schema/network.json`. Host checks still apply. `GET /api/v1/schema/graph.json` serves the generic nodes, edges, and links schema. No document fields were added.
- `docs/samples/push-campus.sh` previews and upserts the campus network sample. The first run creates the diagram. The next run updates it. A crontab line is in `docs/samples/push-campus.cron`.
- Code names change at each named milestone. 1.5.x stays Compass. 1.6.x is Galileo. 1.7.y, including 1.7.0 and 1.7.5, is Navigator. 1.8.y, including 1.8.0 and 1.8.5, is Meridian. 2.0 is not named yet. The `codenames` map in `package.json` is that list. 1.0.y through 1.4.y stay Atlas.

## 1.5.1 "Compass" - 2026-11-17

Patch on the Compass line. The code name stays Compass. Long flowchart labels keep their padding, a failed render reports a status, and a diagram can save and apply a named style preset.

- Flowchart node labels keep inner padding in the preview, in presentation, and in SVG and PNG exports when a line is a long address such as `2001:db8::1/128`, in the light and dark themes. A label with a line break still shows every line. Edge-label padding is unchanged (from #144).
- `nerdgram render --json` reports a status when a render fails. An SVG that would not parse exits 1 with `"status": 500` and the error, the same failure `POST /api/v1/render` returns as **500**. A failure with no HTTP status uses `"status": "error"` (from #143, #142).
- Named style presets can be saved from Diagram info, applied to a diagram, and set as the default for new diagrams. Applying a preset copies its theme, look, layout, font, colors, and related options into that diagram's file, so the diagram still renders the same way without the preset. Custom fonts suggest families already used in the workspace, and theme color fields show swatches of colors the diagrams already use (from #116). A preset does not change `flowchart.wrappingWidth`.

## 1.5.0 "Compass" - 2026-11-17

Minor release. The code name for 1.5.0 through 1.9.x is Compass. 1.0.0 through 1.4.x stay Atlas.

- Multi-line edge labels keep every line. Side padding is on the label text, not the inline wrapper that was clipping the last line. SVG and PNG from the API and `nerdgram render` are well-formed XML, including labels that contain a line break and diagrams with a `click` line. A render that does not parse fails instead of writing a broken file (from #139).
- The editor divider reports a whole-number value at its limits. Resizing the window clamps only the panes on screen and does not replace the saved split (from #140).
- Network JSON validation errors name the field path, for example `/devices/0/serial`, and ask you to fix the fields listed before creating, updating, or refreshing. CSV and other row-based imports still name the row (from #135).
- Edge labels in the editor preview, presentation, and SVG and PNG exports have a few pixels of side padding in the light and dark themes. The label text and the Mermaid source stay the same (from #136).
- The divider between the code pane and the preview can be dragged. The split is remembered in this browser, a double-click puts it back, and arrow keys move it. A narrow window still stacks the panes (from #137).
- Refreshing a diagram after this upgrade draws `device.platform` on the device and `interface.description` on the Layer 2 link when the file already set them (from #126). A file that omits those fields draws the same diagram as before.
- `POST /api/v1/generate/upsert` creates a generated diagram, or updates its generated block and the sibling data file when that path already exists (from #128). Notes outside the generated markers stay. `POST /api/v1/generate` is still create-only and returns **409** when the path exists. `nerdgram generate` calls upsert. `--create-only` keeps the **409**.
- A clean GitHub pull no longer pushes an empty commit. A pull or conflict resolution that leaves the files matching the latest commit is not treated as a local edit, and NerdGram does not create a commit whose tree matches its only parent. An edit made after a pull still becomes a commit.
- Network JSON stays on `schemaVersion` 1 and adds optional `device.model`, `device.diagram`, `interface.speed`, and a link `label` (from #127). The model is written under the device name. A child diagram path becomes a click line. Speed and the link label are written on the edge when they are set. `docs/samples/network/campus.network.json` omits them and draws the same views. Unexpected properties are still errors.
- Network diagrams draw `device.platform` under the device name, and `interface.description` on the Layer 2 link when that text is set (from #126). Layer 2 group-by can be platform, along with site and role. A file that omits those fields draws the same diagram as before.
- Network JSON has a compatibility policy (from #125). An additive optional field stays on `schemaVersion` 1. A change to a field's meaning bumps `schemaVersion` to 2. The schema stays closed, so an unexpected property is still an error. A file that uses a key added in NerdGram 1.5 needs that release or a later one. A file that omits the new key keeps working. The policy is in `docs/schema`, in Generate from data, and in the description of `docs/schema/network.schema.json`.

## 1.4.8 "Atlas" - 2026-11-17

Patch on the Atlas line. The code name stays Atlas. GitHub sync can push the first commit, report a failed connect, and refresh a Device Flow token. Settings walks through the OAuth app. An empty Unreleased list says there is nothing pending.

- GitHub sync sends the git HTTP token as Basic `x-access-token` and keeps Bearer for the REST API. A git HTTP 401 or 403 is an authorization failure. Connect and sync failures stay on the sync status, and the log line is the error code plus a message with no token.
- An OAuth app that expires user tokens can keep syncing. The refresh token and the expiry times stay in the mode `0600` token file. Device flow refresh does not need a client secret. A token that does is refreshed only when `NERDGRAM_GITHUB_CLIENT_SECRET` is set. Otherwise the status asks you to connect again.
- Settings explains GitHub sync with a short setup list and a status line: not set up, signed in, connected, or needs attention.
- An empty Unreleased section is `_No unreleased items._`. Cutting a release moves the notes into the version section and puts that line back. The GitHub Release notes skip it.

## 1.4.7 "Atlas" - 2026-11-17

Patch on the Atlas line. The code name stays Atlas. Exports use the diagram theme and background. Favorites are Bookmarks, and the sidebar opens with Your space. The template gallery is grouped by category. Create flows ask for a file name, and Diagram info suggests tags already used in the workspace.

### Themed exports, the syntax reference, and bookmarks

From #112 (#107).

- SVG, PNG, JPG, and PDF exports use the diagram's theme and background, the same colors as the editor. PNG can still be saved transparent from the export menu.
- SVG and PDF are drawn again with SVG text labels, so flowchart words are in the file and not only in an HTML label. If that PDF cannot be built, the PDF is the same picture as the PNG.
- **Open Syntax Reference Library** opens the syntax reference in a new tab. The dashboard or editor stays where it was.
- Favorites are Bookmarks. An older list in `.meta/favorites.json` is kept. Bookmarks can sit in folders. **Move up** and **Move down** reorder a bookmark among the others in the same folder, and the same buttons reorder folders. **Manage** opens the bookmarks settings. A bookmark whose file is gone is marked **Missing** and can be removed. Deleting a bookmark folder keeps the bookmarks and moves them to the top level.

### Template gallery

From #112 (#108).

- The gallery is one section per category, in this order: Network, Software, Internet & Cloud, Security, OT & Industrial, Data Center, Operations & Planning, then User created. Every category is shown, including one with no templates. An empty section says **No templates here yet.** User created also says to open a diagram and choose **Create as template**.
- Shipped templates stay read-only. They have no Edit, Rename, or Delete. A request to change a shipped template answers **403**.
- **Create as template** saves a copy of the open diagram under User created, in the data directory's `.templates` folder. The original diagram is not changed. The category is always User created.

### File names and refreshing diagram checks

From #112 (#109).

- **New diagram**, **Paste Mermaid**, **From data**, and **Use template** ask for a **File name** before the `.mmd` file is written. An empty name is not saved as `Untitled.mmd`.
- Click the file name in the editor header, or run **Rename file** from the command palette, to rename the file in place. That does not change the front matter title, and renaming the title does not rename the file.
- Diagram checks and **Needs attention** share one workspace check. Moving a diagram to Trash, restoring it, deleting it, renaming it, or creating one runs that check again. It does not poll.

### Your space

From #112 (#110).

- **Your space** in the sidebar is, from top to bottom, Dashboard, Recent, Bookmarks, Needs attention, Trash, then the folder tree.
- Recent is the last 10 diagrams opened in this browser. It is stored in the browser, not on the server. A rename or move keeps the row. A deleted or trashed diagram drops off. **Clear** empties the list.
- Needs attention opens a dashboard list of diagrams with check problems, broken links, or files that could not be read. The count is hidden when nothing needs attention.

### Subgraph ids in diagram checks

From #112 (#111).

- A link to a subgraph id is not flagged as an unlabeled endpoint. That includes `subgraph ID`, `subgraph ID["Label"]`, `subgraph "Title only"`, and a subgraph inside another.
- A real typo still warns. A case-only mismatch, such as `SouthBound` against `Southbound`, still warns, and the message names the closest id when there is one.

### Tag autocomplete

From #112 (#113).

- The tag field in **Diagram info** suggests tags already used in the workspace, from `GET /api/tags`. Each row is a stored spelling and how many diagrams use it. Trash is left out. The dashboard tag filter uses the same list.
- A prefix match comes before a match later in the word, and a more-used tag comes before a rarer one. If you type a different case of a tag that already exists, that existing spelling is offered first.

## 1.4.6 "Atlas" - 2026-11-17

Patch on the Atlas line. The code name stays Atlas. A new token is shown with Copy, and revoked tokens can be deleted. The editor breadcrumb ends in the file name and returns to that diagram's folder. Cards and the header lead with the file name, and Diagram info is one button.

### Automation tokens and folder cards

From #105 (#102).

- A new token is shown once, in a highlighted panel with **Copy** and **Done**. The server still stores only a hash, and it does not write the token to the log.
- **Delete** removes one revoked token. **Clear revoked** removes all of them after you confirm. An active token has to be revoked before it can be deleted. Deleting a revoked token does not make it work again.
- A folder card counts the diagrams and subfolders directly inside it, for example **0 diagrams · 2 folders**. A folder with no subfolders shows only the diagram count. The count is not a total of everything nested further down.

### Editor breadcrumb and folder tree

From #105 (#103).

- The editor header is the folder path and the file name, without `.mmd`. Each folder is a link to that folder on the dashboard. The file name is not a link. A long path collapses the middle folders to an ellipsis.
- The logo leaves the editor for the folder that contains the diagram. A diagram at the root returns to the dashboard root. If that folder is gone, the link opens the nearest folder that is still there.
- In the sidebar, a folder that contains another folder has a chevron. **Collapse all** closes every branch except the folders you need to see the one you have open. The choice is saved in this browser. Opening a folder expands the folders above it so the current one stays visible.

### File names, fonts, and diagram info

From #105 (#104).

- Font family is a preset list: **Default**, **System UI**, **Sans-serif**, **Serif**, **Monospace**, and **Custom…**. Custom keeps the spaces you type and saves when you leave the field or press Enter.
- Cards and the editor header lead with the file name, without `.mmd`. A different front matter title is a muted second line. A title that matches the file name does not repeat. The rendered diagram and **Present** still use the title.
- **Diagram info** in the editor header opens and closes the panel, and it stays marked while the panel is open. The preview toolbar no longer has **Edit info**.

## 1.4.5 "Atlas" - 2026-11-17

Patch on the Atlas line. The code name stays Atlas. Check for updates reports on every click, including when GitHub is offline, rate-limits the check, or a TLS certificate fails, and a TLS failure links to Corporate TLS inspection. The roadmap adds a 1.7.5 Batfish translator and a translator picker with a data-completeness notice.

### Update checks

From #100 (#99).

- **Check for updates** shows a busy state, then the result or the error, on every click, including when that error is the same as the last one.
- The failure is one of three classes. GitHub could not be reached. GitHub rate-limited the check. A TLS certificate failed. Certificate errors (`SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `CERT_HAS_EXPIRED`, and `DEPTH_ZERO_SELF_SIGNED_CERT`, including when the code is on `error.cause`) say a proxy or TLS inspection on this network is likely intercepting HTTPS, and link to Corporate TLS inspection.
- Corporate TLS inspection explains that update checks and GitHub sync run inside the container, why a proxy such as Zscaler fails there, and how to mount the corporate root PEM read-only with `NODE_EXTRA_CA_CERTS` (`docker run` and Compose). It does not turn TLS verification off.
- **Check for updates** is a secondary button, with a muted fill, a border, and ink text, so it reads as a button on the dialog in Light and Dark. The automatic-check and prerelease checkboxes sit on one row with their labels.

### Roadmap

From #98.

- **1.7.5-k Batfish.** The translator reads exported Batfish or pybatfish question JSON (interface properties, IP ownership, VLAN and switched-VLAN properties, and layer-3 edges) into canonical network JSON. NerdGram does not run Batfish and does not parse device configs. Config-only output draws the routed view. Layer 1 and Layer 2 links are inferred or missing unless a `layer1_topology.json` is added to the snapshot upstream. Inferred links stay marked inferred. An unresolved neighbor is a placeholder node. The translator never invents a link.
- **1.7.5-l Translator picker.** On the generate-from-data paste screen, a picker lists installed translator modules from the registry. Choosing one sets that tool's format hint and placeholder. Paste and file upload both call `POST /api/v1/convert/<source>`. When a translator is selected, a data-completeness notice titled **Your diagram reflects your data** sits above the input. **Translator tips** links to that translator's docs. **Don't show again** is remembered per translator.

## 1.4.4 "Atlas" - 2026-11-16

Patch on the Atlas line. The code name stays Atlas. Diagram checks handle a file that cannot be read, the dashboard card and the editor say Can't read file with Retry, and the team use docs say synced folders are not supported for team locks.

### Unreadable diagram files

From #96 (#95).

- `GET /api/diagram-lint` and `GET /api/v1/lint` read each diagram on its own. A file that cannot be read is listed with a short explanation, and the other diagrams are still checked. The Diagram checks panel shows that explanation in plain words. EIO, EACCES, EPERM, ENOENT, EBUSY, and ETIMEDOUT each have their own sentence.
- A dashboard card and the editor say **Can't read file**, with the reason and **Retry**, when the file cannot be read. **Parse error** stays the badge for a diagram Mermaid cannot draw. Lock holder details stay on the **423** lock.
- Team use docs say that iCloud Drive, OneDrive, Dropbox, and Google Drive are not supported for team locks. Use an SMB or NFS share, or GitHub sync.

## 1.4.3 "Atlas" - 2026-11-16

Patch on the Atlas line. The code name stays Atlas. The code pane scrolls inside its frame, the preview pans and zooms with Fit, and Settings can set Appearance to Light, Dark, or Match system.

### Editor scrolling, preview pan and zoom, and appearance

From #93 (#92).

- The code pane scrolls inside its frame. The wheel, the scrollbars, a trackpad, and the keyboard move through a long diagram, and the caret stays in view. This holds with the info panel open or closed, and in a narrow window.
- The preview pane drags to pan, and the wheel zooms toward the pointer. **Fit** on the preview toolbar resets pan and zoom. The zoom percent sits beside it. Typing does not snap the view back.
- **Appearance** on the settings page is Light, Dark, or Match system. Match system is the default. The choice is stored in this browser. The dashboard, sidebar, settings, dialogs, the reference, and the editor follow it. A diagram's own theme, look, and layout are unchanged.

## 1.4.2 "Atlas" - 2026-11-15

Patch on the Atlas line. The code name stays Atlas. Fixes from 1.4.0 testing print the CLI version and flag help, reject a bad folder, path, or view, keep generated descriptions and replace undo honest, and correct network views, Host and sync settings, editor lock retries, and the npm 11 Puppeteer note.

### Fixes from 1.4.0 testing

From #88 (#87).

- `nerdgram --version` prints the version, and `--help` lists `--vlan`, `--include-down`, `--group-by`, `--url`, `--token`, and the `--json` object. `refresh` rejects `--view`. A local file passed to `render --server` says to drop `--server`.
- Creating a folder that already exists is **409**. A move into the current folder is **409**. Whitespace-only names and names with a drive letter or other invalid path characters are rejected. A rename updates an automatic `Generated from <path>` description. A second replace undo says already undone.
- The Generate direction list has one Top to bottom choice. VRF grouping keeps a multi-VRF device in a subgraph named for those VRFs. A named native VLAN is shown with its name. The same address on two devices is a warning.
- A relative Diagram folder says an absolute path is required. `/api/host` reports `savedHosts` next to `effectiveHosts`, and the fields are documented. A missing template says the template was not found. Repair links stays disabled when nothing matches. Sync connect with no account is `not_connected`. An empty client ID clears a saved one.
- A lock retry while another window holds the diagram does not log a **423** each time. Sidebar Settings links to Diagram folder and Instance name. The CLI docs note the npm 11 `allowScripts` warning for the Puppeteer postinstall.

## 1.4.1 "Atlas" - 2026-11-15

Patch on the Atlas line. The code name stays Atlas. The README is a short overview, and the guides are pages under `docs/`. Fixes from 1.4.0 testing keep a fresh install's git tree clean, return JSON for a bad request body, and correct shared data files, editor locks, the preview, a loopback Host, CLI errors, the syntax reference, dialogs, and long file names.

### Documentation

From #83 (#82). The README is a short overview. Install, features, the API, the CLI, and the other guides are pages under `docs/`.

### Fixes from 1.4.0 testing

From #85 (#84).

- `npm run install:all` leaves the git tree clean. The verify job fails if an install changes a lockfile.
- A malformed JSON body returns **400** and a body over 5 MB returns **413**, both as `{error, code}`. The server log is one line, with no stack and no absolute path. `npm start` does not set `NODE_ENV`.
- Deleting a diagram with `deleteData` keeps a data file that another diagram still uses. The API response and the dashboard name that diagram.
- The editor lock alert clears as soon as this window gets the lock. A stale or taken-over lock records a new open time.
- Diagram info and a long source keep the preview in view. The preview uses the width of its pane.
- A saved or effective Host on another loopback address, such as `127.0.0.2`, is an allowed origin. Other origin checks are unchanged.
- `nerdgram generate` and `nerdgram refresh` print the row and field errors the API returns, in text and in `--json`.
- The Syntax Reference no longer shows the source and license comments or a repeated title. The upstream link stays on the page.
- Escape closes a dialog. The Move dialog focuses its folder list. An error banner sits above an open dialog.
- A file name the filesystem cannot store returns **400** with a name-length message. A long diagram path no longer makes the lock filename too long.

## 1.4.0 "Atlas" - 2026-11-15

Minor release on the Atlas line. The code name stays Atlas. Two installs can share one diagram folder, with instance-aware file locks, a Diagram folder setting, and team use docs. A vendor-neutral network JSON file draws a Layer 3 subnet view or a Layer 2 VLAN, trunk, and LAG view. Host is stored per instance, and the campus sample connects the Layer 2 uplinks.

### Team use

From #78 (#77). Instance-aware editor locks for a shared diagram folder. Each install keeps an instance id and an optional instance name in its own startup config, not in the shared folder. Lock files record the instance id, instance name, and hostname. A lock from another instance is judged by heartbeat age. The pid check stays for this instance, and for older lock files that have no instance id. A second instance is told who has the diagram, in the **423** body, in `nerdgram`, and in the existing editor lock banner.

The Diagram folder setting stores `NERDGRAM_DATA_DIR` in that same startup config. An external `NERDGRAM_DATA_DIR` stays the source of truth and the field is read-only. Docker stays read-only and points at the volume mount. The field is disabled while GitHub sync is on. GitHub sync itself is unchanged.

The restart note on Host and on Diagram folder shows only while the saved value differs from the value this process started with. After a restart that is running the saved value, the note is gone. The README **Team use** section covers a shared folder, a shared hub, and GitHub sync.

### Host setting

From #80. The Host setting is stored in the instance startup config (`~/.nerdgram/instance.json`, or `NERDGRAM_INSTANCE_FILE`), with the instance id and the Diagram folder. It is not stored in the diagram folder, so installs that share a folder keep their own bind address. An existing `<data>/.meta/listen-host.json` is copied into that config once, when the config has no Host yet, and the old file is left in place and then ignored. `HOST` still wins. Docker is unchanged: the image sets `HOST=0.0.0.0` and the box stays read-only. Saving Host and Diagram folder, then restarting once, applies both. The restart note still shows only until that restart.

### Campus sample

From #80. The campus network sample connects `core-rtr` to the distribution switch and `wan-rtr` to the core on Layer 2 trunks. The Layer 2 view no longer warns that those nodes are defined but never connected. The Layer 3 view is unchanged.

### Network data

From #79 (#74). **From data** accepts a vendor-neutral network JSON file (`.network.json`, `schemaVersion` 1) and draws either a Layer 3 subnet view or a Layer 2 VLAN, trunk, and LAG view. NerdGram does not parse vendor CLI for this, and it does not call an LLM. The caller builds the JSON with the tools they already have. The same input always produces the same generated block. Generate, preview, and refresh take `format: "network"` and `view: "l3"` or `"l2"`. `nerdgram generate --format network --view l3|l2` and `nerdgram refresh` do the same. The data file is stored beside the diagram, and rename, move, duplicate, and delete move it the way they move a CSV. The schema is `docs/schema/network.schema.json`. A campus sample is `docs/samples/network/campus.network.json`.

## 1.3.0 "Atlas" - 2026-11-15

Minor release on the Atlas line. The code name stays Atlas. Settings can choose the address NerdGram listens on, the docs describe that address as a LAN tool port, and the Automation API reference lists every route. The app image is a new portrait.

### Host setting

From #75 (#73). Settings has a Host box. It defaults to `127.0.0.1` and is stored under the data directory, so it is still there after a restart. That default, and a missing file, keep today's loopback bind: `127.0.0.1` and `::1`. A machine IP listens on that interface only. `0.0.0.0` listens on every IPv4 interface, and `::` listens on every IPv6 interface. The box accepts an IPv4 or IPv6 address only. A hostname is not accepted. NerdGram does not restart itself. When the saved value is not `127.0.0.1`, the page tells you to restart NerdGram manually before that address takes effect. Saving `127.0.0.1` again clears that notice.

When `HOST` is set, it wins over the saved value, and the page says so. `HOST=127.0.0.1` is IPv4 loopback only, which is not the same as the saved default. Inside Docker the image sets `HOST=0.0.0.0`, so the box is read-only. Other machines reach the container through the published port. `127.0.0.1:8787:8787` keeps the tool port on the host loopback. `<lan-ip>:8787:8787` publishes that address. The container does not see the host's LAN addresses, so those callers need `NERDGRAM_ALLOWED_HOSTS`.

A saved machine IP is accepted as a `Host` name, including `IP:port` on the API port. `0.0.0.0` and `::` are not Host names. At startup NerdGram allows the machine's non-loopback interface addresses instead, so a caller can use any of those IPs without adding them to `NERDGRAM_ALLOWED_HOSTS`. Loopback names (`localhost`, `127.0.0.1`, `::1`) stay allowed. Names in `NERDGRAM_ALLOWED_HOSTS` are merged in. A DNS name still belongs there.

### LAN tool port

From #75 (#73). The README and the CLI docs call the API a tool port: a conduit other programs on a network you trust can call on demand, not an always-on server for many users. The default bind stays loopback. The docs say what publishing the port opens, and the full set of changes a Node install and a Docker install each need before a LAN call succeeds.

### One call builds the whole diagram

From #75 (#73). `generate` and `refresh` each send the complete data for the diagram. A later call replaces the generated block. It does not add one device at a time. The workspace path is the id a refresh uses. The docs include a CDP example that posts `show cdp neighbors detail` for two devices in one call, then refreshes that same path. Notes outside the generated markers stay. The previous diagram is kept as a revision.

### Endpoint reference

From #75 (#73). The Automation API section lists every `/api/v1` route in one table: method, path, token scope, what a success returns, and the main fields. `docs/cli.md` maps each route to the `nerdgram` command that calls it. A test reads that table and that map and fails when either one drifts from the routes the server serves.

### App image

The header, the About panel, and the browser icon use a new portrait of NetworkNerd1337.

## 1.2.2 "Atlas" - 2026-11-15

Patch on the Atlas line. The code name stays Atlas. Clicking an object in the preview jumps the editor to the line that drew it.

### Click to source

From #71 (#70). A click on a rendered object in the preview puts the caret on the source line that defined it and scrolls that line into view when it is off screen. If the line is already on screen, the editor does not scroll. This covers a flowchart node, edge, edge label, and subgraph; a sequence participant and message; a class, a class member, and a relation; a state and a transition; and an ER entity, an attribute, and a relationship. The line the caret is on has a soft background highlight. The tint stays light enough that syntax colors stay readable, in the dark editor and on a light editor surface, and it stays on whichever line the caret is on while you type or click. A click that cannot be tied to one statement does nothing. Dragging, a linked-diagram click, and presentation mode behave as before.

## 1.2.1 "Atlas" - 2026-11-14

Patch on the Atlas line. The code name stays Atlas. The dashboard list of diagram findings is quieter and starts closed.

### Diagram checks

From #68 (#67). The panel that was titled **Workspace problems** is now **Diagram checks**. It is closed the first time you visit, and this browser remembers whether you left it open, including when you change folders and when you reload. The closed row already shows the result: a green check when every diagram looks good, an amber count of warnings, or a red count when a diagram has an error. While the check is running it says **Checking diagrams…**. The check runs once when the dashboard opens. It does not keep asking. Opening the panel shows a short explanation and the findings, grouped by diagram, with a link to each line. **Repair links** still opens from a broken diagram link. The checks themselves, and the **Parse error** and **Front matter** badges on thumbnails, are unchanged. A workspace with nothing to report looks neutral.

## 1.2.0 "Atlas" - 2026-11-14

Minor release on the Atlas line. The code name stays Atlas. This adds a Support button and a fuller About panel, a read-only compare of revisions with named baselines, and find and replace across the workspace.

### Support and About

From #63 (#58). A **Support** button in the header opens Ko-fi in a new tab. At a narrow width it collapses to the cup icon, and presentation mode does not show it. **About NerdGram1337**, from the sidebar and the command palette, shows the logo, a one-line description, the version and code name, the install type, the commit when one is known, author and help links, the MIT license, the update status, and **Support on Ko-fi**. The update controls that were already in that panel stay there. Nothing donation-related opens on its own.

### Compare and baselines

From #64 (#61). History can show what changed, and a revision can be kept as a named baseline. Name, rename, or remove a baseline on any revision. **Save baseline** stores the current diagram even when it has not changed since the last save. Names, notes, and the time they were named stay in the revision index. Named baselines are not dropped by the 20-revision prune. Each diagram keeps up to 20 (`NERDGRAM_BASELINE_CAP`, default 20, a whole number from 1 to 200). At the limit the API refuses another one and says how many are allowed. Removing a name puts that revision back under the 20-revision limit. Baselines follow rename, move, and trash, and a permanent delete removes them. A duplicate still starts with no history.

Every diagram type gets a text diff, including front matter. Flowcharts also get a node and edge diff: adds, removes, relabels, duplicate edges, arrow and style changes, subgraph moves, and click changes. **Compare** is read-only. It draws a merged diagram (added green, removed red and dashed, changed amber, unchanged dimmed), plus side-by-side and text views, a legend, and a change summary. **Present** shows the same picture full screen. The Compare view uses high-contrast label text on the colored diff nodes. The diagram file is never modified. The picture can be exported as SVG, PNG, JPG, or PDF, and the summary as Markdown. `GET /api/history/diff` and `POST`, `PATCH`, and `DELETE /api/history/baseline` are also on `/api/v1`. `nerdgram diff` and `nerdgram baseline` call them.

### Find and replace

From #65 (#62). Workspace find and replace previews a change across diagrams, then saves each selected file through the existing revision path, so every changed file gets a revision first. The editor find bar still applies only to the open diagram. **Replace in all diagrams…** on that bar, **Replace across…** on the dashboard, and **Replace across diagrams…** in the command palette open the same dialog. Scope is all diagrams (the default), the current folder with or without subfolders, or the diagrams left checked in the preview. Options match the editor: match case, whole word, regular expressions with `$1`, and body only (the default) or body plus front matter. Hidden files, `.meta`, trash, and templates are never changed.

The preview shows each match with the line before and after, totals, and a lint check. You can leave out a file or a single match. A diagram that would not parse, or that gains a new error, starts unchecked. A file open in an editor, and a file whose hash changed since the preview, are skipped and reported. **Undo this replace** restores the batch and skips any file edited since. `POST /api/replace/preview`, `POST /api/replace/apply`, and `POST /api/replace/undo` are also on `/api/v1`. `nerdgram replace` prints the preview. `--dry-run` is that preview, `--yes` applies it, and `--undo` restores an operation. `--folder` limits the scope, `--no-recursive` stays in that folder, and `--front-matter` includes the YAML block.

## 1.1.5 "Atlas" - 2026-11-14

Maintenance release on the Atlas line. The code name stays Atlas. This ships the work 1.1.0 left open: neighbor import, link repair, lint for more diagram types, data files that follow a generated diagram, and the npm package.

### Diagrams from data

Phase 2 of #36. **From data** accepts Cisco CDP (`show cdp neighbors detail` on IOS, IOS-XE, and NX-OS) and vendor-agnostic LLDP neighbor detail. LLDP is one parser over the standard TLVs, including Linux `lldpctl` text, keyvalue, and JSON. Links seen from both ends become one edge, interface names are normalized, and devices can be grouped by platform or capability. The raw output is stored next to the diagram (`.cdp` or `.lldp`) and **Refresh from data** parses it again. Sample output is in `docs/samples/neighbors/`.

### Link repair

From #44. A rename or move made outside the app (the file manager, `git mv`, or a GitHub sync pull) leaves `click` links on the old path. **Repair links**, on the dashboard warnings list and on a broken-link warning, previews every rewrite and saves them on confirmation. A match is one missing path and one new file from the same gap, by content hash, or by file name when the hash does not decide. Two equal matches are shown and left unchanged. Nothing is written on a preview. `GET /api/v1/link-repairs` and `nerdgram repair-links` preview. `POST /api/v1/link-repairs` with `{"dryRun":false,"confirm":true}` and `nerdgram repair-links --apply` write those saves, including revision history.

### Diagram checks

From #45. Class diagrams warn when the same class is defined again with a different label, and when a relationship names a class that was never declared once any class is declared. A diagram made only of relationships is left alone. ER diagrams warn about a repeated attribute and a relationship to an entity that was never declared once any entity is declared. Gantt charts warn about a task that depends on an unknown id, and about a date that does not match `dateFormat` or is not a real calendar date. Mindmaps and timelines warn about an empty node and a repeated sibling. A quick fix can rename the duplicate class, declare the missing class or entity, remove the extra attribute, or remove the empty or repeated node. The same checks run in the editor, `POST /api/lint`, `/api/v1/lint`, and `nerdgram lint`. A sequence return arrow (`-->>`) is read as the arrow, so a name such as `Mermaid.js` is not reported as unlabeled.

### Data files follow the diagram

From #46. Renaming, moving, copying, or deleting a generated diagram also handles the CSV, JSON, CDP, or LLDP file that sits next to it, and updates `nerdgram.source` (including an edges file). A data file stored somewhere else stays put, and refresh keeps reading that path. Duplicate asks whether to copy the data file onto the new diagram or keep sharing the original. Sharing does not change the original file. Delete asks whether to move the data file to the trash with the diagram or leave it in the workspace. Restore brings a trashed data file back beside the diagram. The same choices are on `/api/v1` and `nerdgram rename`, `move`, `duplicate`, and `delete`. GitHub sync copies the files that remain after the move. **Repair links** also updates `nerdgram.source` when a rename outside the app moved the data file with the diagram.

### npm package

From #43. The CLI is installable from npm as the package `nerdgram1337`. The command name stays `nerdgram`. Install it with `npm install -g nerdgram1337`, or run `npx nerdgram1337 --help`. A `vX.Y.Z` tag publishes that package when the `NPM_TOKEN` repository secret is set, and refuses when the tag does not match `cli/package.json`. If the secret is missing, the release warns and the GitHub Release still goes out.

## 1.1.0 "Atlas" - 2026-11-13

First minor release on the Atlas line. The code name stays Atlas. This adds the v1.1 features and the fixes from a fresh-clone smoke test of main at `2ee2952`.

### Diagram checks

From #39 (#38, #34). The editor underlines a Mermaid syntax error on the line and column the parser stopped at, and it keeps the last diagram that rendered, marked out of date. Optional warnings cover duplicate ids, unconnected flowchart nodes, unlabeled endpoints, unused and undefined classes, front matter, and a `click` link to a diagram that is not in the workspace. A quick fix can rename a duplicate id, remove an unused class, create a missing class, or jump to the first definition. `nerdgram lint`, `POST /api/lint`, and `/api/v1/lint` run the same checks. A syntax error is an error diagnostic with that line number, and `nerdgram lint` exits non-zero. `nerdgram render` reports the same line, not the caret line in Mermaid's message.

### Linked diagrams

From #40 (#35). A Mermaid `click` line opens another diagram in the preview and in presentation. The trail keeps Back and Forward. Renaming or moving a diagram inside the app rewrites `click` targets that point at it. A real pointer click in presentation drills down. Panning still starts once the pointer moves.

### Diagrams from data

Phase 1 of #36, from #41. A CSV or JSON file can create a flowchart. Refresh from data shows nodes and edges added, removed, and changed before it rewrites the generated block. Text outside `%% nerdgram:generated` stays. The sample files are `docs/samples/campus-links.csv` and `docs/samples/campus.json`.

### Automation

From #42 (#37). `/api/v1` takes a bearer token for list, search, get, put, export, lint, generate, refresh, and render. `nerdgram` runs those commands. Render and lint of a file on disk do not need a server. Revoking a token asks first.

### Fixes from the smoke test

- The image seeds every bundled sample, including subfolders. `WAN.mmd` and `Sites/Atlanta.mmd` are in the image and in an empty data directory. A test fails if a new `.mmd` file under `diagrams/` is left out of the Docker context.
- Dashboard thumbnails draw diagrams that contain `click` lines. Mermaid's `xlink:href` is given the xlink namespace so the picture is valid XML when the browser draws it as an image.
- The Refresh from data dialog uses dark text on its white background. The editor header Commands button and the Edit info button use light text on the dark header. Both meet WCAG AA.
- The out-of-date mark sits above the preview instead of covering the diagram.
- Building from source says that Docker BuildKit is required, and how to turn it on. A local Compose build is tagged `nerdgram1337:local`. `docker compose pull` still uses `ghcr.io/networknerd1337/nerdgram1337:v1.1.0`.
- The code editor's accessible name is on the editable text. Automation tokens and diagram checks are in the sidebar, not only under the GitHub sync page.

### Not in this release

- #36 phase 2 (CDP and LLDP neighbor import) is not in 1.1.0.
- #43: publishing the `nerdgram` package to npm.
- #44: repairing `click` links after a rename or move made outside the app.
- #45: lint rules for diagram types other than flowchart, sequence, and state.
- #46: moving or copying a generated diagram's data file when the diagram is moved, duplicated, or deleted.

## 1.0.6 "Atlas" - 2026-11-13

Patch on the Atlas line. The code name stays Atlas. These fixes come from the v1.0.5 release run and a fresh-user smoke test.

- The Docker publish workflow no longer fails the release when it cannot mark the GHCR package public. `PATCH /user/packages/container/nerdgram1337` returns HTTP 404, the image push itself succeeds, and anonymous pulls already work. The step now prints a warning and leaves the job green. Set the package to Public once in the package settings.
- GitHub Releases use only the CHANGELOG section. The release workflow turns off generated release notes, so GitHub does not append its own "What's Changed" list.
- The Docker quick start pulls `ghcr.io/networknerd1337/nerdgram1337`. The current tag is on the Releases page, and `:latest` is the newest full release. Building from a clone is the alternative. The old "no image until the tag is pushed" wording is gone from the README and from `compose.yaml`.
- Placeholders such as `<data>` and `<repo>` are written in code formatting, and the README explains those names once, so GitHub does not hide them as HTML tags.
- The bundled Mermaid syntax reference points Getting Started at `https://mermaid.js.org/intro/getting-started.html`, including the initialize-call anchor, and points the other short diagram links that 404 (`flowchart`, `sequenceDiagram`, `stateDiagram`, `pie`, `sankey`) at the current `/syntax/` pages. A reference sync rewrites those retired URLs if upstream still emits them.
- An editor lock still expires 90 seconds after its last heartbeat, and the open editor keeps refreshing it. Leaving the page releases the lock with `navigator.sendBeacon`, with a keepalive request if the beacon is refused, so a navigation that aborts `POST /api/lock/release` does not leave the lock behind. If a lock is left anyway, the read-only banner offers **Take over editing**. After confirmation, that call replaces the lock only once it is stale. A second window that is still heartbeating keeps the lock.

## 1.0.5 "Atlas" - 2026-11-13

First release of NerdGram1337. Atlas is the code name for the whole 1.x line. Diagrams are `.mmd` files on this computer. The app is a local, single-user tool: there is no account and no login.

### Highlights

- A dashboard and an editor for Mermaid diagrams, with three sample diagrams the first time a data directory is empty.
- Delete moves a diagram or folder to trash. The last 20 revisions of a file are kept, and an autosave will not overwrite a copy that changed on disk.
- Move, duplicate, and import sit next to that. Search covers names and the text inside a diagram. Presentation is a full-screen, read-only view.
- Optional GitHub sync copies `.mmd` files to a private repository you create with your own OAuth app. An in-app update check reads the public GitHub Releases for this project.
- The same version is in `package.json`, the About line, and the container image `ghcr.io/networknerd1337/nerdgram1337:v1.0.5`.

### Security

The API listens on `127.0.0.1` and `::1` when `HOST` is unset. If IPv6 loopback is unavailable, IPv4 loopback still serves (#15).

- Every request needs an allowed `Host` (`localhost`, `127.0.0.1`, or `::1`, plus any name in `NERDGRAM_ALLOWED_HOSTS`). Anything else is rejected.
- `POST`, `PUT`, `PATCH`, and `DELETE` have to be `Content-Type: application/json`. A browser form cannot set that.
- Those requests also check `Origin` and `Sec-Fetch-Site`. A page on another site is rejected. `curl` on this machine, which sends neither header, is allowed.
- `HOST=0.0.0.0` is for the container. The image sets it so Docker can publish the port, and the publish in `compose.yaml` is `127.0.0.1:8787:8787`. On the host, leave `HOST` unset.
- Server and client tests run in CI.

### Editing & files

Trash is a soft delete. Restore puts the file or folder back. Emptying trash is the permanent delete (#8).

- Each save keeps the previous contents. The last 20 revisions are kept, and you can restore one from the history dialog.
- Autosave sends the hash of the copy it loaded. If the file changed on disk, autosave pauses and asks you to keep yours unsaved, reload from disk, or overwrite with yours.
- An editor tab holds a lock on the open diagram so a second window does not write over it. The lock is not a login.

Move, duplicate, and import (#9):

- Move from the menu or by dragging onto a folder. A drop onto a diagram does nothing. A name that is already in the destination is not overwritten. Move to… can offer `Name (copy)` when you need a free name.
- Duplicate writes `Name (copy).mmd`, then `Name (copy 2).mmd`. The copy is not favorited, does not take the source lock, and starts with no revision history.
- Import reads `.mmd`, `.md`, and `.txt`, up to 512 KB each, 25 files at a time, and 3 MB of text in one request. When a name is taken you choose Skip, Rename, or Replace. Replace goes through the normal save, so a locked file stays put and the previous bytes become a revision.

### Diagrams & metadata

A diagram can start with Mermaid YAML front matter (#16).

- `title`, `config.theme`, `config.look`, and `config.layout` are Mermaid's own fields. Theme, look, and layout are also on the preview toolbar.
- Description, tags, and notes live under `nerdgram:` in that same block, so they stay in the `.mmd` file and Mermaid ignores them.
- Diagram info edits those fields in the editor.
- A legacy `%%{init}%%` or `%%{initialize}%%` directive can be moved into `config`. The directive's keys win where both set the same thing, which is how Mermaid already draws the diagram. Other front matter, including `nerdgram`, stays.

### Navigation & search

The dashboard keeps a thumbnail for each diagram under `.meta/thumbs/` and reuses it while the file is unchanged (#10). The open tab also keeps an in-memory copy.

- Find and replace, and go to line, use the editor search keys. Go to line is Ctrl+Alt+G (Ctrl+Option+G on a Mac). On Windows, AltGr can collide with that chord. See Known limitations.
- Ctrl+K (Cmd+K on a Mac) opens the command palette from the dashboard, the editor, and the other pages. It stays closed during presentation.

Search matches the file name, the path, the title, tags, the description, notes, and the visible labels in the diagram, and ranks a name match ahead of a label buried in the source (#13). The dashboard field and the command palette use the same search. Names only limits it to file and folder names.

### Presentation

Present opens the diagram full screen without saving it and without taking the editor lock (#18).

- Start with F5 or Ctrl+Shift+Enter (Cmd+Shift+Enter on a Mac) while a diagram is open and the cursor is not in a form field. F5 still reloads the page on the dashboard, the new-diagram page, and the reference. The command palette and the Present button on a card do the same thing.
- Esc leaves presentation. Zoom, pan, rotate, and fit are on the bar and on the keyboard. The bar hides until you move the pointer or press Tab.
- The view is read-only.

### Templates

The template gallery ships six starters: flowchart, sequence, network topology, home lab, rack elevation, and firewall policy (#17). Creating a diagram copies the starter into your folder as a normal `.mmd` file. The gallery files live in `templates/`, not in the data directory. Dropping another `.mmd` file in that folder adds it to the gallery. This release does not store templates you save yourself.

### GitHub sync

GitHub sync is optional (#14). NerdGram does not ship a client ID. You register an OAuth app in your own account, enable Device flow, and paste that client ID.

- The token is stored at `<data>/.meta/github-token` with mode `0600`, or taken from `NERDGRAM_GITHUB_TOKEN`. It is not sent to the browser and not written into the git remote URL.
- The git working copy is a hidden `.nerdgram-git` directory inside the data folder. The data directory itself is not a git repository.
- Synced files are the `.mmd` diagrams, plus a short README, `.gitignore`, and `.gitattributes` so the GitHub repository can be read on its own. `.meta`, templates, and the syntax reference stay on this computer.
- NerdGram does not force-push. If GitHub has commits this computer does not, you pull. When both copies changed, you choose Keep local, Keep both, or Use GitHub copy. An open editor is not overwritten.

### Updates & releases

About and the bottom of the sidebar show the running version and its code name, for example `v1.0.5 "Atlas"`. `GET /api/version` and `GET /api/health` return the same version, `codename`, commit when there is one, and how this copy was installed (#19).

- The update check calls the public GitHub Releases API for this repository. It sends no token and no telemetry. It reads the version from the release tag. The release title is not the version.
- When a newer stable release exists, the banner and the release dialog show that release's code name. The name comes from the major number (1 is Atlas, 2 is Meridian). A major that is not in the map is taken from a release title shaped like `vX.Y.Z "Name"`, and only when that title is that one safe phrase.
- On a clean git clone of this repository, on `main` or a detached release tag, Update now fetches the tag and fast-forwards only (`git merge --ff-only` on `main`). A tag that is not a fast-forward is refused. The check's "ahead" state means `package.json` is newer than the latest stable tag. It is not a count of extra commits.
- A Docker install is not changed from inside the container. About shows copyable pull, stop, remove, and run steps that keep the `nerdgram-data` volume and `127.0.0.1:8787:8787`.
- The root `package.json` version is the only version. `npm run version:sync` copies it into the client, the server, the lockfiles, the Dockerfile, and `compose.yaml`, and it copies the code name into the image build arg. Pushing the `vX.Y.Z` tag runs the release workflow and the image workflow.

### Docker

The container image runs the production server as uid 1001, user `nerdgram`, with a read-only root filesystem in Compose (#12).

- `compose.yaml` publishes `127.0.0.1:8787:8787` and mounts the named volume `nerdgram-data` at `/data`.
- An empty `/data` is seeded once from the image's `diagrams/` folder. The samples land at `/data/Welcome.mmd`, `/data/NetworkMap.mmd`, and `/data/Examples/Sequence.mmd`. A data directory that already has anything in it is left alone.
- The image tag matches the package version: `ghcr.io/networknerd1337/nerdgram1337:v1.0.5`. The workflow also pushes `:latest` and `sha-<commit>` when the `v1.0.5` tag is pushed. Pull requests do not push.
- CI builds the image and runs a smoke test: health, a write, uid 1001, and a diagram that is still there after a restart.
- The image records the version and the code name. `org.opencontainers.image.version` is the version, `org.opencontainers.image.codename` is the code name, and `NERDGRAM_CODENAME` is set in the container environment. The running app still reads the code name from `package.json`.

### Docs

The README is the install, security, and release-lifecycle guide (#11). Version numbers, the Atlas and Meridian code names, how to pin a release, and the steps to cut a tag are in Versioning and releases.

### Known limitations

- There is no store of templates you save yourself. The gallery is the files in `templates/`.
- The editor preview has theme, look, layout, and Present. It does not zoom. Zoom, pan, and rotate are in presentation.
- On Windows, AltGr is reported as Ctrl+Alt. On a layout where AltGr+G types a character, Ctrl+Alt+G can type that character instead of opening Go to line. Use Go to line in the command palette.
- The first image on GHCR may still be private if the publish workflow cannot mark the package public. Set that package to Public once in the GitHub package settings.
