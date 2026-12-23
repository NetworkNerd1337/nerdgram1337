# GitHub sync

GitHub sync keeps a copy of your library in a GitHub repository you own.

[Back to the documentation index](README.md)

Sync is off until you connect it. You keep editing the files on this computer. Sync needs no `git` program and no shared folder.

Sync copies documents. For a full copy with history, Trash, bookmarks, and presets, use [scheduled backups](data-and-backups.md#scheduled-backups).

`<data>` in this page is the data folder: `NERDGRAM_DATA_DIR`, or `diagrams/` inside the project when that is not set.

## Contents

- [How it works](#how-it-works)
- [What is copied](#what-is-copied)
- [Set up](#set-up)
- [Everyday use](#everyday-use)
- [Conflicts](#conflicts)
- [Several computers, or a new one](#several-computers-or-a-new-one)
- [Sign-in and tokens](#sign-in-and-tokens)
- [Disconnect](#disconnect)
- [Troubleshooting](#troubleshooting)

## How it works

| Direction | When it happens |
| --- | --- |
| This computer to GitHub | On its own. An edit is sent after 20 seconds without a change. A rename, move, delete, import, or restore is sent after about 1 second. |
| GitHub to this computer | Only when you select **Pull**. |

- NerdGram **never force-pushes**. When GitHub has changes this computer does not, sending stops until you pull.
- A file changed by another program is noticed within about a minute.
- If the network is down, changes wait on this computer and are sent when it returns.
- Sync starts again by itself after a restart.

The timing can be changed with the `NERDGRAM_SYNC_*` variables in [Configuration](configuration.md#configuration).

## What is copied

| Copied | Files |
| --- | --- |
| Diagrams | `.mmd` |
| Diagram data | `.csv`, `.json`, `.network.json`, `.topology.json`, `.cdp`, `.lldp`, `.route`, `.arpmac` |
| Tool documents | `.cablemap.json`, `.circuits.json`, `.runbook.json`, `.racks.json`, `.ipplan.json` |

These stay on this computer:

- `<data>/.meta`: bookmarks, Trash, version history, locks, settings, and the GitHub token
- `<data>/.templates`: templates you saved
- Any other hidden file, any other file type, and empty folders

### Tool documents

Tool documents can hold costs, account numbers, serial numbers, and addresses. You decide whether they are sent.

- **New connection.** The box to include them is checked. Clear it to send diagrams only.
- **Connected before this choice existed.** Nothing new is sent. Settings asks first, with **Include them** and **Leave them out**.
- **Turn them off later.** Copies already on GitHub stay there and are not updated.

### Other files in the repository

NerdGram changes only the file types above. A LICENSE, a workflow, or a page you add stays as it is, and is not copied to this computer.

A new repository starts with a README, `.gitignore`, and `.gitattributes`. They are written once. Edit or delete them as you like.

## Set up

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
| In Docker, or from another computer | [The command line](#on-the-command-line) |

#### In Settings

1. Open **Settings**, then **GitHub sync**.
2. Paste the Client ID and select **Connect to GitHub**.
3. Open the link shown, and enter the code.
4. Choose a repository name, whether it is private, and whether to include tool documents.
5. Select **Create repository and sync**.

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
| `--name <repo>` | Repository name. The default is `nerdgram-diagrams`. |
| `--public` | Makes the repository public. The default is private. |
| `--diagrams-only` | Leaves tool documents out. |
| `--confirm-non-empty` | Allows a repository that already has files. |

### Use a repository that already has files

NerdGram asks before it uses one. Then it combines the two sides:

- Files only on GitHub are copied to this computer.
- Files only on this computer are added to GitHub.
- The same name with different content is a [conflict](#conflicts), and you choose.

The repository must use a branch named `main`.

## Everyday use

| To do this | In Settings | On the command line |
| --- | --- | --- |
| See the state | The **GitHub sync** card | `nerdgram sync status` |
| Send changes now | **Sync now** | `nerdgram sync now` |
| Bring in changes from GitHub | **Pull** | `nerdgram sync pull` |
| Settle a conflict | **Keep local**, **Keep both**, or **Use GitHub copy** | `nerdgram sync resolve [path] --keep local\|both\|remote` |
| Include or leave out tool documents | The check box under **Status** | `nerdgram sync documents on\|off` |

- `sync now`, `sync pull`, `sync resolve`, and `sync documents` exit with 1 when there is a problem or an open conflict, so a scheduled job can tell.
- `sync resolve` without a path applies to every open conflict.
- **Sync now** is also in the command palette.

What a pull does to your files:

- A changed file is replaced, and the previous text of a diagram or tool document is kept in **History**.
- A diagram or tool document deleted on GitHub goes to **Trash**.
- A data file has no history or Trash here. Its earlier versions are in the GitHub history.
- A file that is open in an editor is not replaced. It is listed as a conflict.

## Conflicts

A conflict is a file that needs your choice. **Nothing from that pull is applied until every conflict has an answer.** Then the rest of the pull comes in too.

| Settings says | What happened |
| --- | --- |
| Both copies changed | The same file was edited in both places. |
| This file was deleted on GitHub and changed on this computer | **Keep local** puts it back on GitHub. |
| This file was deleted on this computer and changed on GitHub | **Use GitHub copy** brings it back here. |
| This file is open in an editor | Close it to use the GitHub copy. |
| The GitHub copy is damaged | It is not a file NerdGram can open. **Keep local** repairs it. |
| GitHub no longer has any of your tool documents | An older release probably removed them. See [Use the same release](#use-the-same-release). |

| Choice | Result |
| --- | --- |
| **Keep local** | This computer's copy goes to GitHub. |
| **Use GitHub copy** | GitHub's copy replaces the local one, or deletes it when GitHub deleted the file. |
| **Keep both** | The local copy keeps its name. GitHub's copy is saved next to it, such as `Core (from GitHub).mmd`. |

The two previews start just above the first difference. NerdGram compares whole files. It does not merge lines inside a file.

## Several computers, or a new one

Connect each computer to the same repository. This is also how you restore a library: connect a new install and confirm that the repository has files.

- Pull before you start and after others have made changes. Nothing comes in by itself.
- Sync does not show who has a file open. A shared folder does. See [Team use](team-use.md).

### Use the same release

Run the same NerdGram release on every computer that shares a repository.

A release that does not know tool documents deletes them from GitHub on its next sync. This release then asks before it removes any on your computer. Choose **Keep local**, and upgrade the older install.

## Sign-in and tokens

The sign-in asks for the `repo` scope. It is the smallest OAuth scope that can create a private repository and write to it.

### Use a token instead

To limit access to one repository, create the repository yourself and set `NERDGRAM_GITHUB_TOKEN` to a fine-grained token with **Contents: Read and write** on it. A GitHub App token with the same permission also works. Skip the OAuth app, then connect with the repository's name.

### Token storage

| What | Where |
| --- | --- |
| Access token and refresh token | `<data>/.meta/github-token`, readable only by the user that runs NerdGram (mode `0600`) |
| Token from `NERDGRAM_GITHUB_TOKEN` | Memory only. It is never written to disk. |
| Account and repository name | `<data>/.meta/github-sync.json`. It holds no token. |
| Working copy for git | `<data>/.nerdgram-git`. It is hidden, and rebuilt when it is missing. |

- The token is never sent to the browser, logged, committed, or put in a URL.
- There is no system keychain, so protect the data folder with your operating system's permissions.

### Token refresh and expiry

If you left **Expire user access tokens** checked, GitHub ends each token after about 8 hours. NerdGram refreshes a device sign-in on its own, with no client secret.

If a refresh fails, the status says the authorization expired. Sign in again. A refresh token from another kind of sign-in needs `NERDGRAM_GITHUB_CLIENT_SECRET`.

### What another computer can do

A browser on another computer, and any browser when NerdGram runs in Docker, can:

- See the status, sync, pull, and settle conflicts
- Create the first private repository, or reconnect the one already set
- Include tool documents, when the repository is private

It cannot sign in, change the Client ID, choose a public or different repository, or disconnect. Those answer **403** with code `local_only`. Use the command line on the NerdGram machine.

## Disconnect

Select **Disconnect** in Settings, or run `nerdgram sync disconnect`.

| Removed from this computer | Kept |
| --- | --- |
| The token, the sync settings, and `.nerdgram-git` | Every file in your library, the GitHub repository, and your OAuth app |

To withdraw access on GitHub too, open [Authorized OAuth Apps](https://github.com/settings/applications). NerdGram does this for you when `NERDGRAM_GITHUB_CLIENT_SECRET` is set.

If you connect again, a file you deleted while disconnected comes back from GitHub.

## Troubleshooting

| Message | What to do |
| --- | --- |
| GitHub has changes that are not on this computer yet | Select **Pull**. |
| The same file changed on GitHub and on this computer | Settle the [conflicts](#conflicts). |
| The network is unavailable | Nothing. Changes are sent when the connection returns. Behind a company proxy, see [Corporate TLS inspection](troubleshooting.md#corporate-tls-inspection). |
| GitHub authorization expired, or GitHub rejected the saved authorization | Sign in again. |
| GitHub refused this request | Check that the token still has access to the repository. |
| GitHub rejected this client ID | Copy the Client ID again, and check that **Device Flow** is on. |
| That GitHub repository was not found | It was deleted or renamed, or the token cannot see it. Connect again with the right name. |
| GitHub rate limit reached | Wait. Changes stay on this computer until the limit resets. |
| GitHub changed a file, but NerdGram cannot read it on this computer | Fix that file's permissions, then pull again. |
| Sync does nothing on a shared folder | Only one install syncs at a time. See [Team use](team-use.md#github-sync). |

## See also

- [Configuration](configuration.md)
- [Team use](team-use.md)
- [Security model](security.md)
- [Data and backups](data-and-backups.md)
