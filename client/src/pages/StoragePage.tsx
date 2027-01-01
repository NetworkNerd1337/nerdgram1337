import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useCommandHost } from "../components/commandPaletteContext";
import { DocsLink } from "../components/DocsLink";
import { HeaderActions } from "../components/HeaderActions";
import { StorageBar } from "../components/StorageBar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { WorkspaceSidebar } from "../components/WorkspaceSidebar";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useStorageReport } from "../hooks/useStorageReport";
import { libraryEditHref } from "../lib/circuitPaths";
import { confirmChoice } from "../lib/confirmChoice";
import { formatDateTime } from "../lib/formatTime";
import { announceLibraryChange } from "../lib/libraryChange";
import { pageTitle } from "../lib/pageTitle";
import { displayName } from "../lib/paths";
import {
  bytesText,
  countText,
  diskLevel,
  diskNote,
  documentParts,
  documentType,
  keptParts,
  LEVEL_TEXT,
  onDiskText,
  percentText,
  placeInText,
  placeText,
  sumBytes,
  type StoragePart,
} from "../lib/storage";
import { loadStorage } from "../lib/storageReport";
import type { DiskUse, StorageReport } from "../types";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="storage-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DiskSection({ report }: { report: StorageReport }) {
  const { disk, docker, library } = report;
  const { fileSystem, space } = disk;
  const level = diskLevel(disk);
  const note = diskNote(disk, docker);
  const others = space ? Math.max(0, space.usedBytes - library.total.bytes) : 0;
  const parts: StoragePart[] = space
    ? [
        { id: "library", label: "This library", bytes: Math.min(library.total.bytes, space.usedBytes), files: 0 },
        { id: "others", label: "Everything else", bytes: others, files: 0 },
        ...(space.reservedBytes > 0 ? [{ id: "reserved", label: "Kept back by the system", bytes: space.reservedBytes, files: 0 }] : []),
        { id: "free", label: "Free", bytes: space.freeBytes, files: 0 },
      ]
    : [];
  return (
    <section className="storage-card" aria-labelledby="storage-disk" data-testid="storage-disk">
      <div className="storage-card-head">
        <h2 id="storage-disk">The disk</h2>
        <span className="storage-chip">{fileSystem.name}</span>
        <span className="storage-soft">{placeText(disk, docker)}</span>
        {level === "ok" ? null : (
          <span className="storage-level" data-level={level}>
            {LEVEL_TEXT[level]}
          </span>
        )}
      </div>
      {space ? (
        <>
          <p className="storage-headline">
            <strong>{bytesText(space.freeBytes)}</strong> free of {bytesText(space.totalBytes)}
          </p>
          <StorageBar parts={parts} label="Disk" />
          <ul className="storage-key">
            {parts.map((part) => (
              <li key={part.id}>
                <span className="storage-swatch" data-part={part.id} aria-hidden="true" />
                {part.label} <strong>{bytesText(part.bytes)}</strong>
                <span className="storage-soft">{percentText(part.bytes, space.totalBytes)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>This file system does not report its size.</p>
      )}
      <dl className="storage-facts">
        <Fact label="Library folder">
          <code>{library.folder}</code>
        </Fact>
        {fileSystem.source ? (
          <Fact label={fileSystem.place === "network" ? "Server and share" : "Device"}>
            <code>{fileSystem.source}</code>
          </Fact>
        ) : null}
        {fileSystem.mountPoint ? (
          <Fact label="Mounted at">
            <code>{fileSystem.mountPoint}</code>
          </Fact>
        ) : null}
        {fileSystem.type && fileSystem.type.toLowerCase() !== fileSystem.name.toLowerCase() ? (
          <Fact label="System type">
            <code>{fileSystem.type}</code>
          </Fact>
        ) : null}
      </dl>
      {note ? <p className="storage-note">{note}</p> : null}
    </section>
  );
}

/** A bar and its table. Pointing at either one shows the same part in the other. */
function Breakdown({ title, parts, empty }: { title: string; parts: readonly StoragePart[]; empty: string }) {
  const [active, setActive] = useState<string | null>(null);
  const total = sumBytes(parts);
  return (
    <div className="storage-breakdown">
      <h3>{title}</h3>
      {parts.length === 0 ? (
        <p className="storage-soft">{empty}</p>
      ) : (
        <>
          <StorageBar parts={parts} label={title} active={active} onActive={setActive} />
          <table className="storage-table">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Files</th>
                <th scope="col">Size</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {parts.map((part) => (
                <tr
                  key={part.id}
                  data-active={active === part.id || undefined}
                  onPointerEnter={() => setActive(part.id)}
                  onPointerLeave={() => setActive(null)}
                >
                  <th scope="row">
                    <span className="storage-swatch" data-part={part.id} aria-hidden="true" />
                    {part.label}
                  </th>
                  <td>{part.files.toLocaleString()}</td>
                  <td>{bytesText(part.bytes)}</td>
                  <td>{percentText(part.bytes, total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function LibrarySection({ report }: { report: StorageReport }) {
  const { library, disk } = report;
  const share = disk.space && library.total.bytes > 0 ? `The library is ${percentText(library.total.bytes, disk.space.totalBytes)} of the disk.` : null;
  const about = [share, onDiskText(library)].filter(Boolean).join(" ");
  return (
    <section className="storage-card" aria-labelledby="storage-library" data-testid="storage-library">
      <div className="storage-card-head">
        <h2 id="storage-library">This library</h2>
      </div>
      <p className="storage-headline">
        <strong>{bytesText(library.total.bytes)}</strong> in {countText(library.total.files, "file")}
      </p>
      {about ? <p className="storage-soft">{about}</p> : null}
      <div className="storage-pair">
        <Breakdown title="Your documents by type" parts={documentParts(report)} empty="The library has no documents yet." />
        <Breakdown title="What NerdGram keeps for them" parts={keptParts(report)} empty="Nothing yet." />
      </div>
      {library.unreadable > 0 ? (
        <p className="storage-note" data-tone="warn">
          {countText(library.unreadable, "file or folder", "files or folders")} could not be read, so the numbers leave them out. Check the
          permissions of the library folder.
        </p>
      ) : null}
    </section>
  );
}

function OtherDisk({ disk, docker }: { disk: DiskUse; docker: boolean }) {
  return (
    <Fact label="Its disk">
      {disk.fileSystem.name}, {placeInText(disk, docker)}
      {disk.space ? `. ${bytesText(disk.space.freeBytes)} free of ${bytesText(disk.space.totalBytes)}` : ""}
    </Fact>
  );
}

function SyncSection({ sync, docker }: { sync: NonNullable<StorageReport["sync"]>; docker: boolean }) {
  const [remote, setRemote] = useState<number | null | undefined>(undefined);
  const github = sync.place === "GitHub";
  useEffect(() => {
    if (!github) return;
    let dead = false;
    void api
      .storageRemote()
      .then((answer) => {
        if (!dead) setRemote(answer.bytes);
      })
      .catch(() => {
        if (!dead) setRemote(null);
      });
    return () => {
      dead = true;
    };
  }, [github, sync.repository]);
  return (
    <section className="storage-card" aria-labelledby="storage-sync" data-testid="storage-sync">
      <div className="storage-card-head">
        <h2 id="storage-sync">Git sync repository</h2>
      </div>
      <p className="storage-headline">
        <strong>{bytesText(sync.files.bytes + sync.history.bytes)}</strong> on this computer
      </p>
      <StorageBar
        parts={[
          { id: "sync-files", label: "Files", ...sync.files },
          { id: "sync-history", label: "Git history", ...sync.history },
        ]}
        label="Git sync copy"
      />
      <ul className="storage-key">
        <li>
          <span className="storage-swatch" data-part="sync-files" aria-hidden="true" />
          Files <strong>{bytesText(sync.files.bytes)}</strong>
          <span className="storage-soft">{countText(sync.files.files, "file")}</span>
        </li>
        <li>
          <span className="storage-swatch" data-part="sync-history" aria-hidden="true" />
          Git history <strong>{bytesText(sync.history.bytes)}</strong>
        </li>
      </ul>
      <dl className="storage-facts">
        <Fact label="Repository">
          {sync.htmlUrl ? (
            <a href={sync.htmlUrl} target="_blank" rel="noopener noreferrer">
              {sync.repository ?? sync.place}
            </a>
          ) : (
            (sync.repository ?? sync.place)
          )}
        </Fact>
        {github ? (
          <Fact label="Size on GitHub">
            {remote === undefined ? "Asking GitHub…" : remote === null ? "GitHub did not say." : `${bytesText(remote)}, which GitHub updates now and then`}
          </Fact>
        ) : null}
        {sync.disk ? <OtherDisk disk={sync.disk} docker={docker} /> : null}
      </dl>
    </section>
  );
}

function BackupSection({ backups, docker }: { backups: StorageReport["backups"]; docker: boolean }) {
  return (
    <section className="storage-card" aria-labelledby="storage-backups" data-testid="storage-backups">
      <div className="storage-card-head">
        <h2 id="storage-backups">Backups</h2>
      </div>
      {backups ? (
        <>
          {backups.error ? (
            <p className="storage-note" data-tone="warn">
              {backups.error}
            </p>
          ) : (
            <p className="storage-headline">
              {backups.total.files > 0 ? (
                <>
                  <strong>{bytesText(backups.total.bytes)}</strong> in {countText(backups.total.files, "backup")}
                </>
              ) : (
                "No backups yet"
              )}
            </p>
          )}
          <dl className="storage-facts">
            <Fact label="Backup folder">
              <code>{backups.folder}</code>
            </Fact>
            {backups.disk ? <OtherDisk disk={backups.disk} docker={docker} /> : null}
          </dl>
          {backups.sameDisk ? (
            <p className="storage-note" data-tone="warn">
              The backups are on the same disk as the library. If that disk fails, both are lost.
            </p>
          ) : null}
        </>
      ) : (
        <p>No backup folder is chosen, so there is no second copy of this library here.</p>
      )}
      <p>
        <Link to="/settings#backups">{backups ? "Backup settings" : "Set up backups"}</Link>
      </p>
    </section>
  );
}

const KEEP_CHOICES = [50, 25, 10, 5];

function CleanUpSection({ report }: { report: StorageReport }) {
  const [keep, setKeep] = useState(25);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; failed: boolean } | null>(null);
  const { trash, previews, history } = report.library.kept;
  const off = busy || !report.canCleanUp;

  /** `work` answers with what was done, or null when the person chose Cancel. */
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setResult(null);
    try {
      const text = await work();
      if (text) setResult({ text, failed: false });
    } catch (err) {
      setResult({ text: err instanceof Error ? err.message : "The clean-up failed.", failed: true });
    } finally {
      setBusy(false);
    }
  };

  const emptyTrash = () =>
    run(async () => {
      const ok = await confirmChoice({
        title: "Empty trash",
        message: `Empty the trash? This permanently deletes everything in it and frees about ${bytesText(trash.bytes)}.`,
        confirmLabel: "Empty trash",
        danger: true,
      });
      if (!ok) return null;
      const { purged } = await api.emptyTrash();
      await loadStorage(true);
      announceLibraryChange();
      return `${countText(purged, "item")} deleted from Trash.`;
    });

  const clearPreviews = () =>
    run(async () => {
      const ok = await confirmChoice({
        title: "Clear cached previews",
        message: `Clear the cached previews? This frees about ${bytesText(previews.bytes)}. Each one is drawn again when its card is shown.`,
        confirmLabel: "Clear previews",
      });
      if (!ok) return null;
      const { removed } = await api.clearPreviews();
      await loadStorage(true);
      return `${countText(removed, "cached preview")} cleared.`;
    });

  const thinHistory = () =>
    run(async () => {
      const plan = await api.previewThinHistory(keep);
      const open = plan.skipped > 0 ? ` ${countText(plan.skipped, "open document")} ${plan.skipped === 1 ? "is" : "are"} left alone.` : "";
      if (plan.revisions === 0) return `No closed document has more than ${keep} unnamed versions, so there is nothing to remove.${open}`;
      const ok = await confirmChoice({
        title: "Thin out version history",
        message: `Permanently delete ${countText(plan.revisions, "old version")} of ${countText(plan.documents, "document")}? This frees about ${bytesText(plan.bytes)}. The newest ${keep} versions of each document and every named version stay.${open}`,
        confirmLabel: "Delete old versions",
        danger: true,
      });
      if (!ok) return null;
      const done = await api.thinHistory(keep);
      await loadStorage(true);
      return `${countText(done.revisions, "old version")} deleted.`;
    });

  return (
    <section className="storage-card" aria-labelledby="storage-cleanup" data-testid="storage-cleanup">
      <div className="storage-card-head">
        <h2 id="storage-cleanup">Clean up</h2>
        <span className="storage-soft">Your documents are never changed.</span>
      </div>
      {report.canCleanUp ? null : (
        <p className="storage-note" data-tone="warn">
          NerdGram cannot write to the library folder, so clean-up is off.
        </p>
      )}
      <ul className="storage-tasks">
        <li>
          <div>
            <h3>Trash</h3>
            <p className="storage-soft">
              {trash.files > 0 ? `${bytesText(trash.bytes)} of deleted items and their history.` : "Trash is empty."} <Link to="/?trash=1">Open Trash</Link>
            </p>
          </div>
          <button type="button" className="btn btn-danger" disabled={off || trash.files === 0} onClick={() => void emptyTrash()}>
            Empty trash
          </button>
        </li>
        <li>
          <div>
            <h3>Cached previews</h3>
            <p className="storage-soft">
              {previews.files > 0 ? `${bytesText(previews.bytes)} of card pictures. NerdGram draws them again when it needs them.` : "Nothing is cached."}
            </p>
          </div>
          <button type="button" className="btn btn-ghost" disabled={off || previews.files === 0} onClick={() => void clearPreviews()}>
            Clear previews
          </button>
        </li>
        <li>
          <div>
            <h3>Version history</h3>
            <p className="storage-soft">
              {history.files > 0 ? `${bytesText(history.bytes)} of earlier saves. Named versions always stay.` : "No earlier saves yet."}
            </p>
          </div>
          <div className="storage-task-controls">
            {history.files > 0 ? (
              <label>
                Keep the newest
                <select value={keep} disabled={off} onChange={(event) => setKeep(Number(event.target.value))}>
                  {KEEP_CHOICES.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="button" className="btn btn-danger" disabled={off || history.files === 0} onClick={() => void thinHistory()}>
              Thin out
            </button>
          </div>
        </li>
      </ul>
      <p className="storage-result" role="status" data-tone={result?.failed ? "warn" : undefined}>
        {result?.text}
      </p>
    </section>
  );
}

function LargestSection({ largest }: { largest: StorageReport["library"]["largest"] }) {
  const top = largest[0]?.bytes;
  if (!top) return null;
  return (
    <section className="storage-card" aria-labelledby="storage-largest" data-testid="storage-largest">
      <div className="storage-card-head">
        <h2 id="storage-largest">Largest documents</h2>
      </div>
      <ol className="storage-largest">
        {largest.map((file) => {
          const type = documentType(file.path);
          const folder = file.path.split("/").slice(0, -1).join("/");
          return (
            <li key={file.path}>
              <Link to={libraryEditHref(file.path)}>{displayName(file.path)}</Link>
              <span className="storage-soft">
                {type.label}, in {folder || "Root"}
              </span>
              <span className="storage-largest-size">{bytesText(file.bytes)}</span>
              <span className="storage-largest-bar" aria-hidden="true">
                <span data-part={type.id} style={{ width: `${(file.bytes / top) * 100}%` }} />
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function StoragePage() {
  useDateTimeFormat();
  usePageTitle(pageTitle("Storage"));
  const sidebar = useSidebarWidth();
  const { report, failure } = useStorageReport();
  const [measuring, setMeasuring] = useState(false);
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: true,
    conflictOpen: false,
  });

  const measure = async () => {
    setMeasuring(true);
    await loadStorage(true);
    setMeasuring(false);
  };

  return (
    <WorkspaceShell docs="storage" width={sidebar} sidebar={<WorkspaceSidebar />}>
      <main className="main storage-page">
        <header className="page-header">
          <h1>Storage</h1>
          <HeaderActions docs="storage" backToDashboard />
        </header>
        {failure ? (
          <p className="error-banner" role="alert">
            {failure}
          </p>
        ) : null}
        <div className="storage-measured">
          <p className="storage-soft">
            {report ? `Measured ${formatDateTime(report.measuredAt)}.` : failure ? "There are no numbers yet." : "Measuring the library…"}{" "}
            <DocsLink href="/docs/docs/features.md#storage">What the numbers mean</DocsLink>
          </p>
          <button type="button" className="btn btn-ghost" disabled={measuring} onClick={() => void measure()}>
            {measuring ? "Measuring…" : "Measure again"}
          </button>
        </div>
        {report ? (
          <div className="storage-grid">
            <DiskSection report={report} />
            <LibrarySection report={report} />
            {report.sync ? <SyncSection sync={report.sync} docker={report.docker} /> : null}
            <BackupSection backups={report.backups} docker={report.docker} />
            <CleanUpSection report={report} />
            <LargestSection largest={report.library.largest.filter((file) => file.bytes > 0)} />
          </div>
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
