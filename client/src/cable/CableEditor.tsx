import { useCallback, useEffect, useState } from "react";
import { requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAppearance } from "../hooks/useAppearance";
import { cableMapFileName } from "../lib/cablePaths";
import { touchRecent, readRecent, writeRecent } from "../lib/recent";
import { emptyCableMap, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { CONNECTION_MERMAID_LIMIT, connectionFastSvg, connectionMermaid, hierarchySvg, rackLayout, traceSvg } from "../../../server/src/cableMap/views.ts";
import { sanitizeSvg } from "./sanitizeSvg";
import { renderForExport } from "../lib/mermaidRender";
import { CableGrid } from "./CableGrid";
import { ConnectionView, HierarchyView, RackView, TraceView } from "./CableViews";
import { viewTitle } from "./titles";
import { downloadCableJson, downloadLabelCsv, downloadScheduleCsv, downloadSchedulePdf, downloadText, rackSvg, svgToPng, downloadBlob } from "./download";

type ViewId = "grid" | "connection" | "trace" | "racks" | "hierarchy";

export function CableEditor({
  filePath,
  draft,
  onSaved,
  onDirty,
}: {
  filePath: string;
  draft: CableMapDocument | null;
  onSaved: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const navigate = useNavigate();
  const { resolved } = useAppearance();
  const [doc, setDoc] = useState<CableMapDocument | null>(filePath ? null : draft ?? emptyCableMap("Cable map"));
  const [savedJson, setSavedJson] = useState(() => (filePath ? "" : JSON.stringify(draft ?? emptyCableMap("Cable map"))));
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState(filePath);
  const [view, setView] = useState<ViewId>("grid");
  const [presenting, setPresenting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [conflict, setConflict] = useState("");
  const [nameClash, setNameClash] = useState("");
  const [copyName, setCopyName] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!presenting) return;
    const root = document.getElementById("presentation-root");
    if (root) void requestElementFullscreen(root);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPresenting(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presenting]);

  const dirty = doc != null && JSON.stringify(doc) !== savedJson;

  useEffect(() => {
    onDirty?.(dirty);
    if (dirty) document.body.dataset.unsaved = "true";
    else delete document.body.dataset.unsaved;
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      delete document.body.dataset.unsaved;
    };
  }, [dirty, onDirty]);

  useEffect(() => {
    if (!filePath) return;
    let dead = false;
    void api.readCableMap(filePath).then(
      (loaded) => {
        if (dead) return;
        setDoc(loaded.document);
        setSavedJson(JSON.stringify(loaded.document));
        setHash(loaded.hash);
        setPath(loaded.path);
        setError("");
        const store = localStorage;
        writeRecent(store, touchRecent(readRecent(store), loaded.path));
      },
      (err: unknown) => {
        if (!dead) setError(err instanceof Error ? err.message : "Could not open that cable map.");
      },
    ).finally(() => {
      if (!dead) setBusy(false);
    });
    return () => {
      dead = true;
    };
  }, [filePath, reloadKey]);

  const save = useCallback(async (mode: "write" | "overwrite" | "copy" = "write", copyPath = "") => {
    if (!doc) return;
    setBusy(true);
    setError("");
    const document = {
      ...doc,
      name: mode === "copy" ? copyDisplayName(doc.name || "Cable map") : doc.name || "Cable map",
    };
    const target = mode === "copy" ? copyPath || copyName || cableMapFileName(`${doc.name} copy`) : path || cableMapFileName(doc.name);
    try {
      const saved = await api.writeCableMap(
        target,
        document,
        mode === "overwrite" ? { force: true } : path && mode === "write" ? { expectedHash: hash ?? undefined } : {},
      );
      setDoc(document);
      setHash(saved.hash);
      setPath(saved.path);
      setSavedJson(JSON.stringify(document));
      setNotice(mode === "overwrite" ? `Saved ${saved.path}. The previous copy is in Trash.` : `Saved ${saved.path}`);
      setConflict("");
      setNameClash("");
      onSaved();
      if (!filePath || filePath !== saved.path) navigate(`/tools/cables/edit/${saved.path}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || cableMapFileName(`${doc.name} 2`));
      } else if (err instanceof ApiError && err.status === 409) {
        setConflict(err.message);
        setCopyName(cableMapFileName(`${doc.name} copy`));
      } else setError(err instanceof Error ? err.message : "Could not save that cable map.");
    } finally {
      setBusy(false);
    }
  }, [copyName, doc, filePath, hash, navigate, onSaved, path]);

  useEffect(() => {
    if (!dirty || !path || !hash || conflict || nameClash || busy) return;
    const timer = window.setTimeout(() => {
      void save("write");
    }, 500);
    return () => window.clearTimeout(timer);
  }, [busy, conflict, dirty, hash, nameClash, path, save]);

  const trash = async () => {
    if (!path) return;
    setConfirmTrash(false);
    try {
      await api.trashCableMap(path);
      onSaved();
      navigate("/tools/cables");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move that cable map to the trash.");
    }
  };

  const exportDiagram = async () => {
    if (!doc) return;
    try {
      const saved = await api.exportCableDiagram(doc.name, connectionMermaid(doc, resolved));
      setNotice(`Saved a new diagram at ${saved.path}. The cable map was not changed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the connection view.");
    }
  };

  const viewSvg = async (): Promise<string> => {
    if (!doc) return "";
    if (view === "connection") {
      if (doc.runs.length > CONNECTION_MERMAID_LIMIT) return sanitizeSvg(connectionFastSvg(doc));
      return sanitizeSvg(await renderForExport(connectionMermaid(doc, resolved)));
    }
    if (view === "hierarchy") return sanitizeSvg(hierarchySvg(doc));
    if (view === "trace") return sanitizeSvg(traceSvg(doc, doc.runs[0]?.label || doc.runs[0]?.id || ""));
    return sanitizeSvg(rackSvg(doc, rackLayout(doc)));
  };

  const exportSvg = async () => {
    if (!doc) return;
    try {
      downloadText(`${doc.name}.svg`, await viewSvg(), "image/svg+xml");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export SVG.");
    }
  };

  const exportPng = async () => {
    if (!doc) return;
    try {
      downloadBlob(await svgToPng(await viewSvg()), `${doc.name}.png`);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PNG.");
    }
  };

  if (error && !doc) return <div className="error-banner" role="alert">{error} <Link to="/tools/cables">Back to Cable map</Link></div>;
  if (!doc) return <p className="reference-hint">{busy ? "Opening cable map…" : "Preparing the schedule…"}</p>;

  const stage = (
    <>
      {view === "grid" ? <CableGrid doc={doc} onChange={setDoc} /> : null}
      {view === "connection" ? <ConnectionView doc={doc} theme={resolved} /> : null}
      {view === "trace" ? <TraceView doc={doc} /> : null}
      {view === "racks" ? <RackView doc={doc} /> : null}
      {view === "hierarchy" ? <HierarchyView doc={doc} themeKey={resolved} /> : null}
    </>
  );

  return (
    <div className={`cable-editor${presenting ? " is-presenting" : ""}`}>
      <header className="cable-editor-head">
        <div>
          <h1>Cable map</h1>
          <label className="cable-field">Name
            <input aria-label="Cable map name" value={doc.name} onChange={(event) => setDoc({ ...doc, name: event.target.value })} />
          </label>
          {path ? <p className="cable-path">{path}</p> : <p className="cable-note">Not saved yet. The schedule is the source of truth.</p>}
        </div>
        <div className="cable-toolbar">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save("write")}>Save</button>
          <button type="button" className="btn" disabled={!path} onClick={() => setConfirmTrash(true)}>Move to trash</button>
          <button type="button" className="btn" disabled={!path} onClick={() => void api.toggleFavorite(path).then(() => setNotice("Bookmark updated."), (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that cable map."))}>Bookmark</button>
        </div>
      </header>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <p className="status-banner" role="status">{notice}</p> : null}
      <div className="cable-views" role="tablist" aria-label="Cable map views">
        {(["grid", "connection", "trace", "racks", "hierarchy"] as const).map((id) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "btn is-selected" : "btn"} onClick={() => { setError(""); setView(id); }}>{viewTitle(id)}</button>
        ))}
        <button type="button" className="btn" onClick={() => setPresenting(true)}>Present</button>
      </div>
      <div className="cable-exports" aria-label="Exports">
        <button type="button" className="btn" onClick={() => downloadScheduleCsv(doc)}>CSV</button>
        <button type="button" className="btn" onClick={() => downloadCableJson(doc)}>JSON</button>
        <button type="button" className="btn" onClick={() => void exportDiagram()}>Mermaid</button>
        <button type="button" className="btn" onClick={() => void exportSvg()}>SVG</button>
        <button type="button" className="btn" onClick={() => void exportPng()}>PNG</button>
        <button type="button" className="btn" onClick={() => void downloadSchedulePdf(doc)}>PDF</button>
        <button type="button" className="btn" onClick={() => window.print()}>Print</button>
        <button type="button" className="btn" onClick={() => downloadLabelCsv(doc)}>Labels</button>
      </div>
      <div className="cable-stage" data-theme={resolved}>{stage}</div>
      {presenting ? (
        <div className="cable-present" id="presentation-root" role="dialog" aria-label="Presentation">
          <div className="cable-present-bar">
            <strong>{doc.name}</strong>
            <span>{viewTitle(view)}</span>
            <button type="button" className="btn" onClick={() => setPresenting(false)}>Exit presentation</button>
          </div>
          <div className="cable-stage" data-theme={resolved}>{stage}</div>
        </div>
      ) : null}
      {confirmTrash ? (
        <ConfirmDialog title="Move to trash" message="This cable map leaves the library. Diagrams are not changed. You can restore it from Trash." confirmLabel="Move to trash" danger onConfirm={() => void trash()} onCancel={() => setConfirmTrash(false)} />
      ) : null}
      {nameClash ? (
        <div className="modal-backdrop" role="presentation">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cable-name-title"
            onSubmit={(event) => {
              event.preventDefault();
              void save("copy", copyName);
            }}
          >
            <h3 id="cable-name-title">Choose another name</h3>
            <p>{nameClash} This schedule is not saved over that file.</p>
            <label className="cable-field">Save as
              <input value={copyName} onChange={(event) => setCopyName(event.target.value)} />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setNameClash("")}>Keep editing</button>
              <button type="submit" className="btn btn-primary">Save as this name</button>
            </div>
          </form>
        </div>
      ) : null}
      {conflict ? (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cable-conflict-title">
            <h3 id="cable-conflict-title">Cable map changed</h3>
            <p>{conflict} Overwrite keeps the previous file in Trash. Save as a copy leaves that file alone.</p>
            <label className="cable-field">Copy name
              <input value={copyName} onChange={(event) => setCopyName(event.target.value)} />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => { setConflict(""); setReloadKey((value) => value + 1); }}>Reload</button>
              <button type="button" className="btn" onClick={() => void save("copy", copyName)}>Save as a copy</button>
              <button type="button" className="btn btn-primary" onClick={() => void save("overwrite")}>Overwrite</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || "Cable map";
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}
