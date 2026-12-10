import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Brand } from "../components/Brand";
import { HeaderActions } from "../components/HeaderActions";
import { Modal } from "../components/Modal";
import { FolderPicker } from "../components/FolderPicker";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";
import { useWorkspace } from "../hooks/useWorkspace";
import { cableRenameMessage, cableRenameTarget, isCableMapFile } from "../lib/cableLibrary";
import { emptyCableMap, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { displayName, flattenFiles, joinPath, parentPath } from "../lib/paths";
import { nextFreeCablePath } from "../lib/cablePaths";

export function CableNewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(pageTitle("New cable map"));
  const { tree } = useWorkspace();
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

  const state = location.state as { cableMap?: CableMapDocument } | undefined;
  const initial = state?.cableMap;

  const [name, setName] = useState(initial?.name ?? "Cable map");
  const [folder, setFolder] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taken = useMemo(
    () =>
      flattenFiles(tree)
        .filter((file) => isCableMapFile(file.path) && parentPath(file.path) === folder)
        .map((file) => file.name),
    [tree, folder],
  );

  const suggestedPath = useMemo(() => nextFreeCablePath(folder, "Cable map", taken), [folder, taken]);
  const suggestedName = useMemo(() => displayName(suggestedPath), [suggestedPath]);

  useEffect(() => {
    if (!nameTouched && !initial) setName(suggestedName);
  }, [suggestedName, nameTouched, initial]);

  const handleCreate = async () => {
    if (saving) return;
    setError(null);
    const issue = cableRenameMessage(name);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      const target = joinPath(folder, cableRenameTarget(name));
      const document = { ...(initial ?? emptyCableMap(name)), name };
      await api.writeCableMap(target, document);
      navigate(`/tools/cables/edit/${target}`, { replace: true });
    } catch (err) {
      if (err instanceof Error && (err as { status?: number }).status === 409) {
        setError("A cable map with that name already exists in this folder. Choose another name.");
      } else {
        setError(err instanceof Error ? err.message : "Could not create cable map");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    navigate(-1);
  };

  return (
    <div className="paste-page">
      <div className="paste-shell">
        <header className="paste-top">
          <Link to="/tools/cables">
            <Brand compact />
          </Link>
          <HeaderActions className="paste-top-actions header-actions" docs="cables" backToDashboard />
        </header>
        <h1>New cable map</h1>
        <p className="entry-lead">
          Give the schedule a file name and choose a folder. It is written to disk as a cable map
          file right away, and the editor opens on it.
        </p>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <Modal
          title="New cable map"
          confirmLabel={saving ? "Creating…" : "Create"}
          onClose={handleCancel}
          onConfirm={handleCreate}
        >
          <label className="cable-field">
            File name
            <input
              id="cable-map-name"
              value={name}
              onChange={(event) => {
                setNameTouched(true);
                setName(event.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="cable-field">
            <span id="cable-map-folder-label">Folder</span>
            <FolderPicker tree={tree} value={folder} onChange={setFolder} />
          </label>
        </Modal>
      </div>
    </div>
  );
}
