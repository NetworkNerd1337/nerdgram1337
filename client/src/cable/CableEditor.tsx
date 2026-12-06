import { useEffect, useState } from "react";
import { requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAppearance } from "../hooks/useAppearance";
import { cableMapFileName } from "../lib/cablePaths";
import { touchRecent, readRecent, writeRecent } from "../lib/recent";
import { emptyCableMap, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { connectionMermaid, rackLayout } from "../../../server/src/cableMap/views.ts";
import { CableGrid } from "./CableGrid";
import { ConnectionView, HierarchyView, RackView, TraceView, viewTitle } from "./CableViews";
import { downloadCableJson, downloadLabelCsv, downloadScheduleCsv, downloadSchedulePdf, downloadText, rackSvg, svgToPng, downloadBlob } from "./download";

type ViewId = "grid" | "connection" | "trace" | "racks" | "hierarchy";

export function CableEditor({
  filePath,
  draft,
  onSaved,
}: {
  filePath: string;
  draft: CableMapDocument | null;
  onSaved: () => void;
}) {
  const navigate = useNavigate();
  const { resolved } = useAppearance();
  const [doc, setDoc] = useState<CableMapDocument | null>(draft);
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState(filePath);
  const [view, setView] = useState<ViewId>("grid");
  const [presenting, setPresenting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [conflict, setConflict] = useState("");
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

  useEffect(() => {
    if (!filePath) {
      setDoc(draft ?? emptyCableMap());
      setPath("");
      setHash(null);
      return;
    }
    let dead = false;
    setBusy(true);
    void api.readCableMap(filePath).then(
      (loaded) => {
        if (dead) return;
        setDoc(loaded.document);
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
  }, [draft, filePath, reloadKey]);

  const save = async (force = false) => {
    if (!doc) return;
    setBusy(true);
    setError("");
    try {
      const target = path || cableMapFileName(doc.name);
      const saved = await api.writeCableMap(target, { ...doc, name: doc.name || "Cable map" }, force ? { force: true } : { expectedHash: hash ?? undefined });
      setHash(saved.hash);
      setPath(saved.path);
      setNotice(`Saved ${saved.path}`);
      setConflict("");
      onSaved();
      if (!filePath || filePath !== saved.path) navigate(`/tools/cables/edit/${saved.path}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setConflict(err.message);
      else setError(err instanceof Error ? err.message : "Could not save that cable map.");
    } finally {
      setBusy(false);
    }
  };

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

  const exportSvg = () => {
    if (!doc) return;
    const svg = view === "racks" || view === "grid"
      ? rackSvg(doc, rackLayout(doc))
      : document.querySelector(".cable-mermaid svg, .cable-hierarchy svg");
    if (typeof svg === "string") downloadText(`${doc.name}.svg`, svg, "image/svg+xml");
    else if (svg instanceof SVGSVGElement) downloadText(`${doc.name}.svg`, new XMLSerializer().serializeToString(svg), "image/svg+xml");
  };

  const exportPng = async () => {
    if (!doc) return;
    try {
      const svg = view === "racks" || view === "grid" ? rackSvg(doc, rackLayout(doc)) : document.querySelector(".cable-mermaid svg, .cable-hierarchy svg");
      const text = typeof svg === "string" ? svg : svg instanceof SVGSVGElement ? new XMLSerializer().serializeToString(svg) : "";
      if (!text) {
        setError("Open a visual view before exporting PNG.");
        return;
      }
      downloadBlob(await svgToPng(text), `${doc.name}.png`);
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
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save(false)}>Save</button>
          <button type="button" className="btn" disabled={!path} onClick={() => setConfirmTrash(true)}>Move to trash</button>
          <button type="button" className="btn" disabled={!path} onClick={() => void api.toggleFavorite(path).then(() => setNotice("Bookmark updated."), (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that cable map."))}>Bookmark</button>
        </div>
      </header>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <p className="status-banner" role="status">{notice}</p> : null}
      <div className="cable-views" role="tablist" aria-label="Cable map views">
        {(["grid", "connection", "trace", "racks", "hierarchy"] as const).map((id) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "btn is-selected" : "btn"} onClick={() => setView(id)}>{viewTitle(id)}</button>
        ))}
        <button type="button" className="btn" onClick={() => setPresenting(true)}>Present</button>
      </div>
      <div className="cable-exports" aria-label="Exports">
        <button type="button" className="btn" onClick={() => downloadScheduleCsv(doc)}>CSV</button>
        <button type="button" className="btn" onClick={() => downloadCableJson(doc)}>JSON</button>
        <button type="button" className="btn" onClick={() => void exportDiagram()}>Mermaid</button>
        <button type="button" className="btn" onClick={exportSvg}>SVG</button>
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
      {conflict ? (
        <ConfirmDialog title="Cable map changed" message={conflict} confirmLabel="Overwrite" cancelLabel="Reload" onConfirm={() => void save(true)} onCancel={() => { setConflict(""); setReloadKey((value) => value + 1); }} />
      ) : null}
    </div>
  );
}
