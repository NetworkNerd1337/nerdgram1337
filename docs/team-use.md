# Team use

NerdGram has no accounts, no roles, and no login. A team uses one of two setups.

[Back to the documentation index](README.md)

## Contents

- [Mode A: one instance on the LAN](#mode-a-one-instance-on-the-lan)
- [Mode B: several instances on one library](#mode-b-several-instances-on-one-library)
- [What the team shares](#what-the-team-shares)
- [What stays on each install](#what-stays-on-each-install)
- [What stays in the browser](#what-stays-in-the-browser)
- [Locks](#locks)
- [The share](#the-share)
- [Git sync](#git-sync)

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags. `<data>` is the data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. `<repo>` is the project folder, the git clone or the extracted ZIP.

Anyone who can open a published port can use the page. The browser routes have no login.

## Mode A: one instance on the LAN

One NerdGram runs on a computer the team can reach. Several browsers connect to that one process. They share its library, because there is only one copy.

**Node.** In Settings, set Host to that machine's address, or to `0.0.0.0` or `::`. Restart NerdGram. The saved Host applies on the next start. [Configuration](configuration.md) lists the bind and the Host allow-list.

**Docker.** Publish `<lan-ip>:8787:8787`. Set `NERDGRAM_ALLOWED_HOSTS` to that address, and `NERDGRAM_CORS_ORIGINS` to `http://<lan-ip>:8787`. The steps are [Publish on a LAN](install.md#publish-on-a-lan).

**HTTPS.** Traffic on the LAN is plain HTTP until you add a certificate. One certificate on that computer covers every browser. Each device has to trust the CA that signed it, or accept the browser's warning for one that NerdGram made. See [HTTPS](https.md).

This works only while that computer is on. It is not a copy on each laptop.

A second browser on this process is "another window on this computer". A save still checks the file. A diagram that changed on disk opens the usual conflict.

## Mode B: several instances on one library

Each person runs NerdGram. Point every install at the same folder on an SMB or NFS share.

**Every install must run the same release.** That applies to Docker, `npm`, git clone, and ZIP installs alike. Different releases on one folder are not supported. They are expected only for the few minutes of an upgrade, and [Upgrade a shared data folder](upgrading.md#upgrade-a-shared-data-folder) keeps that short. 3.5.0 and later warn when an install on the folder runs another release, and name that install.

- In Settings, set Diagram folder to that share. That value is `NERDGRAM_DATA_DIR`. It is stored in the instance file on that computer, not on the share. It applies on the next start.
- If the shell, a service file, or Docker already set `NERDGRAM_DATA_DIR`, the box is read-only and names the source. In Docker, change the volume mount.
- Leave `NERDGRAM_STRICT_INSTANCE` unset. When it is `1`, `true`, `yes`, or `on`, NerdGram refuses to start while another copy holds the folder.
- Pin every Docker install to the same `:vX.Y.Z`. [Pin a version](upgrading.md#pin-a-version) has the tag. `:latest` moves only after a pull.
- Set **Instance name** in Settings, for example `Lab laptop`. A name you type is at most 32 characters. Blank means the hostname. The name is used the next time a diagram is opened. It does not need a restart. Other installs on the folder use the same name in the mixed-release warning. A new name reaches them as soon as you save it.

A second install on this folder is expected. The data-folder note says another NerdGram is using the folder. That is not a warning.

Two processes that share one instance id are a warning. That is the same install started twice. A lock that cannot be read is a warning too.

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

- Do not use iCloud Drive, OneDrive, Dropbox, Google Drive, or another folder that copies files after the fact. A lock can arrive late, and two computers can each write a conflict copy. Those services are not supported. To share through the cloud, use [Git sync](#git-sync).
- Do not use exFAT or FAT. Use ext4, NTFS, or APFS behind SMB or NFS.
- On Samba, set `fruit:metadata = stream` and `vfs objects = fruit streams_xattr` so macOS metadata stays in xattrs.
- `._*` files (AppleDouble) and `.smbdelete*` files are left by the operating system. Delete them only when every NerdGram is stopped. They are not diagrams, and NerdGram does not read them.

**Can't read file** on a card means NerdGram could not read that diagram. It is not a Mermaid error, and it is not a lock. On a share, check that the share is connected, then choose **Retry**. [Troubleshooting](troubleshooting.md#cant-read-file) has the rest.

## Git sync

Git sync is optional. Use it when the cloud is allowed and you do not want one shared folder.

Each install keeps its own copy of one repository.

- **Shared:** diagrams, their data files, and tool documents when each install includes them.
- **Not shared:** Trash, bookmarks, presets, history, and user templates. No lock shows who has a file open.
- **Sending** is automatic. **Receiving** is not: each person selects **Pull**.
- When two people change the same file, the second one chooses which copy to keep.
- Every install must run the same release. See [Use the same release](github-sync.md#use-the-same-release).

[Git sync](github-sync.md) has the setup.

## See also

- [Install](install.md#publish-on-a-lan)
- [Configuration](configuration.md)
- [Upgrading](upgrading.md#pin-a-version)
- [Git sync](github-sync.md)
- [Data and backups](data-and-backups.md)
- [Troubleshooting](troubleshooting.md)
- [Security model](security.md)
