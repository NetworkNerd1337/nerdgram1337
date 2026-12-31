# Data and backups

Where your library is, and how to keep and restore copies of it.

[Back to the documentation index](README.md)

## Contents

- [Scheduled backups](#scheduled-backups)
- [Restore](#restore)
- [Backups in Docker](#backups-in-docker)
- [What is in the data folder](#what-is-in-the-data-folder)
- [Copy the folder yourself](#copy-the-folder-yourself)
- [Settings files and quarantine](#settings-files-and-quarantine)

## Scheduled backups

NerdGram writes a full copy of the library to a folder you choose, every day or every week. Backups are off until you choose the folder.

1. Open **Settings**, then **Backups**.
2. Enter the **Backup folder**. As you type, NerdGram lists the folders that match. Use Up and Down, then Enter or Tab to open one. It must be an absolute path outside the library, and it must exist or have a parent that exists.
3. Choose how often to back up and how many backups to keep. The defaults are every day and 14.
4. Select **Save**, then **Back up now** to make the first one.

Only a browser on the NerdGram machine can change the folder. On a headless machine, use the command line:

```bash
nerdgram backup set --folder /mnt/nas/nerdgram --every daily --keep 14
nerdgram backup now
```

### Where to keep them

| Folder | Good for |
| --- | --- |
| Another drive | A failed disk |
| A network share (SMB or NFS) | A failed computer |
| A OneDrive, Dropbox, or Google Drive folder | A failed computer, or a site problem |

A cloud-synced folder is fine for backups, because each backup is one finished file. It is not a good place for the library itself.

### What is in a backup

| Included | Left out |
| --- | --- |
| Diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, site packages, and data files | Sign-in and automation tokens |
| Your templates | Git sync settings and its mirror |
| History and Trash | Host, the HTTPS certificate and key, trusted servers, and instance settings, which belong to one install |
| Bookmarks, style presets, and other library settings | Locks, thumbnails, and the search index, which NerdGram makes again |

A backup holds your network documentation and is not encrypted. Keep it where only the right people can read it.

### How it behaves

- Each backup is a standard `.tar.gz` file named `nerdgram-backup-<install>-<date>-<time>.tar.gz`, in UTC. Any archive tool opens it. Your files are under `library/`.
- NerdGram reads each new backup from start to end before it counts it as finished.
- A backup that was missed because NerdGram was not running is made soon after the next start.
- Old backups are removed only after a new one succeeds. NerdGram removes only its own files, so several installs can share one folder.
- An empty or incomplete backup never removes an older one.
- If the folder is not there, such as an unplugged drive, NerdGram does not create it. The Backups card and the data folder checks show the problem until a backup succeeds.

[Git sync](github-sync.md) is not a replacement. It copies documents only, without history, Trash, bookmarks, or presets.

## Restore

In **Settings**, **Backups**, select **Restore** beside a backup. Neither choice deletes anything.

| Choice | What it does |
| --- | --- |
| **Into a new folder** | Puts the documents in a new library folder, such as `Restored 2026-01-15`. Nothing you have now changes. Use it to get a few files back. |
| **Over the library** | Shows which files are added and replaced, makes a safety backup, then writes them. Templates and settings go back too. |

With **Over the library**:

- Files that are only in the library now stay.
- History and Trash that are missing are put back. What you have now is kept.
- NerdGram stops before it writes anything if a file it would replace is open in an editor.
- To undo it, restore the backup marked **made before a restore**. The newest 3 are kept.

From the command line:

```bash
nerdgram backup status
nerdgram backup restore latest
nerdgram backup restore latest --in-place
nerdgram backup restore latest --in-place --yes
```

`restore` alone copies into a new folder. `--in-place` shows what would change, and `--yes` does it.

### Move to a new computer

1. Install NerdGram on the new computer.
2. Copy the backup file into a folder there, and set it as the backup folder.
3. Restore it **Over the library**.
4. Sign in to Git sync and create automation tokens again. They are not in the backup.

## Backups in Docker

A container cannot reach a folder on the host by its path. It sees only the folders you mount into it.

| Path | Example |
| --- | --- |
| On the host | `/srv/nerdgram-backups` |
| In the container, which `NERDGRAM_BACKUP_DIR` names | `/backups` |

NerdGram refuses a folder that is not on a mount, because those backups would be lost when the container is recreated. The container runs as uid 1001, which must be able to write there.

```bash
sudo mkdir -p /srv/nerdgram-backups
sudo chown 1001:1001 /srv/nerdgram-backups
```

For a network share, mount the share on the host first, then use that folder. On Docker Desktop for Windows or macOS, use a folder that Docker Desktop is allowed to share, and skip the `chown`.

With `docker run`, add these two options before the image name:

```text
-e NERDGRAM_BACKUP_DIR=/backups
-v /srv/nerdgram-backups:/backups
```

With Compose, put this in `compose.override.yaml` next to `compose.yaml`, then run `docker compose up -d`:

```yaml
services:
  nerdgram:
    environment:
      NERDGRAM_BACKUP_DIR: /backups
    volumes:
      - /srv/nerdgram-backups:/backups
```

The schedule starts on its own, every day. Change it in Settings, or with `docker exec nerdgram1337 nerdgram backup set --every weekly --keep 8`.

## What is in the data folder

By default, the library is `diagrams/` inside the project. The server creates that folder on startup if it is missing and prints its path as `Data directory:`.

In Docker, the named volume `nerdgram-data` mounted at `/data` is the whole library:

- `.mmd` files and the data files next to them
- `.meta`, including trash, bookmarks (`favorites.json`), revision history and baselines, locks, thumbnails, the search index, style presets, `updates.json`, syntax-reference notes, a synced reference, API token hashes, and the GitHub token
- `.templates/`, the templates you saved
- `.nerdgram-git`, the Git sync mirror, once sync has been connected

[Storage](features.md#storage), at the bottom of the sidebar, shows how much room each of these takes and can empty Trash, clear thumbnails, and thin out history.

An older volume may still contain `.meta/listen-host.json`. That file is not the Host setting. The Host setting lives in the instance file. In Docker that file is `/tmp/.nerdgram/instance.json` unless `NERDGRAM_INSTANCE_FILE` is set, and it stays off the volume.

Copy the whole volume, including those hidden directories. One volume is one workspace. Use that volume, a local folder, or an SMB or NFS share. Do not share a cloud-synced folder across machines. [Install](install.md#docker) has the note. [Team use](team-use.md) has the ways a team shares the library.

Startup checks the folder and records problems in `GET /api/doctor`. A bad settings or history file is copied to `.meta/quarantine` and replaced with a fresh copy. Diagrams are not part of that copy.

A copy at `/data/.meta/instance.json` keeps the name, Host, and id across a recreate of the only container. A second live container does not rewrite that copy. The image's `HOST=0.0.0.0` still overrides the saved Host setting.

## Copy the folder yourself

Scheduled backups do this for you. Use these steps for an exact copy of everything, including tokens.

Stop the container, then copy the volume out. `tar` is in the image. The entrypoint is the server, so replace it, and use the image you actually run. A checkout build is `nerdgram1337:local`. The published image is `ghcr.io/networknerd1337/nerdgram1337:latest`. [`compose.yaml`](../compose.yaml) uses that tag. A cached `:latest` moves when you pull again. To stay on one release, see [Pin a version](upgrading.md#pin-a-version). How long an older tag stays is in [Supported versions](releases.md#supported-versions). The process runs as uid 1001, so the folder that receives the archive has to be writable by that user.

Local build:

```bash
docker stop nerdgram1337
mkdir -p nerdgram-backup
sudo chown 1001:1001 nerdgram-backup
docker run --rm --entrypoint tar \
  -v nerdgram-data:/data:ro \
  -v "$PWD/nerdgram-backup":/backup \
  nerdgram1337:local \
  -C /data -czf /backup/nerdgram-data.tgz .
sudo chown "$(id -u):$(id -g)" nerdgram-backup/nerdgram-data.tgz
```

Published image. Same command, with `ghcr.io/networknerd1337/nerdgram1337:latest` in place of `nerdgram1337:local`:

```bash
docker stop nerdgram1337
mkdir -p nerdgram-backup
sudo chown 1001:1001 nerdgram-backup
docker run --rm --entrypoint tar \
  -v nerdgram-data:/data:ro \
  -v "$PWD/nerdgram-backup":/backup \
  ghcr.io/networknerd1337/nerdgram1337:latest \
  -C /data -czf /backup/nerdgram-data.tgz .
sudo chown "$(id -u):$(id -g)" nerdgram-backup/nerdgram-data.tgz
```

The archive is the whole `/data` tree, including hidden `.meta` and, when sync has been connected, `.nerdgram-git`. A bind mount is a normal directory. Copy that directory the same way, including those hidden folders.

On a Node install, copy the `diagrams/` folder, or the directory `NERDGRAM_DATA_DIR` points at, the same way you copy any other personal folder. Include the hidden `.meta` directory. The in-app folder tree hides `.meta`. The `.mmd` files themselves stay plain text.

`git` ignores extra files under `diagrams/` and ignores `diagrams/.meta/`. The sample diagrams, including `WAN.mmd` and `Sites/Atlanta.mmd`, are tracked. A custom `NERDGRAM_DATA_DIR` outside the repo is not part of the git checkout.

Do not run `docker volume rm` on a volume you still want.

## Settings files and quarantine

NerdGram's own settings and history files under `.meta` carry `schemaVersion`. Files that already had `version` keep it as a legacy alias. A file from an older build is migrated in place after a copy is written to `.meta/backups/<fromVersion>-<time>/`. The last 3 of those backups are kept. A file from a newer build is not overwritten. NerdGram serves a fresh copy and asks you to upgrade or restore. Diagram files are not migrated by this step.

`.meta/instance-lock.json` is the heartbeat for this process. A second install on the same folder is a note. That is expected on a shared library.

Two processes that share one instance id are a warning. That is the same install started twice. A lock that cannot be read is a warning too. `nerdgram doctor` does not take that lock.

Quarantine copies stay under `.meta/quarantine/<time>/`. Settings and the data-folder dialog can restore one of the 10 most recent sets. `nerdgram doctor --restore <time>` does the same. None of these paths modify, move, or delete a diagram.

## See also

- [Install](install.md)
- [Team use](team-use.md)
- [Upgrading](upgrading.md)
- [Configuration](configuration.md)
