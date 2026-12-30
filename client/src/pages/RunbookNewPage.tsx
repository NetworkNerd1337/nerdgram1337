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
import { runbookRenameMessage, runbookRenameTarget } from "../lib/runbookLibrary";
import { RUNBOOKS_HOME, runbookEditHref, nextFreeRunbookPath } from "../lib/runbookPaths";
import {
  DEFAULT_RUNBOOK_NAME,
  emptyRunbook,
  normalizeRunbook,
  type RunbookDocument,
} from "../../../server/src/runbooks/model.ts";
import { runbookTemplateById } from "../../../server/src/runbooks/templates.ts";
import { displayName, joinPath, parentPath } from "../lib/paths";
import { escalationSubject } from "../lib/toolDiffRunbook";

/**
 * State a caller can pass: a draft from Import CSV, and the folder to save it in.
 * `escalatedFrom` is the diagram or tool document path when the draft came from a version comparison.
 * `impactOf` names what was chosen when the draft came from Impact view.
 * `?template=<id>` starts from a shipped or saved change runbook template instead.
 */
export type RunbookNewState = { runbook?: RunbookDocument; folder?: string; escalatedFrom?: string; impactOf?: string };

export function RunbookNewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(pageTitle("New change runbook"));
  const { tree, runbooks } = useWorkspace();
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

  const state = location.state as RunbookNewState | undefined;
  const query = new URLSearchParams(location.search);
  const folderFromQuery = query.get("folder") ?? "";
  const templateId = query.get("template") ?? "";
  const builtinTemplate = useMemo(() => (templateId ? runbookTemplateById(templateId) : null), [templateId]);
  const [savedTemplate, setSavedTemplate] = useState<{ id: string; document: RunbookDocument | null } | null>(null);
  useEffect(() => {
    if (!templateId || builtinTemplate) return;
    let dead = false;
    void api.readRunbookTemplate(templateId).then(
      (loaded) => {
        if (!dead) setSavedTemplate({ id: templateId, document: normalizeRunbook(loaded.document) });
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
  const initial = state?.runbook ?? fromTemplate ?? undefined;

  const [name, setName] = useState(initial?.name ?? DEFAULT_RUNBOOK_NAME);
  const [folder, setFolder] = useState(state?.folder ?? folderFromQuery);
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taken = useMemo(
    () => (runbooks ?? []).filter((runbook) => parentPath(runbook.path) === folder).map((runbook) => runbook.path),
    [runbooks, folder],
  );

  const suggestedPath = useMemo(
    () => nextFreeRunbookPath(folder, initial?.name || DEFAULT_RUNBOOK_NAME, taken),
    [folder, initial?.name, taken],
  );
  const suggestedName = useMemo(() => displayName(suggestedPath), [suggestedPath]);

  useEffect(() => {
    if (!nameTouched) setName(suggestedName);
  }, [suggestedName, nameTouched]);

  const handleCreate = async () => {
    if (saving || templateLoading) return;
    setError(null);
    const issue = runbookRenameMessage(name);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      const target = joinPath(folder, runbookRenameTarget(name));
      const stem = displayName(target);
      const document = { ...(initial ?? emptyRunbook(stem)), name: stem };
      await api.writeRunbook(target, document);
      navigate(runbookEditHref(target), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("A change runbook with that name already exists in this folder. Choose another name.");
      } else {
        setError(err instanceof Error ? err.message : "Could not create the change runbook.");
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
          <Link to={RUNBOOKS_HOME}>
            <Brand compact />
          </Link>
          <HeaderActions className="paste-top-actions header-actions" docs="runbooks" backToDashboard />
        </header>
        <h1>New change runbook</h1>
        <p className="entry-lead">
          Give the runbook a file name and choose a folder. It is written to disk as a change
          runbook file right away, and the editor opens on it.
          {state?.runbook && state.escalatedFrom
            ? ` It starts from the difference between two versions of ${displayName(state.escalatedFrom)}, with ${initial?.steps.length ?? 0} step${initial?.steps.length === 1 ? "" : "s"}. The ${escalationSubject(state.escalatedFrom)} is not changed.`
            : state?.runbook && state.impactOf
            ? ` It starts from Impact view for ${state.impactOf}, with ${initial?.steps.length ?? 0} step${initial?.steps.length === 1 ? "" : "s"}. Nothing else in the library is changed.`
            : state?.runbook
            ? ` It starts with ${initial?.steps.length ?? 0} imported step${initial?.steps.length === 1 ? "" : "s"}.`
            : fromTemplate
              ? ` It starts from the ${fromTemplate.name} template, with ${fromTemplate.steps.length} step${fromTemplate.steps.length === 1 ? "" : "s"}.`
              : ""}
        </p>
        {templateLoading ? <p className="entry-lead">Loading template…</p> : null}
        {templateMissing ? (
          <div className="error-banner" role="alert">
            That change runbook template was not found. Create starts an empty runbook.
          </div>
        ) : null}
        {error && <div className="error-banner" role="alert">{error}</div>}
        <Modal
          title="New change runbook"
          confirmLabel={saving ? "Creating…" : "Create"}
          onClose={handleCancel}
          onConfirm={handleCreate}
        >
          <label className="cable-field">
            File name
            <input
              id="runbook-new-name"
              value={name}
              onChange={(event) => {
                setNameTouched(true);
                setName(event.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="cable-field">
            <span id="runbook-new-folder-label">Folder</span>
            <FolderPicker tree={tree} value={folder} onChange={setFolder} />
          </label>
        </Modal>
      </div>
    </div>
  );
}
