import { useEffect, useId, useMemo, useState } from "react";
import { Modal } from "../components/Modal";
import { SITE_LINK_INFO, SITE_LINK_KINDS, type SiteLinkKind } from "../../../server/src/sites/model.ts";
import { filterSiteDocuments, listSiteDocuments, siteDocumentFolders, type SiteDocumentChoice } from "../lib/siteDocuments";
import { parentPath } from "../lib/paths";

/** Rows drawn at once. A longer list is narrowed with search or a filter. */
const SHOWN = 300;

/**
 * Choose documents from the whole library: search, folder, and type. Several
 * can be ticked at once. With `replacing` one document is chosen instead, to
 * take the place of a link that no longer works.
 */
export function SiteDocumentPicker({
  linked,
  replacing,
  onClose,
  onChoose,
}: {
  /** Paths already in the package. They are listed and marked. */
  linked: readonly string[];
  /** The missing document's path and type. */
  replacing?: { path: string; name: string; kind: SiteLinkKind };
  onClose: () => void;
  onChoose: (paths: string[]) => void;
}) {
  const baseId = useId();
  const [items, setItems] = useState<SiteDocumentChoice[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const [kind, setKind] = useState<SiteLinkKind | "">(replacing?.kind ?? "");
  const [chosen, setChosen] = useState<string[]>([]);

  useEffect(() => {
    let dead = false;
    void listSiteDocuments().then(
      (list) => {
        if (!dead) setItems(list);
      },
      (err: unknown) => {
        if (dead) return;
        setItems([]);
        setError(err instanceof Error ? err.message : "Could not list the library.");
      },
    );
    return () => {
      dead = true;
    };
  }, []);

  const taken = useMemo(() => new Set(linked.map((path) => path.toLowerCase())), [linked]);
  const folders = useMemo(() => siteDocumentFolders(items ?? []), [items]);
  const kinds = useMemo(() => SITE_LINK_KINDS.filter((id) => (items ?? []).some((item) => item.kind === id)), [items]);
  const matches = useMemo(() => filterSiteDocuments(items ?? [], { query, folder, kind }), [items, query, folder, kind]);
  const shown = matches.slice(0, SHOWN);
  const open = shown.filter((item) => !taken.has(item.path.toLowerCase()));
  const allChosen = open.length > 0 && open.every((item) => chosen.includes(item.path));

  const toggle = (path: string) => {
    if (replacing) setChosen([path]);
    else setChosen((current) => (current.includes(path) ? current.filter((item) => item !== path) : [...current, path]));
  };

  const confirmLabel = replacing ? "Use this document" : chosen.length === 0 ? "Add documents" : `Add ${chosen.length} ${chosen.length === 1 ? "document" : "documents"}`;

  return (
    <Modal
      title={replacing ? "Choose another document" : "Add documents"}
      className="wide site-dialog"
      confirmLabel={confirmLabel}
      confirmDisabled={chosen.length === 0}
      onClose={onClose}
      onConfirm={() => onChoose(chosen)}
      footer={
        replacing ? null : (
          <p className="dialog-note" aria-live="polite">
            {chosen.length === 0 ? "No documents chosen." : `${chosen.length} chosen.`} Adding links a document. It stays where it is.
          </p>
        )
      }
    >
      {replacing ? (
        <p className="dialog-note">
          {replacing.name} is not at {replacing.path} any more. Choose the document that takes its place in this package.
        </p>
      ) : null}
      <div className="site-picker-filters">
        <label htmlFor={`${baseId}-find`} className="site-picker-find">
          Find a document
          <input id={`${baseId}-find`} data-autofocus value={query} placeholder="Name, folder, site, or tag" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label htmlFor={`${baseId}-folder`}>
          Folder
          <select id={`${baseId}-folder`} value={folder} onChange={(event) => setFolder(event.target.value)}>
            <option value="">All folders</option>
            {folders.map((path) => (
              <option key={path} value={path}>
                {path}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${baseId}-kind`}>
          Type
          <select id={`${baseId}-kind`} value={kind} onChange={(event) => setKind(event.target.value as SiteLinkKind | "")}>
            <option value="">All types</option>
            {(replacing && !kinds.includes(replacing.kind) ? [replacing.kind, ...kinds] : kinds).map((id) => (
              <option key={id} value={id}>
                {SITE_LINK_INFO[id].title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {items == null ? <p className="dialog-note">Loading your library…</p> : null}
      {items && !error ? (
        <div className="site-picker-head">
          <span className="dialog-note" aria-live="polite">
            {matches.length === 1 ? "1 document" : `${matches.length} documents`}
            {matches.length > SHOWN ? `. The first ${SHOWN} are listed. Search to see others.` : ""}
          </span>
          {replacing || open.length === 0 ? null : (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                const paths = open.map((item) => item.path);
                setChosen((current) => (allChosen ? current.filter((path) => !paths.includes(path)) : [...new Set([...current, ...paths])]));
              }}
            >
              {allChosen ? "Clear these" : "Select all listed"}
            </button>
          )}
        </div>
      ) : null}
      {items && !error && shown.length === 0 ? (
        <p className="empty-state dialog-empty-state">{items.length === 0 ? "This library has no documents yet." : "No documents match."}</p>
      ) : null}
      {shown.length > 0 ? (
        <ul className="site-picker-list" aria-label="Documents">
          {shown.map((item) => {
            const inPackage = taken.has(item.path.toLowerCase());
            const on = chosen.includes(item.path);
            return (
              <li key={item.path}>
                <label className={`site-picker-option${on ? " is-selected" : ""}${inPackage ? " is-linked" : ""}`}>
                  <input
                    type={replacing ? "radio" : "checkbox"}
                    name={replacing ? `${baseId}-choice` : undefined}
                    checked={on || (inPackage && !replacing)}
                    disabled={inPackage}
                    onChange={() => toggle(item.path)}
                  />
                  <span className="site-picker-text">
                    <span className="site-picker-name">{item.name}</span>
                    <span className="site-picker-meta">
                      {SITE_LINK_INFO[item.kind].one} · {parentPath(item.path) || "Library root"}
                    </span>
                  </span>
                  {inPackage ? <span className="site-tag">In this package</span> : null}
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Modal>
  );
}
