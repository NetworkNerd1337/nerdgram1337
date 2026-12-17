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
import { racksRenameMessage, racksRenameTarget } from "../lib/rackLibrary";
import { RACKS_HOME, racksEditHref, nextFreeRacksPath } from "../lib/rackPaths";
import {
  DEFAULT_RACKS_NAME,
  emptyRackElevation,
  normalizeRackElevation,
  type RackElevationDocument,
} from "../../../server/src/racks/model.ts";
import { racksTemplateById } from "../../../server/src/racks/templates.ts";
import { addRow } from "../../../server/src/racks/grid.ts";
import { displayName, joinPath, parentPath } from "../lib/paths";

/**
 * State a caller can pass: a draft from Import CSV, and the folder to save it in.
 * `?template=<id>` starts from a shipped or saved rack elevation template instead.
 */
export type RackNewState = { racks?: RackElevationDocument; folder?: string };

export function RackNewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(pageTitle("New rack elevation"));
  const { tree, rackElevations } = useWorkspace();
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

  const state = location.state as RackNewState | undefined;
  const query = new URLSearchParams(location.search);
  const folderFromQuery = query.get("folder") ?? "";
  const templateId = query.get("template") ?? "";
  const builtinTemplate = useMemo(() => (templateId ? racksTemplateById(templateId) : null), [templateId]);
  const [savedTemplate, setSavedTemplate] = useState<{ id: string; document: RackElevationDocument | null } | null>(null);
  useEffect(() => {
    if (!templateId || builtinTemplate) return;
    let dead = false;
    void api.readRacksTemplate(templateId).then(
      (loaded) => {
        if (!dead) setSavedTemplate({ id: templateId, document: normalizeRackElevation(loaded.document) });
      },
      () => {
        if (!dead) setSavedTemplate({ id: templateId, document: null });
      },
    );
    return () => {
      dead = true;
    };
  }, [templateId, builtinTemplate]);
  const fromTemplate = builtinTemplate ?? (savedTemplate?.id === templateId ? savedTemplate.document : null);
  const templateMissing = Boolean(templateId) && !builtinTemplate && savedTemplate?.id === templateId && !savedTemplate.document;
  const templateLoading = Boolean(templateId) && !builtinTemplate && savedTemplate?.id !== templateId;
  const initial = state?.racks ?? fromTemplate ?? undefined;

  const [name, setName] = useState(initial?.name ?? DEFAULT_RACKS_NAME);
  const [folder, setFolder] = useState(state?.folder ?? folderFromQuery);
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taken = useMemo(
    () => (rackElevations ?? []).filter((elevation) => parentPath(elevation.path) === folder).map((elevation) => elevation.path),
    [rackElevations, folder],
  );

  const suggestedPath = useMemo(
    () => nextFreeRacksPath(folder, initial?.name || DEFAULT_RACKS_NAME, taken),
    [folder, initial?.name, taken],
  );
  const suggestedName = useMemo(() => displayName(suggestedPath), [suggestedPath]);

  useEffect(() => {
    if (!nameTouched) setName(suggestedName);
  }, [suggestedName, nameTouched]);

  const handleCreate = async () => {
    if (saving || templateLoading) return;
    setError(null);
    const issue = racksRenameMessage(name);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      const target = joinPath(folder, racksRenameTarget(name));
      const stem = displayName(target);
      const document = { ...(initial ?? addRow(emptyRackElevation(stem), "racks")), name: stem };
      await api.writeRackElevation(target, document);
      navigate(racksEditHref(target), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("A rack elevation with that name already exists in this folder. Choose another name.");
      } else {
        setError(err instanceof Error ? err.message : "Could not create the rack elevation.");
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
          <Link to={RACKS_HOME}>
            <Brand compact />
          </Link>
          <HeaderActions className="paste-top-actions header-actions" docs="racks" backToDashboard />
        </header>
        <h1>New rack elevation</h1>
        <p className="entry-lead">
          Give the rack elevation a file name and choose a folder. It is written to disk as a rack
          elevation file right away, and the editor opens on it.
          {state?.racks
            ? ` It starts with ${initial?.racks.length ?? 0} imported rack${initial?.racks.length === 1 ? "" : "s"} and ${initial?.devices.length ?? 0} device${initial?.devices.length === 1 ? "" : "s"}.`
            : fromTemplate
              ? ` It starts from the ${fromTemplate.name} template, with ${fromTemplate.racks.length} rack${fromTemplate.racks.length === 1 ? "" : "s"} and ${fromTemplate.devices.length} device${fromTemplate.devices.length === 1 ? "" : "s"}.`
              : " It starts with one empty rack."}
        </p>
        {templateLoading ? <p className="entry-lead">Loading template…</p> : null}
        {templateMissing ? (
          <div className="error-banner" role="alert">
            That rack elevation template was not found. Create starts an empty rack elevation.
          </div>
        ) : null}
        {error && <div className="error-banner" role="alert">{error}</div>}
        <Modal
          title="New rack elevation"
          confirmLabel={saving ? "Creating…" : "Create"}
          onClose={handleCancel}
          onConfirm={handleCreate}
        >
          <label className="cable-field">
            File name
            <input
              id="racks-new-name"
              value={name}
              onChange={(event) => {
                setNameTouched(true);
                setName(event.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="cable-field">
            <span id="racks-new-folder-label">Folder</span>
            <FolderPicker tree={tree} value={folder} onChange={setFolder} />
          </label>
        </Modal>
      </div>
    </div>
  );
}
