# Team use

NerdGram has no accounts and no roles.

[Back to the documentation index](README.md)

## Contents

- [Shared hub](#shared-hub)
- [Shared folder](#shared-folder)
- [Synced folders](#synced-folders)
- [GitHub sync](#github-sync)
- [Locks, heartbeats, and names](#locks-heartbeats-and-names)
- [Two engineers and one diagram](#two-engineers-and-one-diagram)

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags. `<data>` is the data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. `<repo>` is the project folder, the git clone or the extracted ZIP.

NerdGram has no accounts and no roles. Two or three engineers can still share diagrams. Use one of the three setups below. GitHub sync is the one to use when the cloud is allowed. The shared folder, with the instance-aware locks described here, is for a team that has to keep diagrams on local or on-premises storage.

## Shared hub

One NerdGram process listens on the LAN. Set Host to that machine's address, or to `0.0.0.0` or `::`, and open a browser at that address. [Configuration](configuration.md#configuration) has the bind, the Host allow-list, and the restart note. Everyone shares that one process. The editor lock is the lock that was already there: a second browser on the same server is "another window on this computer". The save still checks the file hash, so a diagram that changed on disk opens the usual conflict.

What this protects: a live lock inside that one process, and the save-conflict check. A browser that turns on [dashboard auto-refresh](features.md#dashboard-refresh) sees a diagram opened or changed from another browser on that same server without reloading the page.

What this does not do: it does not keep working when that computer is off, and it is not a copy on each laptop.

## Shared folder

Each engineer runs their own NerdGram. Set Diagram folder to the same directory on a share (SMB or NFS). That box sets `NERDGRAM_DATA_DIR`. The value is stored in the instance startup config, `~/.nerdgram/instance.json`, which is not on the share. On the next start, `getDataRoot()` reads it through `NERDGRAM_DATA_DIR`. If the shell, a service file, or Docker already set `NERDGRAM_DATA_DIR`, the box shows that value read-only and names the source. Docker stays read-only: change the volume mount.

Host is stored in that same instance file, not under `<data>/.meta/`. Changing Host on one computer does not change the others. An older `<data>/.meta/listen-host.json` is copied into the instance file once, when that file has no Host yet, and is then left in place and ignored. Saving Host and Diagram folder, then restarting once, applies both.

Each install creates an instance id the first time it starts and keeps it in that same file. Instance name defaults to the hostname. Set a friendlier name on the settings page, such as "Ryan's laptop". The name applies the next time a diagram is opened. It does not need a restart.

A lock file in `<data>/.meta/locks/` records `instanceId`, `instanceName`, and `hostname` along with the session, token, pid, and heartbeat. Older lock files that lack those fields still open. A fresh heartbeat from another install means the lock is held. The pid check runs only for this install on this computer. A lock from another install stays live until its heartbeat is older than 90 seconds, even when that pid does not exist here and even when both sides briefly share an instance id. A lock from an earlier boot of this same install is stale immediately only when that boot is proven dead: the hostname matches and the pid is gone, `.meta/instance-lock.json` has no fresh heartbeat for that boot, or that file is fresh and names this process and this instance id. A `docker restart` of the same container is the last case, because the new process rewrites the instance lock and the pid number often stays the same. Recreating the container (remove, then run on the same volume) gets a new hostname and a new instance id while the old instance lock is still fresh, so that diagram stays held until its heartbeat is 90 seconds old. If the old boot cannot be shown dead, the 90 second rule still applies, so a second live boot that shares the instance id cannot take the diagram. Another tab of this process is still "open in another window". The editor heartbeats every 15 seconds by updating the lock file in place. That refresh does not rename the file and does not write a `.bak`. Take over stays available only after the lock is stale. A 423 on the heartbeat makes that window read-only. It does not take the lock back. The read-only window asks again after a real release or a stale heartbeat. The second instance shows who has the diagram: the diagram name, the instance name, the hostname when the two differ, and the time it was opened.

The hash check is unchanged. A save that lost a race still reports that the file changed on disk.

Docker installs that share this folder should run the same image tag. [Pin a version](upgrading.md#pin-a-version) shows `:vX.Y.Z`. `:latest` moves only after `docker pull` or `docker compose pull`.

What this protects: a live "open on another instance" lock across installs that share the folder, and the existing save-conflict check. [Dashboard auto-refresh](features.md#dashboard-refresh) shows a diagram another install added, renamed, moved, or trashed, without reloading the page.

What this does not do: it does not merge two edits. The share has to report new and removed files promptly. Use a share that does not heavily cache file metadata. A stale cache can hide a lock that was just written, or keep showing a lock that was released. A folder that syncs after the fact is not this setup. See [Synced folders](#synced-folders).

exFAT and FAT are not supported for shared locking. Use ext4, NTFS, or APFS behind SMB or NFS. On Samba, set `fruit:metadata = stream` and `vfs objects = fruit streams_xattr` so macOS metadata stays in xattrs. `._*` files (AppleDouble) and `.smbdelete*` files are left by the operating system. They are safe to delete when every NerdGram is stopped. They are not diagrams, and NerdGram does not read them. The simplest share is one NerdGram process that several browsers open, under [Shared hub](#shared-hub), or [GitHub sync](#github-sync) when the cloud is allowed.

A second install on this folder is expected. The data-folder note says another NerdGram is using the folder and that background sync stays paused. It is not a "stop the other copy" warning. That warning is only for two processes that share one instance id, which is the same install started twice.

## Synced folders

Team locks need a folder that every instance reads at the same moment. That folder is an SMB or NFS share, as in [Shared folder](#shared-folder).

iCloud Drive, OneDrive, Dropbox, and Google Drive are not that kind of folder. They copy files after the fact. A file can stay a download-on-demand placeholder, and two computers can each write a conflict copy. A lock file can arrive late, or not at all, so the lock is not reliable. A read can also fail while a placeholder is still downloading. Those services are not supported for team use.

To share diagrams through the cloud, use [GitHub sync](#github-sync).

**Can't read file** on a dashboard card, or the same words in the editor, means NerdGram could not read that diagram. It is not a Mermaid parse error, and it is not a lock. The sentence under it says why, for example that the file may still be syncing or that this computer cannot read the folder. Wait for the sync to finish, or mark the folder always available offline, then choose **Retry**. On a share, check that the share is connected. The Diagram checks panel names the file in the same words, and the other diagrams are still checked.

## GitHub sync

Each instance has its own copy of one repository. GitHub sync does not grow a live "open elsewhere" lock between instances. GitHub, pull, and the conflict screen that is already in the app handle history. This is the recommended setup when the cloud is allowed. Use the shared folder when the diagrams have to stay on local or on-premises storage.

If two engineers change the same diagram before either one syncs, NerdGram's existing conflict screen appears at pull or sync time and asks which version to keep. That is uncommon. Nothing in the lock code changes for it, and GitHub sync's conflict model is the same as it was.

What this protects: history, and a choice when both copies changed.

What this does not do: it does not stop both people from editing at once, and it does not say who has the diagram open.

## Locks, heartbeats, and names

The holder is written into the lock when the diagram is opened. The heartbeat then updates that same file in place. A second instance that tries to open, edit, rename, move, or delete the diagram gets **423** with that holder's instance name, hostname, `acquiredAt`, and `heartbeatAt`. Those two times are ISO timestamps. The error sentence names the holder and does not include a clock time. `nerdgram` prints that sentence. The editor formats `acquiredAt` with [Date and time format](features.md#date-and-time-format). Renaming or moving a diagram updates click links in other files only after you confirm. A file that is open in an editor is skipped and named, on a shared process and on a shared folder. The read-only editor asks again on the heartbeat with `poll: true`. While the lock is still held, that request answers **200** with `held: true` and the same lock fields, so the browser does not log a **423** on every retry. Opening the diagram the first time still answers **423**. A **423** on the holder's own heartbeat means that window lost the lock. It stops writing and does not call acquire again. Take over replaces the lock only after it is stale. Closing the diagram removes the lock. A crashed process of this install on this computer drops its own lock immediately, because the pid is gone. A lock from another computer, or from another install, waits out the 90 second window. A read that catches a half-written lock retries, and if the file is still bad the lock is treated as held. It is not moved aside and it is not taken.

Set the instance name under **Instance name** on the settings page. A name you type is at most 32 characters. Blank means the hostname, which is not written into the field and is not cut down to 32. A hostname longer than that is shown shortened, and the full name is in the tooltip. History stores that configured name on each new revision and shows it next to the time, using [Date and time format](features.md#date-and-time-format). A blank name, and an older revision, say Unknown instance. The hostname is not stored in history. The id, the name, and the Host live in `~/.nerdgram/instance.json` (or `NERDGRAM_INSTANCE_FILE`). They are not copied onto the share, and GitHub sync does not upload `.meta`, so locks stay local to the folder that holds them. In Docker the process reads `/tmp/.nerdgram/instance.json` unless `NERDGRAM_INSTANCE_FILE` is set. A copy under `<data>/.meta/instance.json` lets the only container keep its name, Host, and id across a recreate. A second live container does not rewrite that copy, and it takes its own id when the copied id is already held. The image's `HOST=0.0.0.0` still chooses the bind.

Host and Diagram folder both apply on the next start. The restart note shows only while the saved value differs from the value this process started with. After a restart that is running the saved value, the note is gone. NerdGram does not restart itself. Saving both settings, then restarting once, applies both.

## Two engineers and one diagram

Engineer A's instance and Engineer B's instance both use one shared folder. A opens diagram A. The lock is written with A's instance name and hostname. B opens the same diagram, sees the live lock, and gets "open on Engineer A's laptop". B can read it and can take over only after A closes it or the heartbeat goes stale. Then B can open it.

```mermaid
sequenceDiagram
  participant A as Engineer A
  participant Share as Shared folder
  participant B as Engineer B
  A->>Share: Open diagram A and write the lock
  B->>Share: Read the live lock
  Note over B: Open on Engineer A's laptop
  alt A closes the diagram
    A->>Share: Release the lock
  else The heartbeat is older than 90 seconds
    Note over Share: The lock is stale
  end
  B->>Share: Open diagram A
```

## See also

- [Upgrading](upgrading.md#pin-a-version)
- [Configuration](configuration.md)
- [GitHub sync](github-sync.md)
- [Troubleshooting](troubleshooting.md)
- [Security model](security.md)
