# Git sync

Git sync keeps a copy of your library in a repository you own or share, on GitHub or on [another Git server](#another-git-server) such as GitLab or Gitea.

[Back to the documentation index](README.md)

Sync is off until you connect it. You keep editing the files on this computer. Sync needs no `git` program and no shared folder.

Sync copies documents. For a full copy with history, Trash, bookmarks, and presets, use [scheduled backups](data-and-backups.md#scheduled-backups).

`<data>` in this page is the data folder: `NERDGRAM_DATA_DIR`, or `diagrams/` inside the project when that is not set.

## Contents

- [How it works](#how-it-works)
- [What is copied](#what-is-copied)
- [Set up](#set-up)
- [Another Git server](#another-git-server)
- [Everyday use](#everyday-use)
- [Automatic pull](#automatic-pull)
- [Open file warnings](#open-file-warnings)
- [Conflicts](#conflicts)
- [Share a repository with a team](#share-a-repository-with-a-team)
- [Who commits name](#who-commits-name)
- [Several computers, or a new one](#several-computers-or-a-new-one)
- [Sign-in and tokens](#sign-in-and-tokens)
- [Disconnect](#disconnect)
- [Troubleshooting](#troubleshooting)

## How it works

Everything works the same on every server. This page says GitHub where another server would be named instead.

| Direction | When it happens |
| --- | --- |
| This computer to GitHub | On its own. An edit is sent after 20 seconds without a change. A rename, move, delete, import, or restore is sent after about 1 second. |
| GitHub to this computer | When you select **Pull**, or on its own with [automatic pull](#automatic-pull). |

- NerdGram **never force-pushes** a branch. When GitHub has changes this computer does not, sending stops until they are brought in.
- A file changed by another program is noticed within about a minute.
- If the network is down, changes wait on this computer and are sent when it returns.
- Sync starts again by itself after a restart.

The timing can be changed with the `NERDGRAM_SYNC_*` variables in [Configuration](configuration.md#configuration).

## What is copied

| Copied | Files |
| --- | --- |
| Diagrams | `.mmd` |
| Diagram data | `.csv`, `.json`, `.network.json`, `.topology.json`, `.cdp`, `.lldp`, `.route`, `.arpmac` |
| Tool documents | `.cablemap.json`, `.circuits.json`, `.runbook.json`, `.racks.json`, `.ipplan.json`, `.site.json` |

These stay on this computer:

- `<data>/.meta`: bookmarks, Trash, version history, locks, settings, and the sign-in token
- `<data>/.templates`: templates you saved
- Any other hidden file, any other file type, and empty folders

### Tool documents

Tool documents can hold costs, account numbers, serial numbers, and addresses. You decide whether they are sent.

- **New connection.** The box to include them is checked. Clear it to send diagrams only.
- **Connected before this choice existed.** Nothing new is sent. Settings asks first, with **Include them** and **Leave them out**.
- **Turn them off later.** Copies already on GitHub stay there and are not updated.

[Site packages](features.md#site-packages) are tool documents too. A package holds library paths, which are the same on every computer, so its links work after a pull.

- Renaming a linked document sends the document and the updated package together.
- A pull that removes a linked document leaves the package in place, with that link shown as missing. A pull that removes a package moves it to Trash here and leaves the documents it links.
- An exported archive is a download. Git sync does not send it.

Releases through 3.5.8 treat a `.site.json` file as diagram data. They send it even when tool documents are off, and a pull replaces it with no History. Upgrade every computer on the repository before you make a site package. See [Site packages and older releases](upgrading.md#site-packages-and-older-releases).

### Other files in the repository

NerdGram changes only the file types above. A LICENSE, a workflow, or a page you add stays as it is, and is not copied to this computer.

A new repository starts with a README, `.gitignore`, and `.gitattributes`. They are written once. Edit or delete them as you like.

## Set up

These steps are for github.com. For any other server, see [Another Git server](#another-git-server).

You need a GitHub account and an OAuth app that you create. NerdGram does not ship one.

### 1. Create an OAuth app

1. Open [GitHub Developer settings](https://github.com/settings/developers) and select **New OAuth App**.
2. Enter a name, such as `NerdGram1337`.
3. Enter `http://127.0.0.1:8787` for both the homepage URL and the callback URL. GitHub requires them, but sign-in does not use them.
4. Register the app, open it, and turn on **Device Flow**.
5. Clear **Expire user access tokens**, so you are not asked to sign in again.
6. Copy the **Client ID**. You do not need a client secret.

### 2. Connect

Where you sign in depends on how you open NerdGram.

| You open NerdGram | Sign in with |
| --- | --- |
| On the computer that runs it, with Node.js | [Settings](#in-settings) |
| On the computer that runs it, in Docker published on `127.0.0.1` | [Settings](#in-settings), when the container has [`NERDGRAM_LOOPBACK_PUBLISH`](#sign-in-with-a-browser-in-docker) |
| From another computer, or in any other Docker setup | [The command line](#on-the-command-line) |

#### In Settings

1. Open **Settings**, then **Git sync**. Leave **GitHub** selected.
2. Paste the Client ID and select **Connect to GitHub**.
3. Open the link shown, and enter the code.
4. Choose a repository name, whether it is private, and whether to include tool documents. To use a repository of an organization or a teammate, enter `owner/repo`, after its owner has given your GitHub account access. **How to share** on that card shows the steps. See [Share a repository with a team](#share-a-repository-with-a-team).
5. Select **Create repository and sync**, or **Use repository and sync** for `owner/repo`.

Nothing is copied until step 5. If you leave Settings after the sign-in, the sidebar shows **Setup is not finished**, with a link back to the card. To undo the sign-in instead, select **Disconnect** on that card.

#### Sign in with a browser in Docker

Docker hides which computer a browser is on, so the container has to be told that only yours can reach it. The current [`compose.yaml`](../compose.yaml) and [`docker run` command](install.md#pull-and-run) do that. For an older `compose.yaml`, add this line under `environment`, then run `docker compose up -d`:

```yaml
      NERDGRAM_LOOPBACK_PUBLISH: "1"
```

Use it only when the port is published on `127.0.0.1`, such as `127.0.0.1:8787:8787`. Any port number works. Then open NerdGram at `127.0.0.1` or `localhost`.

**Remove it before you open the port to a network.** NerdGram cannot see how the port is published. With the line still there, someone on the network could use your Git sync sign-in change HTTPS, and change which [servers NerdGram trusts](https.md#trust-another-server). Setting `NERDGRAM_ALLOWED_HOSTS` also turns it off. See [Security model](security.md#security-model).

#### On the command line

Run these where NerdGram runs. In Docker, put `docker exec nerdgram1337` first:

```bash
docker exec nerdgram1337 nerdgram sync login --client-id Iv1.yourClientId
```

```bash
docker exec nerdgram1337 nerdgram sync connect --name nerdgram-diagrams
```

`sync login` prints a code to enter at [github.com/login/device](https://github.com/login/device), then waits. After that you can also use **Create repository and sync** in the browser.

| Option for `sync connect` | What it does |
| --- | --- |
| `--name <repo>` | A repository in your account, created if it is new. The default is `nerdgram-diagrams`. |
| `--name <owner>/<repo>` | A repository that exists, such as one of an organization. It is never created. |
| `--public` | Makes a new repository public, or accepts an `owner/repo` that is public. The default is private. |
| `--diagrams-only` | Leaves tool documents out. |
| `--confirm-non-empty` | Allows a repository that already has files. |

### Use a repository that already has files

NerdGram asks before it uses one. Then it combines the two sides:

- Files only on GitHub are copied to this computer.
- Files only on this computer are added to GitHub.
- The same name with different content is a [conflict](#conflicts), and you choose.

On GitHub, the repository must use a branch named `main`. Another server can use any branch.

## Another Git server

Use a server your company runs, such as GitLab, Gitea, Forgejo, or GitHub Enterprise Server. NerdGram needs Git over HTTPS. It does not use SSH.

### 1. Prepare the repository

1. Create an empty, private repository on the server. NerdGram does not create one there.
2. Copy its HTTPS address, such as `https://git.example.com/team/diagrams.git`.
3. Choose how to sign in.

| Sign in with | Use it when |
| --- | --- |
| [Access token](#access-token) | The server lets you create a personal or project token. This works with the most servers. |
| [Company sign-in](#company-sign-in) | Your company requires its own sign-in page (OAuth or single sign-on), on GitLab or GitHub Enterprise Server. |

#### Access token

Create a token that can read and write this one repository, if the server can limit it. On GitLab, the scope is `write_repository`.

Some servers also need your user name. Enter it if the token alone is refused.

#### Company sign-in

You approve NerdGram in your browser with your company account. NerdGram never sees your password. Someone registers an application on the server once, and everyone can use its client ID.

| Server | Register the application |
| --- | --- |
| GitLab 17.3 or later | Add an application for a user, a group, or the whole server. Clear **Confidential**, and select the `write_repository` scope. Any redirect address works. NerdGram does not use it. |
| GitHub Enterprise Server | Add an OAuth app in **Developer settings** on your server, and turn on **Device Flow**. The steps are the same as [for github.com](#1-create-an-oauth-app). |

Copy the client ID. GitLab calls it the **Application ID**. No client secret is needed.

Company sign-in uses the server's own host name. If the server is installed under a path, such as `https://example.com/gitlab`, use an access token.

### 2. Sign in and start

In Settings, on the computer that runs NerdGram:

1. Open **Settings**, then **Git sync**, and select **Another Git server**.
2. Enter the repository address and your sign-in. Leave **Branch** empty to use the default branch. A commit name and email are optional.
3. Select **Sign in**. For company sign-in, open the link shown and enter the code.
4. Check the address and branch, choose whether to include tool documents, and select **Start syncing**.

In Docker, or from the command line, the token is asked for and not shown:

```bash
docker exec -it nerdgram1337 nerdgram sync server https://git.example.com/team/diagrams.git --username casey
```

```bash
docker exec nerdgram1337 nerdgram sync connect
```

| Option for `sync server` | What it does |
| --- | --- |
| `--username <name>` | User name to send with the token. |
| `--commit-name <name>`, `--commit-email <email>` | Who commits name. See [Who commits name](#who-commits-name). |
| `--branch <name>` | Branch to use. The default is the repository's default branch. A branch that does not exist is created. |
| `--sign-in gitlab` or `--sign-in github-enterprise` | Company sign-in. Add `--client-id <id>`. |
| `--allow-http` | Accepts an address that starts with `http://`. |

For a setup with no terminal, set `NERDGRAM_GIT_TOKEN`, or send the token on standard input.

### Server requirements

- **Protected branches.** The account must be allowed to push to the branch. If it is not, use `--branch` or the **Branch** field to choose another one.
- **Private certificates.** If your company signs its own certificates, or the server has a self-signed one, add the certificate in Settings, **Servers NerdGram trusts**. In Docker without [`NERDGRAM_LOOPBACK_PUBLISH`](#sign-in-with-a-browser-in-docker), use `nerdgram trust add`. No restart is needed. See [Trust another server](https.md#trust-another-server).
- **Unencrypted addresses.** NerdGram asks before it uses `http://`, because the token and your documents can be read on the network.
- **Public repositories.** NerdGram tells you when the server shows the repository without a sign-in.

### What has been tested

| Server | State |
| --- | --- |
| Git's own HTTP server, over HTTPS, with a user name and token | Tested |
| GitLab and GitHub Enterprise Server company sign-in | Tested against a stand-in that follows their documentation, not a real server |
| Gitea, Forgejo, and Bitbucket | Not tested. An access token should work. |
| Azure DevOps | Not tested |

## Everyday use

| To do this | In Settings | On the command line |
| --- | --- | --- |
| See the state | The **Git sync** card | `nerdgram sync status` |
| Send changes now | **Sync now** | `nerdgram sync now` |
| Bring in changes from GitHub | **Pull**, or **Pull now** in the sidebar | `nerdgram sync pull` |
| Turn [automatic pull](#automatic-pull) on or off | **Pull automatically** under **Status**, or in the sidebar | `nerdgram sync auto-pull on\|off` |
| Turn [open file warnings](#open-file-warnings) on or off | **Warn when a teammate has a file open** under **Status** | `nerdgram sync open-warnings on\|off` |
| Settle a conflict | **Keep local**, **Keep both**, or **Use GitHub copy** | `nerdgram sync resolve [path] --keep local\|both\|remote` |
| Include or leave out tool documents | The check box under **Status** | `nerdgram sync documents on\|off` |

- `sync now`, `sync pull`, `sync resolve`, `sync documents`, `sync auto-pull`, and `sync open-warnings` exit with 1 when there is a problem or an open conflict, so a scheduled job can tell.
- `sync resolve` without a path applies to every open conflict.
- **Sync now** is also in the command palette.
- After a sign-in and before syncing starts, the sidebar shows **Setup is not finished** under the folder tree. **Choose a repository**, or **Finish setup** for another Git server, opens the card in Settings that finishes it. The notice goes away when syncing starts.
- While Git sync is connected, the sidebar has a **Git sync** section under the folder tree. It shows the state, **Pull now**, and the **Pull automatically** switch.

What a pull does to your files:

- A changed file is replaced, and the previous text of a diagram or tool document is kept in **History**.
- A diagram or tool document deleted on GitHub goes to **Trash**.
- A data file has no history or Trash here. Its earlier versions are in the GitHub history.
- Changes that are still waiting on this computer are sent too. If GitHub refuses them, the reason stays in Settings.
- A name that differs only in capitals, such as `core.mmd` here and `Core.mmd` on GitHub, takes GitHub's spelling on macOS and Windows, where both are one file. Different contents are a [conflict](#conflicts).
- A file that is open in an editor is not replaced. It is listed as a conflict. With automatic pull on, the pull waits for it instead.

## Automatic pull

**Pull automatically** brings in changes from GitHub about once a minute, soon after NerdGram starts, and right after you turn it on. It is off until you turn it on, for this install and everyone who opens it. There is no interval to choose.

It brings in deletions too, the same way **Pull** does. Leave it off when you use the repository only as a backup.

| What it finds | What it does |
| --- | --- |
| Changes only on GitHub | Brings them in. An open dashboard updates its list. |
| A file changed in both places | Pauses. Nothing from that pull is applied, and nothing is sent, until you settle the [conflicts](#conflicts). Then it starts again by itself. |
| A changed file that is open in an editor, with no edits here | Waits until it is closed, without a conflict. The other changes wait with it, and so does sending. The sidebar names the file. |

While it is paused it still checks GitHub, so the conflict list shows the latest version. A choice you made stays, unless GitHub changes that file again.

In Docker, or from another computer, turn it on in the browser as usual, or run:

```bash
docker exec nerdgram1337 nerdgram sync auto-pull on
```

The setting is kept in `<data>/.meta`, so it survives an update of the container. Disconnecting turns it off. A shared folder has one setting, and the install that syncs follows it.

## Open file warnings

Git sync can warn you when a teammate has the same file open, so you can talk before you both change it. It works for diagrams and every tool document.

1. Turn on [automatic pull](#automatic-pull). The switch below it appears only then. Without automatic pull, a file that a teammate has just closed looks safe while you still have the old copy.
2. Turn on **Warn when a teammate has a file open**, or run `nerdgram sync open-warnings on`.
3. Each teammate does the same in their own NerdGram, on a release that has this switch.

It is off until you turn it on. The warning is above the editor, such as "Casey has this diagram open". It usually appears within a minute or two of the file being opened.

**It is a warning, not a lock.** You can keep editing. If the file changes in both places, you settle a [conflict](#conflicts) as before. That is also what happens when two people open a file at nearly the same time, before the warning can appear.

| What happens | What your teammates see |
| --- | --- |
| You close the file, stop NerdGram, disconnect, or turn the switch or automatic pull off | The warning goes away at their next check, within about a minute. |
| Your computer sleeps, crashes, or loses the network | The warning goes away after about 5 minutes. |
| You leave a file open in a tab | The warning stays while NerdGram runs. |

While you cannot reach GitHub, the editor says that it cannot tell whether someone else has the file open. When the connection returns, the warnings and automatic pull start again by themselves.

[Locks](team-use.md#locks) on your own computer or shared folder work as before. When one keeps a file read-only, you see that message and not this one.

### Where the open file list is kept

Each connected library keeps one small note in the repository, in a hidden Git ref named `refs/nerdgram/open/` and a random id. It is not a file, so nothing is added to your library, to the branch, or to its history. A normal clone or pull does not download it.

- **What it says.** Your [commit name](#who-commits-name), the time, and the paths of the files you have open. A file that you do not sync is never named.
- **Who can read it.** Anyone who can read the repository. On a public repository, that is everyone.
- **How it is replaced.** NerdGram overwrites its own note, so there is no old copy to look through. This is the only ref it ever replaces.
- **How it is removed.** NerdGram deletes its note when nothing is open. If a computer never comes back, any other NerdGram with the switch on deletes its note after about an hour.

To see the notes, run `git ls-remote origin 'refs/nerdgram/*'`. You can delete one at any time.

A few limits:

- On a shared folder that also uses Git sync, one note covers everyone on the folder. Only the browser of the install that syncs shows the warnings.
- Some servers can refuse a ref like this. Sync keeps working, and Settings says that your teammates are not warned.

## Conflicts

A conflict is a file that needs your choice. **Nothing from that pull is applied until every conflict has an answer.** Then the rest of the pull comes in too.

While a conflict is open, the dashboard shows **Git sync is paused** above the toolbar. Select it to go to the conflicts in Settings. It goes away after the last choice.

| Settings says | What happened |
| --- | --- |
| Both copies changed | The same file was edited in both places. |
| This file was deleted on GitHub and changed on this computer | **Keep local** puts it back on GitHub. |
| This file was deleted on this computer and changed on GitHub | **Use GitHub copy** brings it back here. |
| This file is open in an editor | Close it to use the GitHub copy. |
| The GitHub copy is damaged | It is not a file NerdGram can open. **Keep local** repairs it. |
| GitHub no longer has any of your tool documents | There were several, and all are gone at once. An older release probably removed them. See [Use the same release](#use-the-same-release). |

| Choice | Result |
| --- | --- |
| **Keep local** | This computer's copy goes to GitHub. |
| **Use GitHub copy** | GitHub's copy replaces the local one, or deletes it when GitHub deleted the file. |
| **Keep both** | The local copy keeps its name. GitHub's copy is saved next to it, such as `Core (from GitHub).mmd`. For another server the name ends in `(from server)`. |

The two previews start just above the first difference. NerdGram compares whole files. It does not merge lines inside a file.

## Share a repository with a team

On GitHub:

1. One person creates a private repository, in their account or in an organization. Leave it empty, or use one with a `main` branch.
2. That person gives everyone else access to it. Until then, a private repository is hidden from them.
   - In a personal account: the repository's **Settings**, **Collaborators**, **Add people**.
   - In an organization: give each person or team the **Write** role.
3. Each person accepts the invitation, signed in to GitHub with the account that was invited. GitHub sends the link by email.
4. Each person [signs in](#set-up) to NerdGram with that same account. They can all use one OAuth app's Client ID.
5. Each person connects with the full name, `owner/repo`, in Settings or from the command line:

```bash
nerdgram sync connect --name acme/network-diagrams
```

The first person to connect sends their library. Everyone after that is asked to confirm, because the repository then has files, and the two sides are [combined](#use-a-repository-that-already-has-files).

- **How to share** opens these steps in Settings. It is on the card where you choose the repository, and under **Status** once you are connected.
- **Connected to the wrong repository?** Select **Disconnect**, then connect again with the full name. Your files stay on this computer, and the other repository is not deleted.
- **Settings shows the full name**, so two people can check that they share one repository. A name without an owner is always a repository in your own account.
- **A name that does not exist** gives an error and creates nothing. So does an account that can only read the repository.
- **A public repository** is refused until you clear **Private repository**, or pass `--public`.
- **An organization may have to approve the OAuth app** before its members can use it. Until then GitHub hides or refuses its repositories. An owner approves it in the organization's settings, under **Third-party access**.
- **`main` is always used.** If the organization requires pull requests on `main`, NerdGram cannot push to it.

On another Git server, give each person access to the project there. Each one [signs in](#another-git-server) with the same address.

Then each person works as usual. To get the others' changes, turn on [automatic pull](#automatic-pull), or select **Pull**. What sync does and does not do for a team is in [Team use](team-use.md#recommended-git-sync).

## Who commits name

Each commit names a person, so `git log` and `git blame` show whose NerdGram sent it. Settings shows the name and email under **Commits as**, and `nerdgram sync status` prints them.

| Server | Name and email |
| --- | --- |
| GitHub | The signed-in account and its no-reply address, such as `101+casey@users.noreply.github.com`. GitHub links the commit to the account. Your private address is not used. |
| Another Git server | What you enter. With nothing entered, `NerdGram1337 <nerdgram@localhost>`. |

For another Git server, enter them when you sign in, or change them later in Settings on the NerdGram machine, or with:

```bash
nerdgram sync author --commit-name "Casey Lee" --commit-email casey@example.com
```

An empty value goes back to the default.

- **Anyone who can read the repository can see the name and email**, and they stay in its history.
- Commits already in the repository are not changed.
- A connection from an older release starts to use the account on its next sync. If GitHub cannot be reached then, a commit has the account name with `nerdgram@localhost`.
- A commit name is a label, not proof. Anyone who can push can set it to anything.

## Several computers, or a new one

Connect each computer to the same repository. This is also how you restore a library: connect a new install and confirm that the repository has files.

- Turn on [automatic pull](#automatic-pull), or pull before you start and after others have made changes.
- To see when someone else has a file open, turn on [open file warnings](#open-file-warnings).

### Use the same release

Run the same NerdGram release on every computer that shares a repository.

A release that does not know tool documents deletes them from GitHub on its next sync. When several are gone at once, this release asks before it removes any on your computer. Choose **Keep local**, and upgrade the older install.

When the repository had only one tool document, NerdGram cannot tell this from someone deleting it. The file moves to **Trash** without a question, and you can restore it from there.

## Sign-in and tokens

The sign-in asks for the `repo` scope. It is the smallest OAuth scope that can create a private repository and write to it.

### Use a token instead

To limit access to one repository, create the repository yourself and set `NERDGRAM_GITHUB_TOKEN` to a fine-grained token with **Contents: Read and write** on it. A GitHub App token with the same permission also works. Skip the OAuth app, then connect with the repository's name.

### Token storage

| What | Where |
| --- | --- |
| Access token and refresh token | `<data>/.meta/github-token`, readable only by the user that runs NerdGram (mode `0600`) |
| Token from `NERDGRAM_GITHUB_TOKEN` | Memory only. It is never written to disk. |
| Access token for another Git server | `<data>/.meta/git-token`, with the same protection, or `NERDGRAM_GIT_TOKEN` |
| Account and repository name | `<data>/.meta/github-sync.json`, or `git-sync.json` for another server. They hold no token. |
| Working copy for git | `<data>/.nerdgram-git`. It is hidden, and rebuilt when it is missing. |

- The token is never sent to the browser, logged, committed, or put in a URL.
- A GitHub token is never sent to another server, and another server's token is never sent to GitHub.
- There is no system keychain, so protect the data folder with your operating system's permissions.

### Token refresh and expiry

If you left **Expire user access tokens** checked, GitHub ends each token after about 8 hours. NerdGram refreshes a device sign-in on its own, with no client secret.

If a refresh fails, the status says the authorization expired. Sign in again. A refresh token from another kind of sign-in needs `NERDGRAM_GITHUB_CLIENT_SECRET`.

### What another computer can do

A browser on another computer can do the following. So can any browser when NerdGram runs in Docker without [`NERDGRAM_LOOPBACK_PUBLISH`](#sign-in-with-a-browser-in-docker):

- See the status, sync, pull, turn automatic pull and open file warnings on or off, and settle conflicts
- Create or choose the first private repository, or reconnect the one already set, with the same owner and name
- Include tool documents, when the repository is private

It cannot sign in, change the Client ID or the commit name, choose a public or different repository, or disconnect. Those answer **403** with code `local_only`. Use the command line on the NerdGram machine.

### When NerdGram is open to a network

Git sync keeps running when you restart NerdGram on a network address. NerdGram has no login, so anyone who can open that address can change your files, and Git sync sends those changes to the repository. Other computers then pull them. To undo a change, use **Trash**, version history, or the repository's history.

While Git sync is connected and other computers can open NerdGram, you see:

- **In the sidebar:** the **Git sync** card is highlighted, names the address, and links to the notice. **×** hides the highlight in that browser until the address changes.
- **In Settings:** the **Git sync** card says what people there can and cannot do, and how to close it. This notice stays.

| NerdGram counts as open when | To close it |
| --- | --- |
| The IP address in Settings, or `HOST`, is not a loopback address | Set it to `127.0.0.1`, then restart |
| `NERDGRAM_ALLOWED_HOSTS` names another address, in Docker or behind a proxy | Remove the value, then restart. In Docker, also publish `127.0.0.1:8787:8787`. |

**Docker cannot always tell.** A container does not see how its port is published. If you publish the port to a network without `NERDGRAM_ALLOWED_HOSTS`, or use host networking, there is no warning. Browsers on other computers are usually refused then, but a program that sends a false `Host` header is not.

## Disconnect

Select **Disconnect** in Settings, or run `nerdgram sync disconnect`.

| Removed from this computer | Kept |
| --- | --- |
| The token, the sync settings, and `.nerdgram-git` | Every file in your library, the GitHub repository, and your OAuth app |

On another Git server, revoke the token or the application there to withdraw access.

To withdraw access on GitHub too, open [Authorized OAuth Apps](https://github.com/settings/applications). NerdGram does this for you when `NERDGRAM_GITHUB_CLIENT_SECRET` is set.

If you connect again, a file you deleted while disconnected comes back from GitHub.

## Troubleshooting

| Message | What to do |
| --- | --- |
| GitHub has changes that are not on this computer yet | Select **Pull**, or turn on [automatic pull](#automatic-pull). |
| Changes from GitHub come in after a file is closed | Close that file in every browser. Automatic pull goes on within about a minute. |
| GitHub has both of two names that differ only in capitals | macOS and Windows treat them as one file. Rename one on GitHub or on another computer, then pull again. |
| A file could not be renamed | Close any program that uses it, then pull again. |
| A file changed on this computer during the pull | Nothing is lost. Pull again. Automatic pull tries again by itself. |
| NerdGram cannot tell whether someone else has this file open | The server cannot be reached. You can keep editing. See [Open file warnings](#open-file-warnings). |
| GitHub did not accept the note that lists your open files | Sync is not affected. The server does not allow the [hidden ref](#where-the-open-file-list-is-kept). |
| The same file changed on GitHub and on this computer | Settle the [conflicts](#conflicts). |
| The network is unavailable | Nothing. Changes are sent when the connection returns. Behind a company proxy, see [Corporate TLS inspection](troubleshooting.md#corporate-tls-inspection). |
| GitHub authorization expired, or GitHub rejected the saved authorization | Sign in again. |
| GitHub refused this request | Check that the token still has access to the repository. |
| GitHub rejected this client ID | Copy the Client ID again, and check that **Device Flow** is on. |
| That GitHub repository was not found | It was deleted or renamed, or the token cannot see it. Connect again with the right name. |
| `owner/repo` does not exist on GitHub, or your account cannot see it | Check the name and your access. An organization may have to [approve the OAuth app](#share-a-repository-with-a-team). |
| Your account can read the repository but cannot push to it | Ask its owner for write access. |
| The server did not accept that user name and access token | Check both. Try your user name if you left it empty. |
| NerdGram does not trust the certificate | See [Server requirements](#server-requirements). |
| The server did not answer as a Git repository | Copy the HTTPS clone address from the repository page. |
| The server refused the push | The branch is protected. See [Server requirements](#server-requirements). |
| GitHub rate limit reached | Wait. Changes stay on this computer until the limit resets. |
| GitHub changed a file, but NerdGram cannot read it on this computer | Fix that file's permissions, then pull again. |
| Sync does nothing on a shared folder | Only one install syncs at a time. See [Locks](team-use.md#locks). |

## See also

- [Configuration](configuration.md)
- [Team use](team-use.md)
- [Security model](security.md)
- [Data and backups](data-and-backups.md)
