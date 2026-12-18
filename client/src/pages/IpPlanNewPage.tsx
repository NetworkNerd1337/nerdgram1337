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
import { ipPlanRenameMessage, ipPlanRenameTarget } from "../lib/ipPlanLibrary";
import { IPPLAN_HOME, ipPlanEditHref, nextFreeIpPlanPath } from "../lib/ipPlanPaths";
import {
  DEFAULT_IPPLAN_NAME,
  emptyIpPlan,
  normalizeIpPlan,
  type IpPlanDocument,
} from "../../../server/src/ipplans/model.ts";
import { ipPlanTemplateById } from "../../../server/src/ipplans/templates.ts";
import { addRow } from "../../../server/src/ipplans/grid.ts";
import { displayName, joinPath, parentPath } from "../lib/paths";

/**
 * State a caller can pass: a draft from Import CSV, and the folder to save it in.
 * `?template=<id>` starts from a shipped or saved IP and VLAN plan template instead.
 */
export type IpPlanNewState = { ipPlan?: IpPlanDocument; folder?: string };

export function IpPlanNewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(pageTitle("New IP and VLAN plan"));
  const { tree, ipPlans } = useWorkspace();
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

  const state = location.state as IpPlanNewState | undefined;
  const query = new URLSearchParams(location.search);
  const folderFromQuery = query.get("folder") ?? "";
  const templateId = query.get("template") ?? "";
  const builtinTemplate = useMemo(() => (templateId ? ipPlanTemplateById(templateId) : null), [templateId]);
  const [savedTemplate, setSavedTemplate] = useState<{ id: string; document: IpPlanDocument | null } | null>(null);
  useEffect(() => {
    if (!templateId || builtinTemplate) return;
    let dead = false;
    void api.readIpPlanTemplate(templateId).then(
      (loaded) => {
        if (!dead) setSavedTemplate({ id: templateId, document: normalizeIpPlan(loaded.document) });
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
  const initial = state?.ipPlan ?? fromTemplate ?? undefined;

  const [name, setName] = useState(initial?.name ?? DEFAULT_IPPLAN_NAME);
  const [folder, setFolder] = useState(state?.folder ?? folderFromQuery);
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taken = useMemo(
    () => (ipPlans ?? []).filter((plan) => parentPath(plan.path) === folder).map((plan) => plan.path),
    [ipPlans, folder],
  );

  const suggestedPath = useMemo(
    () => nextFreeIpPlanPath(folder, initial?.name || DEFAULT_IPPLAN_NAME, taken),
    [folder, initial?.name, taken],
  );
  const suggestedName = useMemo(() => displayName(suggestedPath), [suggestedPath]);

  useEffect(() => {
    if (!nameTouched) setName(suggestedName);
  }, [suggestedName, nameTouched]);

  const handleCreate = async () => {
    if (saving || templateLoading) return;
    setError(null);
    const issue = ipPlanRenameMessage(name);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      const target = joinPath(folder, ipPlanRenameTarget(name));
      const stem = displayName(target);
      const document = { ...(initial ?? addRow(addRow(emptyIpPlan(stem), "vlans"), "subnets")), name: stem };
      await api.writeIpPlan(target, document);
      navigate(ipPlanEditHref(target), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("An IP and VLAN plan with that name already exists in this folder. Choose another name.");
      } else {
        setError(err instanceof Error ? err.message : "Could not create the IP and VLAN plan.");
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
          <Link to={IPPLAN_HOME}>
            <Brand compact />
          </Link>
          <HeaderActions className="paste-top-actions header-actions" docs="ipplans" backToDashboard />
        </header>
        <h1>New IP and VLAN plan</h1>
        <p className="entry-lead">
          Give the IP and VLAN plan a file name and choose a folder. It is written to disk as an IP and
          VLAN plan file right away, and the editor opens on it.
          {state?.ipPlan
            ? ` It starts with ${initial?.subnets.length ?? 0} imported subnet${initial?.subnets.length === 1 ? "" : "s"} and ${initial?.vlans.length ?? 0} VLAN${initial?.vlans.length === 1 ? "" : "s"}.`
            : fromTemplate
              ? ` It starts from the ${fromTemplate.name} template, with ${fromTemplate.subnets.length} subnet${fromTemplate.subnets.length === 1 ? "" : "s"} and ${fromTemplate.vlans.length} VLAN${fromTemplate.vlans.length === 1 ? "" : "s"}.`
              : " It starts with one empty VLAN and one empty subnet."}
        </p>
        {templateLoading ? <p className="entry-lead">Loading template…</p> : null}
        {templateMissing ? (
          <div className="error-banner" role="alert">
            That IP and VLAN plan template was not found. Create starts an empty IP and VLAN plan.
          </div>
        ) : null}
        {error && <div className="error-banner" role="alert">{error}</div>}
        <Modal
          title="New IP and VLAN plan"
          confirmLabel={saving ? "Creating…" : "Create"}
          onClose={handleCancel}
          onConfirm={handleCreate}
        >
          <label className="cable-field">
            File name
            <input
              id="ipplan-new-name"
              value={name}
              onChange={(event) => {
                setNameTouched(true);
                setName(event.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="cable-field">
            <span id="ipplan-new-folder-label">Folder</span>
            <FolderPicker tree={tree} value={folder} onChange={setFolder} />
          </label>
        </Modal>
      </div>
    </div>
  );
}
