import { useCallback, useEffect, useId, useState } from "react";
import { api } from "../api";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { useProgressTask } from "../hooks/useProgressTask";
import { formatDateTime } from "../lib/formatTime";
import type { BackupEntry, BackupEvery, BackupRestoreMode, BackupRestorePreview, BackupStatus } from "../types";
import { DialogHeader } from "./DialogHeader";
import { DocsLink } from "./DocsLink";
import { FolderPathInput } from "./FolderPathInput";
import { SettingsCard } from "./SettingsCard";
import { useCloseOnEscape } from "./useCloseOnEscape";

const DOCS = "/docs/docs/data-and-backups.md#scheduled-backups";
const DOCKER_DOCS = "/docs/docs/data-and-backups.md#backups-in-docker";
const SHORT_LIST = 5;

const EVERY: { id: BackupEvery; label: string }[] = [
  { id: "daily", label: "Every day" },
  { id: "weekly", label: "Every week" },
  { id: "off", label: "Only when I choose" },
];

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "The backup request failed.";
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function statusCopy(status: BackupStatus, when: (iso: string) => string, docker: boolean): { state: string; label: string; detail: string } {
  if (!status.folder) return { state: "setup", label: "Not set up", detail: docker ? "Mount a folder to start." : "Choose a folder to start." };
  if (status.folderError) return { state: "attention", label: "Folder not available", detail: status.folderError };
  if (status.last && !status.last.ok) return { state: "attention", label: "Last backup had a problem", detail: status.last.message };
  const newest = status.backups.find((item) => item.own && !item.beforeRestore && item.manifest);
  const next = status.nextAt && Date.parse(status.nextAt) > Date.now() + 60_000 ? ` The next one is due ${when(status.nextAt)}.` : "";
  if (!newest) return { state: "signed-in", label: "No backups yet", detail: status.every === "off" ? "" : "The first one starts within a few minutes." };
  return { state: "connected", label: "Backed up", detail: `${when(newest.createdAt)}.${next}` };
}

export function BackupSettings({ localPeer, docker }: { localPeer: boolean | null; docker: boolean }) {
  const ids = useId();
  const format = useDateTimeFormat();
  const when = useCallback((iso: string) => formatDateTime(iso, { format }), [format]);
  const runProgress = useProgressTask();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [folder, setFolder] = useState("");
  const [every, setEvery] = useState<BackupEvery>("daily");
  const [keep, setKeep] = useState("14");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [restoring, setRestoring] = useState<BackupEntry | null>(null);

  const show = useCallback((next: BackupStatus) => {
    setStatus(next);
    setFolder(next.folder ?? "");
    setEvery(next.every);
    setKeep(String(next.keep));
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.backups().then(
      (next) => {
        if (!cancelled) show(next);
      },
      (err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [show]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (err) {
      setError(messageOf(err));
      await api.backups().then(setStatus, () => undefined);
    } finally {
      setBusy(false);
    }
  };

  const folderFixed = status?.folderSource === "env" || localPeer === false;
  const keepNumber = Number(keep);
  const keepOk = Number.isInteger(keepNumber) && keepNumber >= 1 && keepNumber <= 365;
  const folderChanged = !folderFixed && folder.trim() !== (status?.folder ?? "");
  const changed = status !== null && (folderChanged || every !== status.every || keepNumber !== status.keep);
  const copy = status ? statusCopy(status, when, docker) : null;
  const backups = status?.backups ?? [];
  const listed = showAll ? backups : backups.slice(0, SHORT_LIST);

  return (
    <SettingsCard id="backups" title="Backups" summary={copy ? copy.label : "Full copies of the library in a folder you choose."}>
      <p>
        A backup is one file with everything in the library: documents, templates, history, Trash, bookmarks, and
        presets. Sign-in tokens are left out. <DocsLink href={DOCS}>About backups</DocsLink>
      </p>
      {copy ? (
        <p className="sync-status" data-state={copy.state} data-testid="backup-status">
          <span className="sync-status-label">{copy.label}</span>
          {copy.detail ? <span>{copy.detail}</span> : null}
        </p>
      ) : null}
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <div className="status-banner" role="status">{notice}</div> : null}

      <label htmlFor={`${ids}-folder`}>Backup folder</label>
      <FolderPathInput
        id={`${ids}-folder`}
        value={folder}
        disabled={busy || status === null || folderFixed}
        placeholder={docker || localPeer === false ? "Not set" : "An absolute path, such as /mnt/nas/nerdgram"}
        describedBy={`${ids}-folder-help`}
        onChange={setFolder}
      />
      <p id={`${ids}-folder-help`}>
        {status?.folderSource === "env" ? (
          <><code>NERDGRAM_BACKUP_DIR</code> sets this folder.</>
        ) : docker ? (
          <>A container can only use folders that are mounted into it.</>
        ) : localPeer === false ? (
          <>Choose the folder on the NerdGram machine, in Settings or with <code>nerdgram backup set --folder</code>.</>
        ) : (
          "Another drive or a network share protects you best. A OneDrive, Dropbox, or Google Drive folder works too."
        )}
      </p>
      {docker && status && !status.folder ? (
        <ol className="sync-steps" data-testid="backup-docker-steps">
          <li>On the host, make a folder that uid 1001 can write, such as <code>/srv/nerdgram-backups</code>.</li>
          <li>Mount it: <code>-v /srv/nerdgram-backups:/backups</code></li>
          <li>Name it: <code>-e NERDGRAM_BACKUP_DIR=/backups</code></li>
          <li>Recreate the container. <DocsLink href={DOCKER_DOCS}>Commands for docker run and Compose</DocsLink></li>
        </ol>
      ) : null}
      <div className="backup-fields">
        <div>
          <label htmlFor={`${ids}-every`}>Back up</label>
          <select id={`${ids}-every`} value={every} disabled={busy || status === null} onChange={(event) => setEvery(event.target.value as BackupEvery)}>
            {EVERY.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-keep`}>Backups to keep</label>
          <input
            id={`${ids}-keep`}
            type="number"
            min={1}
            max={365}
            value={keep}
            disabled={busy || status === null}
            aria-invalid={!keepOk}
            onChange={(event) => setKeep(event.target.value)}
          />
        </div>
      </div>
      <div className="modal-actions">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !changed || !keepOk}
          onClick={() => void run(async () => {
            show(await api.saveBackupSettings({ ...(folderChanged ? { folder: folder.trim() } : {}), every, keep: keepNumber }));
            setNotice("Saved.");
          })}
        >
          Save
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || changed || !status?.folder}
          onClick={() => void run(async () => {
            const outcome = await runProgress("Backing up the library", async (progress) => {
              progress.step("Writing the backup and reading it back");
              return api.runBackup();
            }, { cancellable: false });
            if (outcome.status !== "done") return;
            show(outcome.value);
            if (outcome.value.last?.ok) setNotice(outcome.value.last.message);
          })}
        >
          Back up now
        </button>
      </div>

      {backups.length > 0 ? (
        <section className="backup-list" aria-label="Backups in this folder">
          <h3>Backups in this folder</h3>
          {listed.map((item) => (
            <div className="token-row" key={item.name} data-testid="backup-row">
              <div>
                <strong>{when(item.createdAt)}</strong>
                <p>
                  {item.manifest ? `${plural(item.manifest.documents, "document")} · ${sizeText(item.sizeBytes)}` : "Damaged. This file cannot be restored."}
                  {item.beforeRestore ? " · made before a restore" : ""}
                  {!item.own && item.manifest?.instanceName ? ` · from ${item.manifest.instanceName}` : ""}
                </p>
              </div>
              <div className="token-row-actions">
                <button type="button" className="btn btn-ghost" disabled={busy || !item.manifest} aria-label={`Restore the backup from ${when(item.createdAt)}`} onClick={() => setRestoring(item)}>
                  Restore
                </button>
              </div>
            </div>
          ))}
          {backups.length > SHORT_LIST ? (
            <button type="button" className="btn btn-ghost" onClick={() => setShowAll((value) => !value)}>
              {showAll ? "Show fewer" : `Show all ${backups.length}`}
            </button>
          ) : null}
        </section>
      ) : null}

      {restoring ? (
        <RestoreDialog
          backup={restoring}
          when={when}
          onClose={() => setRestoring(null)}
          onRestore={(mode) => {
            const { name } = restoring;
            setRestoring(null);
            void run(async () => {
              const outcome = await runProgress("Restoring the backup", async (progress) => {
                progress.step(mode === "copy" ? "Copying the files" : "Making a safety backup, then writing the files");
                return api.restoreBackup(name, mode);
              }, { cancellable: false });
              if (outcome.status !== "done") return;
              const { written, folder: target } = outcome.value;
              setNotice(
                target
                  ? `Restored ${plural(written, "file")} into the folder ${target}.`
                  : `Restored ${plural(written, "library file")}. The library as it was before is in the newest backup.`,
              );
              show(await api.backups());
            });
          }}
        />
      ) : null}
    </SettingsCard>
  );
}

function RestoreDialog({
  backup,
  when,
  onClose,
  onRestore,
}: {
  backup: BackupEntry;
  when: (iso: string) => string;
  onClose: () => void;
  onRestore: (mode: BackupRestoreMode) => void;
}) {
  const titleId = useId();
  const [mode, setMode] = useState<BackupRestoreMode>("copy");
  const [preview, setPreview] = useState<BackupRestorePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useCloseOnEscape(onClose);

  useEffect(() => {
    let cancelled = false;
    api.previewBackup(backup.name).then(
      (next) => {
        if (!cancelled) setPreview(next);
      },
      (err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [backup.name]);

  const shown = preview ? preview.added + preview.changed : 0;
  const nothing = preview !== null && mode === "replace" && shown + preview.settings === 0;
  const blocked = mode === "replace" && (preview?.open.length ?? 0) > 0;
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal wide backup-restore" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <DialogHeader title="Restore a backup" titleId={titleId} onClose={onClose} />
        <div className="modal-scroll">
          <p>From {when(backup.createdAt)}, with {plural(backup.manifest?.documents ?? 0, "document")}. Neither choice deletes anything.</p>
          <fieldset className="appearance-choices">
            <legend className="sr-only">How to restore</legend>
            <label className="sync-check">
              <input type="radio" name="restore-mode" autoFocus checked={mode === "copy"} onChange={() => setMode("copy")} />
              <span><strong>Into a new folder.</strong> Nothing you have now changes. Use this to get a few files back.</span>
            </label>
            <label className="sync-check">
              <input type="radio" name="restore-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />
              <span><strong>Over the library.</strong> Files that are missing or different go back to how they were. A safety backup is made first.</span>
            </label>
          </fieldset>
          {error ? <div className="error-banner" role="alert">{error}</div> : null}
          {!preview && !error ? <p role="status">Checking the backup…</p> : null}
          {preview && mode === "replace" ? (
            <div data-testid="restore-preview">
              <dl className="backup-counts">
                <div><dt>Added</dt><dd>{preview.added}</dd></div>
                <div><dt>Replaced</dt><dd>{preview.changed}</dd></div>
                <div><dt>The same</dt><dd>{preview.same}</dd></div>
                <div><dt>Only here, kept</dt><dd>{preview.onlyHere}</dd></div>
              </dl>
              {preview.settings > 0 ? <p>{plural(preview.settings, "file")} of templates, history, Trash, bookmarks, and presets {preview.settings === 1 ? "is" : "are"} restored too.</p> : null}
              {blocked ? <div className="error-banner" role="alert">Close {preview.open.join(", ")} first. {preview.open.length === 1 ? "It is" : "They are"} open in an editor.</div> : null}
              {nothing ? <p>The library already matches this backup.</p> : null}
              {preview.paths.length > 0 ? (
                <ul className="backup-paths" tabIndex={0} aria-label="Files that change">
                  {preview.paths.map((item) => (
                    <li key={item.path}><span>{item.path}</span><span>{item.change === "added" ? "Added" : "Replaced"}</span></li>
                  ))}
                  {shown > preview.paths.length ? <li>And {shown - preview.paths.length} more</li> : null}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!preview || nothing || blocked} onClick={() => onRestore(mode)}>
            {mode === "copy" ? "Restore into a new folder" : "Restore over the library"}
          </button>
        </div>
      </div>
    </div>
  );
}
