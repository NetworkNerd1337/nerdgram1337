import { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type SiteListItem } from "../api";
import { Modal } from "../components/Modal";
import { displayName, parentPath } from "../lib/paths";
import { SITE_NEW_HREF } from "../lib/sitePaths";

export type AddedToSite = { path: string; name: string; added: string[]; already: string[] };

/** What the notice says after documents were added to a package. */
export function addedToSiteMessage(result: AddedToSite): string {
  const { name, added, already } = result;
  if (added.length === 0) return already.length === 1 ? `${displayName(already[0]!)} is already in ${name}.` : `Those documents are already in ${name}.`;
  const what = added.length === 1 ? displayName(added[0]!) : `${added.length} documents`;
  return `Added ${what} to ${name}.${already.length > 0 ? ` ${already.length} already in it.` : ""}`;
}

/** Add library documents to a saved site package, or start a new one with them. */
export function AddToSiteDialog({ documents, onClose, onAdded }: { documents: readonly string[]; onClose: () => void; onAdded: (result: AddedToSite) => void }) {
  const baseId = useId();
  const navigate = useNavigate();
  const [sites, setSites] = useState<SiteListItem[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let dead = false;
    void api.listSites().then(
      (result) => {
        if (!dead) setSites(result.sites);
      },
      (err: unknown) => {
        if (dead) return;
        setSites([]);
        setError(err instanceof Error ? err.message : "Could not list the site packages.");
      },
    );
    return () => {
      dead = true;
    };
  }, []);

  const what = documents.length === 1 ? displayName(documents[0]!) : `${documents.length} documents`;
  const words = query.trim().toLowerCase();
  const shown = (sites ?? []).filter((site) => !words || `${site.name}\n${site.path}\n${site.siteName}\n${site.siteCode}`.toLowerCase().includes(words));

  const add = async () => {
    if (busy || !chosen) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.addToSite(chosen, [...documents]);
      onAdded({ ...result, name: displayName(result.path) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to that site package.");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Add to site package"
      className="site-dialog"
      confirmLabel={busy ? "Adding…" : "Add"}
      confirmDisabled={!chosen || busy}
      secondaryAction={{
        label: "New site package",
        onClick: () => {
          onClose();
          navigate(SITE_NEW_HREF, { state: { documents: [...documents] } });
        },
      }}
      onClose={onClose}
      onConfirm={() => void add()}
    >
      <p className="dialog-note">Link {what} from a site package. The {documents.length === 1 ? "document stays" : "documents stay"} where {documents.length === 1 ? "it is" : "they are"}.</p>
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {sites == null ? <p className="dialog-note">Loading site packages…</p> : null}
      {sites && sites.length > 6 ? (
        <label htmlFor={`${baseId}-find`}>
          Find a site package
          <input id={`${baseId}-find`} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      ) : null}
      {sites && sites.length === 0 && !error ? <p className="empty-state dialog-empty-state">No site packages yet. Start one with this selection.</p> : null}
      {sites && sites.length > 0 && shown.length === 0 ? <p className="dialog-note">No site packages match.</p> : null}
      {shown.length > 0 ? (
        <ul className="site-picker-list" aria-label="Site packages">
          {shown.map((site) => (
            <li key={site.path}>
              <label className={`site-picker-option${chosen === site.path ? " is-selected" : ""}`}>
                <input type="radio" name={`${baseId}-site`} checked={chosen === site.path} onChange={() => setChosen(site.path)} />
                <span className="site-picker-text">
                  <span className="site-picker-name">{displayName(site.path)}</span>
                  <span className="site-picker-meta">{[site.siteName, parentPath(site.path) || "Library root"].filter(Boolean).join(" · ")}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </Modal>
  );
}
