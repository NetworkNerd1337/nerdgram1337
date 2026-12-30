# Team use

Each person runs NerdGram on their own computer. A team shares a library through a Git repository, a shared folder, or one instance on the LAN.

[Back to the documentation index](README.md)

## Contents

- [Why there are no accounts](#why-there-are-no-accounts)
- [Choose a setup](#choose-a-setup)
- [Recommended: Git sync](#recommended-git-sync)
- [Mode B: several instances on one library](#mode-b-several-instances-on-one-library)
- [Mode A: one instance on the LAN](#mode-a-one-instance-on-the-lan)
- [What the team shares](#what-the-team-shares)
- [What stays on each install](#what-stays-on-each-install)
- [What stays in the browser](#what-stays-in-the-browser)
- [Locks](#locks)
- [The share](#the-share)

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags. `<data>` is the data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. `<repo>` is the project folder, the git clone or the extracted ZIP.

## Why there are no accounts

NerdGram is a local app. It listens on `127.0.0.1`, and the library is plain files on your computer, so your operating system account and the folder's permissions protect them. A login in the app would add nothing: anyone who can open the files can go around it.

Opening the port to a network is a choice. NerdGram is then the only thing in front of the files, and anyone who can reach the port can use the page. If you do not trust everyone on that network, put a reverse proxy that asks for a sign-in in front of it. See [Reverse proxies](https.md#reverse-proxies).

## Choose a setup

| Setup | Use it when | Who controls access |
| --- | --- | --- |
| [Git sync](#recommended-git-sync), recommended | The team can use a Git server, in the cloud or in your company | The Git server: accounts, permissions, and history |
| [A shared folder](#mode-b-several-instances-on-one-library) (Mode B) | You cannot use a Git server, or a file must be locked while someone edits it | The SMB or NFS share |
| [One instance on the LAN](#mode-a-one-instance-on-the-lan) (Mode A) | The network is trusted | Nobody. Anyone who can reach the port can change the library. |

## Recommended: Git sync

Everyone runs NerdGram on their own computer, bound to localhost, and connects it to one repository. Each install keeps its own copy of the library and works without a connection.

- **Shared:** diagrams, their data files, and tool documents when each install includes them.
- **Not shared:** Trash, bookmarks, presets, NerdGram's own version history, and user templates.

What Git sync does not do:

- **Receiving is manual until you turn it on.** Sending is automatic. Each person turns on [automatic pull](github-sync.md#automatic-pull), or selects **Pull**, to get the others' changes.
- **There are no locks.** With [open file warnings](github-sync.md#open-file-warnings) on, NerdGram tells you when a teammate has the same file open. Both of you can still edit it.
- **It does not merge lines.** When two people change the same file, the second one keeps one whole copy, or both as two files.

Every install must run the same release. See [Use the same release](github-sync.md#use-the-same-release).

The steps are in [Share a repository with a team](github-sync.md#share-a-repository-with-a-team).

## Mode B: several instances on one library

This is the shared folder setup. Each person runs NerdGram. Point every install at the same folder on an SMB or NFS share.

**Every install must run the same release.** That applies to Docker, `npm`, git clone, and ZIP installs alike. Different releases on one folder are not supported. They are expected only for the few minutes of an upgrade, and [Upgrade a shared data folder](upgrading.md#upgrade-a-shared-data-folder) keeps that short. 3.5.0 and later warn when an install on the folder runs another release, and name that install.

- In Settings, set Diagram folder to that share. That value is `NERDGRAM_DATA_DIR`. It is stored in the instance file on that computer, not on the share. It applies on the next start.
- If the shell, a service file, or Docker already set `NERDGRAM_DATA_DIR`, the box is read-only and names the source. In Docker, change the volume mount.
- Leave `NERDGRAM_STRICT_INSTANCE` unset. When it is `1`, `true`, `yes`, or `on`, NerdGram refuses to start while another copy holds the folder.
- Pin every Docker install to the same `:vX.Y.Z`. [Pin a version](upgrading.md#pin-a-version) has the tag. `:latest` moves only after a pull.
- Set **Instance name** in Settings, for example `Lab laptop`. A name you type is at most 32 characters. Blank means the hostname. The name is used the next time a diagram is opened. It does not need a restart. Other installs on the folder use the same name in the mixed-release warning. A new name reaches them as soon as you save it.

A second install on this folder is expected. The data-folder note says another NerdGram is using the folder. That is not a warning.

Two processes that share one instance id are a warning. That is the same install started twice. A lock that cannot be read is a warning too.

## Mode A: one instance on the LAN

Use this on a trusted network only. Anyone who can reach the port can change the library, and there is no login.

One NerdGram runs on a computer the team can reach. Several browsers connect to that one process. They share its library, because there is only one copy.

**Node.** In Settings, set Host to that machine's address, or to `0.0.0.0` or `::`. Restart NerdGram. The saved Host applies on the next start. [Configuration](configuration.md) lists the bind and the Host allow-list.

**Docker.** Publish `<lan-ip>:8787:8787`. Set `NERDGRAM_ALLOWED_HOSTS` to that address, and `NERDGRAM_CORS_ORIGINS` to `http://<lan-ip>:8787`. The steps are [Publish on a LAN](install.md#publish-on-a-lan).

**HTTPS.** Traffic on the LAN is plain HTTP until you add a certificate. One certificate on that computer covers every browser. Each device has to trust the CA that signed it, or accept the browser's warning for one that NerdGram made. See [HTTPS](https.md).

This works only while that computer is on. It is not a copy on each laptop.

A second browser on this process is "another window on this computer". A save still checks the file. A diagram that changed on disk opens the usual conflict.

## What the team shares

In Mode B, everything stored in the library folder is shared, so the whole team works from one set of files.

- Diagrams (`.mmd`) and the data files next to them
- Trash. Anyone can restore what a teammate deleted.
- Bookmarks, in `.meta/favorites.json`
- Revision history and named baselines
- Style presets, including the default for new diagrams (`.meta/style-presets.json`)
- User templates, in `.templates/`
- Notes on syntax-reference pages (`.meta/syntax-overrides.json`)

Bookmarks and presets are one file each. If two people edit one of those at the same moment, the last save wins. A diagram save still detects a conflict when the file changed on disk. Every install must run the same release. An older install leaves a settings file that a newer release wrote, such as the style presets after the Mermaid 13 upgrade, unchanged and shows a warning until it is upgraded. [Upgrade a shared data folder](upgrading.md#upgrade-a-shared-data-folder) has the steps.

**Dashboard auto-refresh** is off until this browser picks an interval. Turn it on to see diagrams a teammate added, renamed, moved, or trashed, without reloading the page. See [Dashboard refresh](features.md#dashboard-refresh).

Automation API token hashes (`.meta/api-tokens.json`) and the Git sync token (`.meta/github-token` or `.meta/git-token`) also live in the library. Everyone on the share shares them.

## What stays on each install

Host, the HTTPS certificate, the instance id, the instance name, and the chosen Diagram folder belong to that install.

- On a Node install they are stored in `~/.nerdgram/instance.json`, or in `NERDGRAM_INSTANCE_FILE` when that is set. That file is not in the diagram folder.
- Docker, and a home directory on `/tmp`, use `/tmp/.nerdgram/instance.json` unless `NERDGRAM_INSTANCE_FILE` is set.
- A copy at `<data>/.meta/instance.json` lets the only container keep its name, Host, and id across a recreate. A second live container does not rewrite that copy. It takes a new id only while `.meta/instance-lock.json` for that id is still fresh. The image's `HOST=0.0.0.0` still chooses the bind.
- A certificate added in Settings is in the `https` folder beside that file. Each computer needs [its own](https.md#several-installs-on-one-library).
- The certificates of [other servers it trusts](https.md#where-the-list-is-kept) are beside that file too, so add them on each computer. Containers that share a volume share that list.
- Changing Host on one computer does not change the others. Host and Diagram folder both apply on the next start. Save both, then restart once. The restart note shows only while the saved value differs from the value this process started with.

## What stays in the browser

These are remembered in this browser, not in the library. A browser keeps them for one address, so they start fresh at a new one, including after HTTPS is turned on:

- Appearance: Light, Dark, or Match system
- Recent, the last diagrams opened here
- Dashboard auto-refresh
- Date and time format
- Other choices this browser remembers, such as which sections are folded

## Locks

- Opening a diagram writes a lock. The editor heartbeats every 15 seconds by updating that file in place.
- Closing the tab releases the lock, even when the file is still opening. If the browser crashes or the computer goes offline, the lock waits out 90 seconds.
- Another install can take over only after the holder closes the diagram, or after the heartbeat is older than 90 seconds. A crashed process of this same install on this computer drops its own lock right away.
- They see who has it: the instance name, and the hostname when the two differ. **Who's editing** in the sidebar lists those locks for the whole library, with the release of each install. A lock from 3.2.10 or earlier shows **Older release**. It is read-only.
- A save that lost the race says the file changed on disk. NerdGram does not merge the two edits.
- The install that does not hold `.meta/instance-lock.json` pauses background Git sync, update checks, and diagram sighting writes. Editor locks still say who has a diagram open.
- Recreating a container gets a new instance id only while the old `.meta/instance-lock.json` is still fresh, under 45 seconds. Diagram locks from that old container then wait out 90 seconds. Otherwise the only container keeps the id from `.meta/instance.json`.

## The share

Use SMB or NFS. The folder has to show new and removed files promptly. A stale cache can hide a lock that was just written, or keep showing a lock that was released.

- Do not use iCloud Drive, OneDrive, Dropbox, Google Drive, or another folder that copies files after the fact. A lock can arrive late, and two computers can each write a conflict copy. Those services are not supported. To share through the cloud, use [Git sync](#recommended-git-sync).
- Do not use exFAT or FAT. Use ext4, NTFS, or APFS behind SMB or NFS.
- On Samba, set `fruit:metadata = stream` and `vfs objects = fruit streams_xattr` so macOS metadata stays in xattrs.
- `._*` files (AppleDouble) and `.smbdelete*` files are left by the operating system. Delete them only when every NerdGram is stopped. They are not diagrams, and NerdGram does not read them.

**Can't read file** on a card means NerdGram could not read that diagram. It is not a Mermaid error, and it is not a lock. On a share, check that the share is connected, then choose **Retry**. [Troubleshooting](troubleshooting.md#cant-read-file) has the rest.

## See also

- [Install](install.md#publish-on-a-lan)
- [Configuration](configuration.md)
- [Upgrading](upgrading.md#pin-a-version)
- [Git sync](github-sync.md)
- [Data and backups](data-and-backups.md)
- [Troubleshooting](troubleshooting.md)
- [Security model](security.md)
