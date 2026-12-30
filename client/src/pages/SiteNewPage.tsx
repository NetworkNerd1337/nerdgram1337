import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { Brand } from "../components/Brand";
import { HeaderActions } from "../components/HeaderActions";
import { Modal } from "../components/Modal";
import { FolderPicker } from "../components/FolderPicker";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";
import { useWorkspace } from "../hooks/useWorkspace";
import { siteRenameMessage, siteRenameTarget } from "../lib/siteLibrary";
import { SITES_HOME, siteEditHref, nextFreeSitePath } from "../lib/sitePaths";
import { addSiteLinks, DEFAULT_SITE_NAME, emptySite } from "../../../server/src/sites/model.ts";
import { displayName, joinPath, parentPath } from "../lib/paths";

/** State a caller can pass: the documents the new package starts with. */
export type SiteNewState = { documents?: string[] };

export function SiteNewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(pageTitle("New site package"));
  const { tree, sites } = useWorkspace();
  useCommandHost({
    route: "new",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  const documents = (location.state as SiteNewState | undefined)?.documents ?? [];
  const [folder, setFolder] = useState(() => new URLSearchParams(location.search).get("folder") ?? "");
  const [name, setName] = useState(DEFAULT_SITE_NAME);
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const suggestedName = useMemo(() => {
    const taken = sites.filter((site) => parentPath(site.path) === folder).map((site) => site.path);
    return displayName(nextFreeSitePath(folder, DEFAULT_SITE_NAME, taken));
  }, [folder, sites]);

  useEffect(() => {
    if (!nameTouched) setName(suggestedName);
  }, [suggestedName, nameTouched]);

  const handleCreate = async () => {
    if (saving) return;
    setError(null);
    const issue = siteRenameMessage(name);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      const target = joinPath(folder, siteRenameTarget(name));
      await api.writeSite(target, addSiteLinks(emptySite(displayName(target)), documents));
      navigate(siteEditHref(target), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("A site package with that name already exists in this folder. Choose another name.");
      } else {
        setError(err instanceof Error ? err.message : "Could not create the site package.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="paste-page">
      <div className="paste-shell">
        <header className="paste-top">
          <Link to={SITES_HOME}>
            <Brand compact />
          </Link>
          <HeaderActions className="paste-top-actions header-actions" docs="sites" backToDashboard />
        </header>
        <h1>New site package</h1>
        <p className="entry-lead">
          Give the site package a file name, such as the name of the site, and choose a folder. It is saved in your
          library right away.
          {documents.length > 0
            ? ` It starts with the ${documents.length === 1 ? "document" : `${documents.length} documents`} you chose.`
            : " You add its documents next."}
        </p>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <Modal
          title="New site package"
          confirmLabel={saving ? "Creating…" : "Create"}
          onClose={() => navigate(-1)}
          onConfirm={() => void handleCreate()}
        >
          <label className="cable-field">
            File name
            <input
              id="site-new-name"
              value={name}
              onChange={(event) => {
                setNameTouched(true);
                setName(event.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="cable-field">
            <span id="site-new-folder-label">Folder</span>
            <FolderPicker tree={tree} value={folder} onChange={setFolder} />
          </label>
        </Modal>
      </div>
    </div>
  );
}
