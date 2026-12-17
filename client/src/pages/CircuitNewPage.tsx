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
import { circuitRenameMessage, circuitRenameTarget } from "../lib/circuitLibrary";
import { CIRCUITS_HOME, circuitInventoryEditHref, nextFreeCircuitPath } from "../lib/circuitPaths";
import {
  DEFAULT_INVENTORY_NAME,
  emptyCircuitInventory,
  normalizeCircuitInventory,
  type CircuitInventoryDocument,
} from "../../../server/src/circuits/model.ts";
import { circuitTemplateById } from "../../../server/src/circuits/templates.ts";
import { displayName, joinPath, parentPath } from "../lib/paths";

/**
 * State a caller can pass: a draft from Import CSV, and the folder to save it in.
 * `?template=<id>` starts from a shipped or saved circuit inventory template instead.
 */
export type CircuitNewState = { circuitInventory?: CircuitInventoryDocument; folder?: string };

export function CircuitNewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(pageTitle("New circuit inventory"));
  const { tree, circuitInventories } = useWorkspace();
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

  const state = location.state as CircuitNewState | undefined;
  const query = new URLSearchParams(location.search);
  const folderFromQuery = query.get("folder") ?? "";
  const templateId = query.get("template") ?? "";
  const builtinTemplate = useMemo(() => (templateId ? circuitTemplateById(templateId) : null), [templateId]);
  const [savedTemplate, setSavedTemplate] = useState<{ id: string; document: CircuitInventoryDocument | null } | null>(null);
  useEffect(() => {
    if (!templateId || builtinTemplate) return;
    let dead = false;
    void api.readCircuitTemplate(templateId).then(
      (loaded) => {
        if (!dead) setSavedTemplate({ id: templateId, document: normalizeCircuitInventory(loaded.document) });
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
  const initial = state?.circuitInventory ?? fromTemplate ?? undefined;

  const [name, setName] = useState(initial?.name ?? DEFAULT_INVENTORY_NAME);
  const [folder, setFolder] = useState(state?.folder ?? folderFromQuery);
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taken = useMemo(
    () => (circuitInventories ?? []).filter((inventory) => parentPath(inventory.path) === folder).map((inventory) => inventory.path),
    [circuitInventories, folder],
  );

  const suggestedPath = useMemo(
    () => nextFreeCircuitPath(folder, initial?.name || DEFAULT_INVENTORY_NAME, taken),
    [folder, initial?.name, taken],
  );
  const suggestedName = useMemo(() => displayName(suggestedPath), [suggestedPath]);

  useEffect(() => {
    if (!nameTouched) setName(suggestedName);
  }, [suggestedName, nameTouched]);

  const handleCreate = async () => {
    if (saving || templateLoading) return;
    setError(null);
    const issue = circuitRenameMessage(name);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      const target = joinPath(folder, circuitRenameTarget(name));
      const stem = displayName(target);
      const document = { ...(initial ?? emptyCircuitInventory(stem)), name: stem };
      await api.writeCircuitInventory(target, document);
      navigate(circuitInventoryEditHref(target), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("A circuit inventory with that name already exists in this folder. Choose another name.");
      } else {
        setError(err instanceof Error ? err.message : "Could not create the circuit inventory.");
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
          <Link to={CIRCUITS_HOME}>
            <Brand compact />
          </Link>
          <HeaderActions className="paste-top-actions header-actions" docs="circuits" backToDashboard />
        </header>
        <h1>New circuit inventory</h1>
        <p className="entry-lead">
          Give the inventory a file name and choose a folder. It is written to disk as a circuit
          inventory file right away, and the editor opens on it.
          {state?.circuitInventory
            ? ` It starts with ${initial?.circuits.length ?? 0} imported circuit${initial?.circuits.length === 1 ? "" : "s"}.`
            : fromTemplate
              ? ` It starts from the ${fromTemplate.name} template, with ${fromTemplate.circuits.length} circuit${fromTemplate.circuits.length === 1 ? "" : "s"}.`
              : ""}
        </p>
        {templateLoading ? <p className="entry-lead">Loading template…</p> : null}
        {templateMissing ? (
          <div className="error-banner" role="alert">
            That circuit inventory template was not found. Create starts an empty inventory.
          </div>
        ) : null}
        {error && <div className="error-banner" role="alert">{error}</div>}
        <Modal
          title="New circuit inventory"
          confirmLabel={saving ? "Creating…" : "Create"}
          onClose={handleCancel}
          onConfirm={handleCreate}
        >
          <label className="cable-field">
            File name
            <input
              id="circuit-inventory-name"
              value={name}
              onChange={(event) => {
                setNameTouched(true);
                setName(event.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="cable-field">
            <span id="circuit-inventory-folder-label">Folder</span>
            <FolderPicker tree={tree} value={folder} onChange={setFolder} />
          </label>
        </Modal>
      </div>
    </div>
  );
}
