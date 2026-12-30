import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { readDataSource, readTopologyPath } from "../../../server/src/diagramData.ts";
import { editorAfterTopologyWrite } from "../lib/topologyDisk";
import { topologyOffered } from "../lib/topologyGate";
import { listenForTopologyEditor, openTopologyEditorChannel } from "../lib/topologyReturn";
import { indexDiagramLinks, insertDiagramLink, linksFor } from "../../../server/src/diagramLinks.ts";
import { ApiError, api } from "../api";
import { Brand } from "../components/Brand";
import { CommandsButton } from "../components/CommandPalette";
import { HeaderActions } from "../components/HeaderActions";
import { useCommandHost } from "../components/commandPaletteContext";
import { ConflictDialog } from "../components/ConflictDialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DiagramInfoPanel, type DiagramLinkRow } from "../components/DiagramInfoPanel";
import { ExportWarnings } from "../components/ExportWarnings";
import { ExportFormatMenu } from "../components/LabExportGroup";
import { DrillTrail } from "../components/DrillTrail";
import { LinksPanel } from "../components/LinksPanel";
import { LinkNodeDialog } from "../components/LinkNodeDialog";
import { IpPlanLinkDialog } from "../components/IpPlanLinkDialog";
import { useDiagramTitles, useIpLabelSource } from "../hooks/useIpLabelSource";
import { useLens } from "../hooks/useLens";
import { useLensOutput } from "../hooks/useLensOutput";
import { effectiveLens, lensById } from "../lib/lenses";
import { lensCaption, lensDimmer, lensFileTitle, type LensOutput } from "../lib/lensOutput";
import { useLinkedIpPlans } from "../hooks/useLinkedIpPlans";
import { useLinkedDocuments } from "../hooks/useLinkedDocuments";
import { LinkedDocDialog } from "../components/LinkedDocDialog";
import { checkIdTags, idsOnlyIn, LINKED_KINDS, labelsOnIn, readyDocuments, removeIdTags, unlinkDocumentInSource, type LinkedDocKind, type LinkedDocState } from "../lib/linkedDocs";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import {
  checkPlanTags,
  normalizePlanPath,
  planNames as linkedPlanNames,
  planValues,
  removePlanTags,
  tagTargets,
  unlinkPlanInSource,
  valuesOnlyIn,
  type TagTarget,
} from "../lib/ipPlanLink";
import { confirmChoice } from "../lib/confirmChoice";
import { bakeDiagramLabels } from "../../../server/src/diagramLabels.ts";
import { AffectedLinksDialog } from "../components/AffectedLinksDialog";
import { RefreshDiffDialog, type RefreshDiff } from "../components/RefreshDiffDialog";
import { EditorLockBanner, TakeoverDialog } from "../components/EditorLockBanner";
import { SyncOpenBanner } from "../components/SyncOpenBanner";
import { HistoryDialog } from "../components/HistoryDialog";
import { Modal } from "../components/Modal";
import { MermaidCodeEditor } from "../components/MermaidCodeEditor";
import { ProblemsPanel } from "../components/ProblemsPanel";
import { RepairLinksDialog } from "../components/RepairLinksDialog";
import { PresentationView } from "../components/PresentationView";
import { actionForClickTarget, clickTargetOnElement, openExternalLink } from "../lib/diagramClicks";
import { setCableLeaveGuard } from "../lib/cableLeave";
import { guardDirtyClick } from "../lib/unsavedLeave";
import { EditorDivider } from "../components/EditorDivider";
import { EditorMoreMenu } from "../components/EditorMoreMenu";
import { useEditorSplit } from "../hooks/useEditorSplit";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { usePageTitle } from "../hooks/usePageTitle";
import { usePreviewViewport } from "../hooks/usePreviewViewport";
import { anchorsFromElement, sourceLocationForElement, sourceLocationFromAst, type SourceAnchor } from "../lib/sourceJump";
import { drillForward, drillIndex, trailFromState, withCrumbTitle } from "../lib/drillTrail";
import { getEditorView, revealEditorLine, revealEditorMatch, runFind, runGotoLine, runReplace } from "../lib/editorCommands";
import { NodeFindBar } from "../components/NodeFindBar";
import { DiagramToolsMenu } from "../components/DiagramToolsMenu";
import { LayerControls } from "../components/LayerControls";
import { InspectorPanel } from "../components/InspectorPanel";
import { useOpenHref } from "../hooks/useOpenHref";
import { drawnElementAt, drawnItemName, linkedDocumentItems } from "../lib/drawingMenu";
import { onSelectedText } from "../lib/itemMenu";
import { openLibraryMenu, type LibraryMenuItem } from "../lib/libraryMenu";
import { elementTags, hitTarget, inspectorHeading, markInspected, previewElements, readyPathDocuments, tagLineRange } from "../lib/inspector";
import { readAstFacts } from "../lib/mermaidFacts";
import { SuggestGroupsDialog } from "../components/SuggestGroupsDialog";
import { saveStatusLabel } from "../lib/saveStatus";
import { previewNode } from "../lib/previewMarks";
import { applySvgTitles } from "../lib/svgTitles";
import { applyLinkBadges } from "../lib/linkBadge";
import { RenderProgress } from "../components/RenderProgress";
import {
  RENDER_CANCELLED_MESSAGE,
  cancelledPreviewNotice,
  countDiagramNodes,
  renderGuarded,
} from "../lib/renderWait";
import {
  flowchartNodes,
  matchNodes,
  nodeFindShortcut,
  nodePointInDiagram,
  stepMatch,
  type NodeMatch,
} from "../lib/nodeFind";
import { useNodeMeta } from "../hooks/useNodeMeta";
import { extractNodeIds } from "../lib/mermaidCompletions";
import { applyLintFix } from "../lib/lintActions";
import { withLinkedProblems, type ReportedDiagnostic } from "../lib/mermaidLint";
import { setWarningsMuted, warningsMuted } from "../../../server/src/warningMute.ts";
import { linkedDataDiagnostics, linkedUse } from "../../../server/src/linkedDataLint.ts";
import { useLintRules } from "../hooks/useLintRules";
import {
  lockStatusNote,
  releaseEditorLock,
  remoteLockAlertWhileHeld,
  stillHeldNote,
  type RemoteLockAlert,
} from "../lib/editorLock";
import { elementFromSvg, exportDiagram, type ExportFormat } from "../lib/exportDiagram";
import { readRecent, touchRecent, rewriteRecent, writeRecent } from "../lib/recent";
import { sanitizeFileStem } from "../lib/fileName";
import {
  cancelScheduledLockRelease,
  clearStoredLock,
  consumeLockHandoff,
  editorEpochIsCurrent,
  editorSessionId,
  handoffStoredLock,
  nextEditorEpoch,
  readStoredLock,
  scheduleLockRelease,
  writeStoredLock,
} from "../lib/editorSession";
import {
  applyDiagramPatch,
  diagramConfigKey,
  diagramHeading,
  FALLBACK_THEME,
  layoutLabel,
  lookLabel,
  MERMAID_LAYOUTS,
  MERMAID_LOOKS,
  MERMAID_THEMES,
  effectiveDiagramTheme,
  initDirectiveTheme,
  migrateInitDirectives,
  parseDiagram,
  themeLabel,
  thumbnailCacheKey,
  type DiagramPatch,
} from "../lib/frontMatter";
import { inspectMermaid, renderMermaid } from "../lib/mermaidRender";
import { labeledSource } from "../lib/ipLabels";
import { layerChoices, parseElementTags } from "../../../server/src/diagramLayers.ts";
import { previewCanvasSurface, previewGridInk } from "../lib/svgBackground";
import { readFailureMessage } from "../lib/readError";
import { startPresentation } from "../lib/presentationFullscreen";
import {
  isCodeEditorTarget,
  isFormField,
  keyEventFrom,
  presentationAction,
} from "../lib/presentationKeys";
import { rememberThumbnail } from "../lib/thumbnailCache";
import { EditorBreadcrumb } from "../components/EditorBreadcrumb";
import { editorExitHref, folderHref } from "../lib/editorBreadcrumb";
import { labExportNotice } from "../lib/exportNotice";
import { pageTitle } from "../lib/pageTitle";
import { displayName, joinPath, parentPath } from "../lib/paths";
import type { RunbookNewState } from "./RunbookNewPage";
import { RUNBOOK_NEW_HREF } from "../lib/runbookPaths";
import type { RunbookDocument } from "../../../server/src/runbooks/model.ts";
import { PREVIEW_TOOLBAR_SINGLE_ROW_QUERY } from "../lib/presentationLayout";
import { settingsBlockTooltip } from "../lib/problemText";
import { setWorkspaceReplaceFolder } from "../lib/workspaceReplace";
import { WRITE_LABELS_CONFIRM } from "../lib/writeLabelsText";
import type { TreeNode } from "../types";

type Access = "loading" | "edit" | "readonly";

type Baseline = {
  mtimeMs: number;
  hash: string;
};

type ConflictState = {
  mine: string;
  disk: string;
  diskMtimeMs: number;
  diskHash: string;
  open: boolean;
};

/**
 * Mute or unmute by editing the file. A CodeMirror change is one undo step
 * and follows the same save path as any other edit.
 */
function toggleDiagramWarnings(code: string, muted: boolean, setCode: (value: string) => void): void {
  const view = getEditorView();
  const current = view?.state.doc.toString() ?? code;
  const next = setWarningsMuted(current, muted);
  if (next === current) return;
  if (view) {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    return;
  }
  setCode(next);
}

async function writeCopy(originalPath: string, content: string): Promise<string> {
  const parent = parentPath(originalPath);
  const base = displayName(originalPath);
  for (let n = 1; n < 50; n += 1) {
    const name = n === 1 ? `${base} (copy).mmd` : `${base} (copy ${n}).mmd`;
    const copyPath = joinPath(parent, name);
    try {
      await api.writeFile(copyPath, content);
      return copyPath;
    } catch (err) {
      if (err instanceof ApiError && (err.code === "exists" || err.code === "conflict")) continue;
      throw err;
    }
  }
  throw new Error("Could not find a free name for the copy");
}

export function EditorPage() {
  const params = useParams();
  const location = useLocation();
  const templateId = location.pathname.startsWith("/templates/edit/")
    ? decodeURIComponent(params.id || "")
    : "";
  const filePath = templateId ? "" : params["*"] || "";
  const templateIdRef = useRef(templateId);
  useEffect(() => {
    templateIdRef.current = templateId;
  }, [templateId]);
  useEffect(() => {
    if (!templateId) setWorkspaceReplaceFolder(parentPath(filePath));
  }, [filePath, templateId]);
  useEffect(() => {
    if (!filePath) return;
    return listenForTopologyEditor(filePath, openTopologyEditorChannel, () => window.focus());
  }, [filePath]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const infoOpen = searchParams.get("info") === "1";
  const [presetFocus, setPresetFocus] = useState<"apply" | "save" | null>(null);
  const handledPresetFocus = useCallback(() => setPresetFocus(null), []);
  const [code, setCode] = useState("");
  const [exporters, setExporters] = useState<{ id: string; name: string; description: string }[]>([]);
  const [hasNetwork, setHasNetwork] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api.listExporters().then(
      (result) => {
        if (!cancelled) setExporters(result.exporters);
      },
      () => {
        if (!cancelled) setExporters([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const downloadExport = (filename: string, body: Blob) => {
    const url = URL.createObjectURL(body);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleLabExport = async (target: string) => {
    try {
      const result = await api.exportDesign(target, { path: filePath });
      if (result.archive) {
        const bytes = Uint8Array.from(atob(result.archive.base64), (char) => char.charCodeAt(0));
        downloadExport(result.archive.filename, new Blob([bytes], { type: result.archive.mimeType }));
      } else {
        downloadExport(result.filename, new Blob([result.text], { type: result.mimeType }));
      }
      const name = exporters.find((item) => item.id === target)?.name ?? target;
      setExportNotice(labExportNotice(name, result.warnings));
      setExportError(null);
    } catch (err) {
      setExportNotice(null);
      setExportError(err instanceof Error ? err.message : "Export failed");
    }
  };

  const [loaded, setLoaded] = useState(false);
  const [access, setAccess] = useState<Access>("loading");
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [svgHtml, setSvgHtml] = useState("");
  const [renderError, setRenderError] = useState<string | null>(null);
  const [previewStale, setPreviewStale] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ReportedDiagnostic[] | null>(null);
  const [diagramPaths, setDiagramPaths] = useState<string[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [templateLocked, setTemplateLocked] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error" | "paused"
  >("idle");

  useEffect(() => {
    if (!filePath || templateId) {
      setHasNetwork(false);
      return;
    }
    let cancelled = false;
    void Promise.resolve()
      .then(() => api.exportAvailable(filePath))
      .then(
        (result) => {
          if (!cancelled) setHasNetwork(result.hasNetwork);
        },
        () => {
          if (!cancelled) setHasNetwork(false);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [filePath, saveState, templateId]);

  const [exportError, setExportError] = useState<string | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [exportNotice, setExportNotice] = useState<ReturnType<typeof labExportNotice>>(null);
  const [templateTitle, setTemplateTitle] = useState("");
  const [renamingFile, setRenamingFile] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [templateDialog, setTemplateDialog] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [templateTags, setTemplateTags] = useState("");
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [templateClash, setTemplateClash] = useState<string | null>(null);
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [lockRemote, setLockRemote] = useState<RemoteLockAlert | null>(null);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [repairOpen, setRepairOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  /** Present this lens: the view Present opens on. Null for plain Present and F5. */
  const [presentLens, setPresentLens] = useState<LensOutput | null>(null);
  /** Use current lens in the Export menu. Off by default and not kept. */
  const [exportLens, setExportLens] = useState(false);
  /** Bumped when the lens or view changes, so Present this lens and Use current lens follow it. */
  const [viewTick, setViewTick] = useState(0);
  const [linkMessage, setLinkMessage] = useState<{ path: string; text: string } | null>(null);
  const [workspaceTree, setWorkspaceTree] = useState<TreeNode[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void api.tree().then(
      (result) => {
        if (!cancelled) setWorkspaceTree(result.tree);
      },
      () => {
        if (!cancelled) setWorkspaceTree([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [filePath]);
  const [refresh, setRefresh] = useState<{
    dataPath: string;
    diff: RefreshDiff;
    mermaid: string;
    warnings: { row?: number; path?: string; message: string }[];
    error: string | null;
    rowErrors: { row?: number; path?: string; message: string }[];
  } | null>(null);
  const [linkNodeOpen, setLinkNodeOpen] = useState(false);
  const [ipPlanLinkOpen, setIpPlanLinkOpen] = useState(false);
  const [ipPlanReload, setIpPlanReload] = useState(0);
  const [docLinkOpen, setDocLinkOpen] = useState<LinkedDocKind | null>(null);
  const [docReload, setDocReload] = useState(0);
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkUpdate, setLinkUpdate] = useState<{ from: string; to: string; files: string[] } | null>(null);
  const [linkedFrom, setLinkedFrom] = useState<{ path: string; target: string; line: number }[]>([]);
  const [presentPath, setPresentPath] = useState(filePath);
  if (presentPath !== filePath) {
    setPresentPath(filePath);
    setPresenting(false);
    setPresentLens(null);
  }
  const [savedCode, setSavedCode] = useState("");
  const [lockToken, setLockToken] = useState<string | null>(null);

  const previewStageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLDivElement>(null);
  const preview = usePreviewViewport(svgHtml, previewStageRef, previewCanvasRef);
  const editorPanelsRef = useRef<HTMLDivElement>(null);
  const split = useEditorSplit(editorPanelsRef, infoOpen);

  useEffect(() => {
    const svg = previewStageRef.current?.querySelector("svg");
    if (svg instanceof SVGSVGElement) applyLinkBadges(svg, code, filePath, diagramPaths ?? null);
  }, [svgHtml, code, filePath, diagramPaths, previewStageRef]);
  const previewGestures = preview.gestures;
  /** The last render. `full` is false when a lens narrowed its labels, so it is not published as the thumbnail. */
  const renderedRef = useRef<{ source: string; svg: string; full: boolean } | null>(null);
  const renderGen = useRef(0);
  const renderTimer = useRef<number | null>(null);
  const skipNextSave = useRef(true);
  const baselineRef = useRef<Baseline | null>(null);
  const lockTokenRef = useRef<string | null>(null);
  const latestCodeRef = useRef("");
  const lastSavedRef = useRef("");
  const pathRef = useRef(filePath);
  const accessRef = useRef<Access>("loading");
  const conflictRef = useRef(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  const renameCarry = useRef<{ path: string; code: string } | null>(null);
  const heartbeatEveryRef = useRef(15_000);

  useEffect(() => {
    pathRef.current = filePath;
    latestCodeRef.current = code;
    accessRef.current = access;
    conflictRef.current = conflict != null;
    lockTokenRef.current = lockToken;
    lastSavedRef.current = savedCode;
  }, [filePath, code, access, conflict, lockToken, savedCode]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const publishThumbnail = (file: string, source: string, svg: string) => {
    if (!svg || !source.trim() || source !== lastSavedRef.current) return;
    const key = thumbnailCacheKey(source);
    rememberThumbnail({
      path: file,
      cacheKey: key,
      mtimeMs: baselineRef.current?.mtimeMs ?? null,
      svg,
      status: "ready",
    });
    void api.saveThumbnail(file, key, svg).catch(() => undefined);
  };

  const flushSave = useCallback(async (scheduledPath: string) => {
    const editingTemplate = templateIdRef.current;
    if (editingTemplate) {
      if (savingRef.current) return;
      const content = latestCodeRef.current;
      if (content === lastSavedRef.current) return;
      savingRef.current = true;
      if (mountedRef.current) setSaveState("saving");
      try {
        const saved = await api.saveTemplate(editingTemplate, content);
        if (!mountedRef.current) return;
        lastSavedRef.current = content;
        baselineRef.current = { mtimeMs: Date.now(), hash: saved.cacheKey };
        setSavedCode(content);
        setSaveState("saved");
      } catch (err) {
        if (!mountedRef.current) return;
        setSaveState("error");
        setLoadError(err instanceof Error ? err.message : "Could not save the template");
      } finally {
        savingRef.current = false;
      }
      return;
    }
    while (mountedRef.current && pathRef.current === scheduledPath) {
      if (savingRef.current) return;
      if (accessRef.current !== "edit" || conflictRef.current) return;
      const baseline = baselineRef.current;
      if (!baseline) return;
      const content = latestCodeRef.current;
      if (content === lastSavedRef.current) return;

      savingRef.current = true;
      if (mountedRef.current) setSaveState("saving");
      try {
        const result = await api.writeFile(scheduledPath, content, {
          expectedMtimeMs: baseline.mtimeMs,
          expectedHash: baseline.hash,
          lockToken: lockTokenRef.current,
        });
        if (!mountedRef.current || pathRef.current !== scheduledPath) return;
        baselineRef.current = { mtimeMs: result.mtimeMs, hash: result.hash };
        if (latestCodeRef.current === content) {
          lastSavedRef.current = content;
          setSavedCode(content);
          setSaveState("saved");
        }
        const rendered = renderedRef.current;
        if (rendered && rendered.source === content && rendered.full) {
          publishThumbnail(scheduledPath, content, rendered.svg);
        }
      } catch (err) {
        if (!mountedRef.current || pathRef.current !== scheduledPath) return;
        if (err instanceof ApiError && err.code === "conflict" && err.current) {
          conflictRef.current = true;
          setConflict({
            mine: content,
            disk: err.current.content,
            diskMtimeMs: err.current.mtimeMs,
            diskHash: err.current.hash,
            open: true,
          });
          setSaveState("paused");
          return;
        }
        if (err instanceof ApiError && err.code === "locked") {
          accessRef.current = "readonly";
          lockTokenRef.current = null;
          setLockToken(null);
          clearStoredLock(scheduledPath);
          setAccess("readonly");
          setLockRemote(null);
          setLockNote(lockStatusNote("diagram", err));
          setSaveState("error");
          return;
        }
        if (err instanceof ApiError && err.code === "missing") {
          setLoadError("This diagram is no longer on disk. Your copy is still in the editor.");
          setSaveState("error");
          return;
        }
        setSaveState("error");
        return;
      } finally {
        savingRef.current = false;
      }
    }
  }, []);

  useEffect(() => {
    const onRepair = () => setRepairOpen(true);
    window.addEventListener("nerdgram:repair-links", onRepair);
    return () => window.removeEventListener("nerdgram:repair-links", onRepair);
  }, []);

  useEffect(() => {
    const epoch = nextEditorEpoch(filePath);
    let acquiredToken: string | null = null;
    skipNextSave.current = true;
    conflictRef.current = false;
    lockTokenRef.current = null;
    setLockToken(null);
    setSavedCode("");
    setLoaded(false);
    setAccess("loading");
    setConflict(null);
    setLockNote(null);
    setLockRemote(null);
    setTakeoverOpen(false);
    setCopyNote(null);
    setHistoryOpen(false);
    setRepairOpen(false);
    setLoadError(null);
    setReadError(null);
    setTemplateLocked(false);
    setSaveState("idle");
    renderGen.current += 1;
    renderedRef.current = null;
    setSvgHtml("");
    setRenderError(null);
    setPreviewStale(false);
    setDiagnostics(null);
    cancelScheduledLockRelease(filePath);

    (async () => {
      if (templateId) {
        try {
          const template = await api.template(templateId);
          if (!editorEpochIsCurrent(filePath, epoch)) return;
          const editable = template.origin === "user";
          skipNextSave.current = true;
          lastSavedRef.current = template.source;
          latestCodeRef.current = template.source;
          baselineRef.current = { mtimeMs: Date.now(), hash: template.cacheKey };
          setTemplateTitle(template.title);
          setCode(template.source);
          setSavedCode(template.source);
          setAccess(editable ? "edit" : "readonly");
          setLoaded(true);
          setSaveState("saved");
          if (!editable) setTemplateLocked(true);
        } catch (err) {
          if (!editorEpochIsCurrent(filePath, epoch)) return;
          setLoadError(err instanceof Error ? err.message : "Could not open the template");
          setAccess("readonly");
        }
        return;
      }
      if (!filePath) {
        setLoadError("Missing diagram path");
        return;
      }
      try {
        const file = await api.readFile(filePath);
        if (!editorEpochIsCurrent(filePath, epoch)) return;

        let editable = false;
        const sessionId = editorSessionId();
        const stored = readStoredLock(filePath);
        try {
          let lock =
            stored && stored.sessionId === sessionId
              ? await api.heartbeatLock(filePath, stored.token).catch(() => null)
              : null;
          if (!lock) lock = await api.acquireLock(filePath, sessionId);
          if (!editorEpochIsCurrent(filePath, epoch)) {
            const current = readStoredLock(filePath);
            if (current?.token !== lock.token) {
              void api.releaseLock(filePath, lock.token).catch(() => undefined);
            }
            return;
          }
          acquiredToken = lock.token;
          lockTokenRef.current = lock.token;
          setLockToken(lock.token);
          heartbeatEveryRef.current = lock.heartbeatEveryMs || 15_000;
          writeStoredLock(filePath, { token: lock.token, sessionId: lock.sessionId });
          editable = true;
        } catch (err) {
          if (!(err instanceof ApiError) || err.code !== "locked") throw err;
          if (!editorEpochIsCurrent(filePath, epoch)) return;
          setLockRemote(null);
          setLockNote(lockStatusNote("diagram", err));
        }

        if (!editorEpochIsCurrent(filePath, epoch)) return;
        const carried = renameCarry.current?.path === filePath ? renameCarry.current.code : null;
        if (renameCarry.current?.path === filePath) renameCarry.current = null;
        const buffer = carried ?? file.content;
        baselineRef.current = { mtimeMs: file.mtimeMs, hash: file.hash };
        lastSavedRef.current = file.content;
        setSavedCode(file.content);
        latestCodeRef.current = buffer;
        if (buffer === file.content) skipNextSave.current = true;
        setCode(buffer);
        setAccess(editable ? "edit" : "readonly");
        setLoaded(true);
      } catch (err) {
        if (!editorEpochIsCurrent(filePath, epoch)) return;
        const failure = readFailureMessage(filePath, err);
        if (failure) {
          setReadError(failure);
          setLoadError(null);
          setLockNote(null);
          setLockRemote(null);
          setLoaded(false);
          return;
        }
        setReadError(null);
        setLoadError(err instanceof Error ? err.message : "Failed to load");
        setLoaded(false);
      }
    })();

    return () => {
      const token = acquiredToken ?? lockTokenRef.current;
      if (!token) return;
      scheduleLockRelease(filePath, () => {
        if (consumeLockHandoff(filePath, token)) return;
        clearStoredLock(filePath);
        if (lockTokenRef.current === token) lockTokenRef.current = null;
        releaseEditorLock(filePath, token);
      });
    };
  }, [filePath, loadAttempt, templateId]);

  const revealedKey = useRef("");
  useEffect(() => {
    if (!loaded) return;
    const lineRaw = searchParams.get("line");
    const find = searchParams.get("find") ?? "";
    if (!lineRaw && !find) return;
    const lineNumber = lineRaw ? Number(lineRaw) : null;
    if (lineRaw && (!Number.isInteger(lineNumber) || (lineNumber ?? 0) < 1)) return;
    const key = `${filePath}|${lineRaw ?? ""}|${find}`;
    if (revealedKey.current === key) return;
    let attempts = 0;
    let timer = 0;
    const tick = () => {
      attempts += 1;
      if (revealEditorMatch(lineNumber, find)) {
        revealedKey.current = key;
        return;
      }
      if (attempts < 12) timer = window.setTimeout(tick, 40);
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [loaded, filePath, searchParams]);

  useEffect(() => {
    // Not only while editing: a lock can be held before the editor is ready to type in.
    const onHide = () => {
      const token = lockTokenRef.current;
      if (!token) return;
      clearStoredLock(filePath);
      releaseEditorLock(filePath, token);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [filePath]);

  useEffect(() => {
    if (access !== "edit" || !loaded) return;
    const timer = window.setInterval(() => {
      const token = lockTokenRef.current;
      const currentPath = pathRef.current;
      if (!token || currentPath !== filePath) return;
      void api.heartbeatLock(currentPath, token).catch((err) => {
        if (!(err instanceof ApiError) || err.code !== "locked") return;
        if (pathRef.current !== currentPath) return;
        // A 423 means this window lost the lock. Do not acquire it again.
        // Take over, or the read-only poll after a real release, is the only way back.
        lockTokenRef.current = null;
        setLockToken(null);
        clearStoredLock(currentPath);
        accessRef.current = "readonly";
        setAccess("readonly");
        setLockRemote(null);
        setLockNote(lockStatusNote("diagram", err));
        setSaveState("error");
      });
    }, heartbeatEveryRef.current);
    return () => window.clearInterval(timer);
  }, [access, filePath, loaded]);

  useEffect(() => {
    if (access !== "readonly" || !loaded) return;
    const timer = window.setInterval(() => {
      if (latestCodeRef.current !== lastSavedRef.current) return;
      void (async () => {
        try {
          const lock = await api.pollLock(filePath, editorSessionId());
          if (!("token" in lock)) return;
          if (pathRef.current !== filePath || latestCodeRef.current !== lastSavedRef.current) {
            void api.releaseLock(filePath, lock.token).catch(() => undefined);
            return;
          }
          lockTokenRef.current = lock.token;
          const file = await api.readFile(filePath);
          if (pathRef.current !== filePath) {
            void api.releaseLock(filePath, lock.token).catch(() => undefined);
            return;
          }
          setLockToken(lock.token);
          heartbeatEveryRef.current = lock.heartbeatEveryMs || heartbeatEveryRef.current;
          writeStoredLock(filePath, { token: lock.token, sessionId: lock.sessionId });
          skipNextSave.current = true;
          lastSavedRef.current = file.content;
          setSavedCode(file.content);
          latestCodeRef.current = file.content;
          baselineRef.current = { mtimeMs: file.mtimeMs, hash: file.hash };
          setCode(file.content);
          setAccess("edit");
          setLockRemote((current) => remoteLockAlertWhileHeld(current, true));
          setLockNote(null);
          setSaveState("saved");
        } catch {
          // A transport failure. A held lock is a 200 from pollLock, not an error.
        }
      })();
    }, heartbeatEveryRef.current);
    return () => window.clearInterval(timer);
  }, [access, filePath, loaded]);

  const renderCancel = useRef(false);
  const [renderOverlay, setRenderOverlay] = useState<string | null>(null);
  const [nodeQuery, setNodeQuery] = useState<string | null>(null);
  const [nodeIndex, setNodeIndex] = useState(0);
  const nodeMeta = useNodeMeta(filePath, code);

  const cancelRender = useCallback(() => {
    renderCancel.current = true;
    setRenderOverlay(null);
    setRenderError(RENDER_CANCELLED_MESSAGE);
    getEditorView()?.focus();
  }, [setRenderError, setRenderOverlay]);

  const nodeMatches = useMemo(
    () => matchNodes(flowchartNodes(code), nodeQuery ?? "", nodeMeta),
    [code, nodeMeta, nodeQuery],
  );

  const focusNode = useCallback(
    (match: NodeMatch | undefined) => {
      const root = previewStageRef.current;
      const svg = root?.querySelector("svg");
      if (!root || !svg || !match) return;
      root.querySelectorAll(".node.is-found").forEach((node) => node.classList.remove("is-found"));
      const node = previewNode(root, match.id);
      if (!node) return;
      node.classList.add("is-found");
      const moved = node.getAttribute("transform")?.match(/translate\(\s*([-0-9.]+)[,\s]+([-0-9.]+)/);
      const box = svg.viewBox.baseVal;
      if (!moved || !box.width || !box.height) return;
      preview.camera.centerOn(
        nodePointInDiagram({ x: Number(moved[1]), y: Number(moved[2]) }, { width: box.width, height: box.height }),
        1.5,
      );
    },
    [preview.camera, previewStageRef],
  );

  useEffect(() => {
    if (nodeQuery === null) return;
    focusNode(nodeMatches[nodeIndex]);
  }, [focusNode, nodeIndex, nodeMatches, nodeQuery]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (nodeFindShortcut(event, isCodeEditorTarget(event.target)) !== "open") return;
      event.preventDefault();
      setNodeQuery((current) => current ?? "");
      setNodeIndex(0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /**
   * Draws `draw`, the text with any IP plan labels. `source` is the file text,
   * which keys the saved thumbnail.
   */
  const runRender = useCallback(async (source: string, draw: string = source, full = true) => {
    const generation = renderGen.current;
    renderCancel.current = false;
    try {
      const outcome = await renderGuarded({
        nodeCount: countDiagramNodes(draw),
        showOverlay: setRenderOverlay,
        hideOverlay: () => setRenderOverlay(null),
        cancelled: () => renderCancel.current || generation !== renderGen.current,
        run: () => renderMermaid(draw, FALLBACK_THEME),
      });
      if (!mountedRef.current || generation !== renderGen.current || renderCancel.current || !outcome.ok) return;
      const { svg } = outcome.value;
      renderedRef.current = { source, svg, full };
      setSvgHtml(svg);
      setRenderError(null);
      setPreviewStale(false);
      if (full) publishThumbnail(pathRef.current, source, svg);
    } catch (err) {
      if (!mountedRef.current || generation !== renderGen.current || renderCancel.current) return;
      const message = err instanceof Error ? err.message : "Render failed";
      setRenderError(message);
      setPreviewStale(Boolean(renderedRef.current?.svg));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void api.tree().then(
      (result) => {
        if (!cancelled) setDiagramPaths(diagramPathsIn(result.tree));
      },
      () => undefined,
    );
    const listCableMaps = api.listCableMaps;
    if (listCableMaps) {
      void listCableMaps().then(
        (maps) => {
          if (cancelled) return;
          const live = new Set(maps.maps.map((item) => item.path));
          const current = readRecent(localStorage);
          const next = current.filter((item) => !item.path.toLowerCase().endsWith(".cablemap.json") || live.has(item.path));
          if (next.length !== current.length) writeRecent(localStorage, next);
        },
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  useEffect(() => {
    if (!loaded || !filePath || templateId) return;
    try {
      writeRecent(localStorage, touchRecent(readRecent(localStorage), filePath));
    } catch {
      // Recent is a local convenience. A blocked store still leaves the editor usable.
    }
  }, [loaded, filePath, templateId]);

  useEffect(() => {
    if (!loaded || access !== "edit" || conflict) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    if (code === lastSavedRef.current) return;
    const scheduledPath = filePath;
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      void flushSave(scheduledPath);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [code, filePath, loaded, access, conflict, flushSave]);

  const reloadFromDisk = async () => {
    const file = await api.readFile(filePath);
    skipNextSave.current = true;
    lastSavedRef.current = file.content;
    setSavedCode(file.content);
    latestCodeRef.current = file.content;
    baselineRef.current = { mtimeMs: file.mtimeMs, hash: file.hash };
    conflictRef.current = false;
    setCode(file.content);
    setConflict(null);
    setSaveState("saved");
  };

  const overwriteDisk = async () => {
    const baseline = baselineRef.current;
    try {
      const result = await api.writeFile(filePath, code, {
        force: true,
        expectedHash: baseline?.hash,
        expectedMtimeMs: baseline?.mtimeMs,
        lockToken: lockTokenRef.current,
      });
      skipNextSave.current = true;
      lastSavedRef.current = code;
      setSavedCode(code);
      baselineRef.current = { mtimeMs: result.mtimeMs, hash: result.hash };
      conflictRef.current = false;
      setConflict(null);
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      setLoadError(err instanceof Error ? err.message : "Could not overwrite the file");
    }
  };

  const saveCopy = async () => {
    setCopyNote(null);
    try {
      const copyPath = await writeCopy(filePath, code);
      setCopyNote(`Saved a copy to ${copyPath}`);
    } catch (err) {
      setCopyNote(err instanceof Error ? err.message : "Could not save a copy");
    }
  };

  const confirmTakeover = async () => {
    const currentPath = pathRef.current;
    setTakeoverOpen(false);
    try {
      const lock = await api.takeoverLock(currentPath, editorSessionId());
      if (pathRef.current !== currentPath) {
        releaseEditorLock(currentPath, lock.token);
        return;
      }
      lockTokenRef.current = lock.token;
      const disk = await api.readFile(currentPath);
      if (pathRef.current !== currentPath) {
        releaseEditorLock(currentPath, lock.token);
        return;
      }
      setLockToken(lock.token);
      heartbeatEveryRef.current = lock.heartbeatEveryMs || heartbeatEveryRef.current;
      writeStoredLock(currentPath, { token: lock.token, sessionId: lock.sessionId });
      const localDirty = latestCodeRef.current !== lastSavedRef.current;
      const diskChanged = baselineRef.current != null && disk.hash !== baselineRef.current.hash;
      if (diskChanged && localDirty && latestCodeRef.current !== disk.content) {
        conflictRef.current = true;
        setConflict({
          mine: latestCodeRef.current,
          disk: disk.content,
          diskMtimeMs: disk.mtimeMs,
          diskHash: disk.hash,
          open: true,
        });
        setAccess("edit");
        setLockRemote(null);
        setLockNote(null);
        setSaveState("paused");
        return;
      }
      if (!localDirty) {
        skipNextSave.current = true;
        lastSavedRef.current = disk.content;
        setSavedCode(disk.content);
        latestCodeRef.current = disk.content;
        baselineRef.current = { mtimeMs: disk.mtimeMs, hash: disk.hash };
        setCode(disk.content);
      } else {
        baselineRef.current = { mtimeMs: disk.mtimeMs, hash: disk.hash };
      }
      setAccess("edit");
      setLockRemote(null);
      setLockNote(null);
      setSaveState(localDirty ? "idle" : "saved");
    } catch (err) {
      if (pathRef.current !== currentPath) return;
      if (err instanceof ApiError && err.code === "locked") {
        setLockRemote(null);
        setLockNote(stillHeldNote(err.lock, "diagram"));
        return;
      }
      setLockRemote(null);
      setLockNote(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const handleExport = async (format: ExportFormat, transparent = false) => {
    setExportError(null);
    const shown = previewStageRef.current?.querySelector("svg");
    if (!shown) {
      setExportError("Nothing to export yet. Fix the diagram first.");
      return;
    }
    // A lens narrows only the preview. Exports draw every label the file turns on,
    // unless Use current lens is on: then they draw the preview's view, with the rest dimmed.
    const withLens = exportLens && lensOutput ? lensOutput : null;
    let dim: ((svg: ParentNode) => void) | null = null;
    if (withLens) {
      try {
        dim = await lensDimmer(code, withLens.choice);
      } catch {
        dim = null;
      }
    }
    let svg: SVGSVGElement = shown;
    if (!previewFull && !withLens) {
      try {
        const full = elementFromSvg((await renderMermaid(drawCode, FALLBACK_THEME)).svg);
        if (!full) throw new Error("No SVG");
        svg = full;
      } catch {
        setExportError("Could not draw the diagram for export. Try again, or choose Everything.");
        return;
      }
    }
    const parsed = parseDiagram(code);
    const heading = diagramHeading(parsed.title, templateId ? templateTitle : filePath);
    renderCancel.current = false;
    try {
      const outcome = await renderGuarded({
        nodeCount: countDiagramNodes(drawCode),
        showOverlay: setRenderOverlay,
        hideOverlay: () => setRenderOverlay(null),
        cancelled: () => renderCancel.current,
        run: () =>
          exportDiagram(svg, withLens ? lensFileTitle(heading, withLens) : heading, format, {
            source: withLens ? lensDraw : drawCode,
            dim: dim ?? undefined,
            caption: withLens ? lensCaption(withLens) : undefined,
            description: parsed.description,
            fallbackTheme: FALLBACK_THEME,
            theme: effectiveDiagramTheme(parsed),
            themeVariables: parsed.themeVariables,
            transparent,
            isCancelled: () => renderCancel.current,
          }),
      });
      if (renderCancel.current || !outcome.ok) {
        if (renderCancel.current) setRenderError(RENDER_CANCELLED_MESSAGE);
        return;
      }
      setExportNotice(
        outcome.value.note ? { title: "Export scaled down", items: [outcome.value.note] } : null,
      );
    } catch (err) {
      if (!renderCancel.current) setExportError(err instanceof Error ? err.message : "Export failed");
    }
  };

  const renamingRef = useRef(false);
  const startRename = () => {
    if (access !== "edit") return;
    setRenameValue(templateId ? templateTitle : displayName(filePath));
    renamingRef.current = true;
    setRenamingFile(true);
  };

  const commitRename = async () => {
    if (!renamingRef.current) return;
    renamingRef.current = false;
    setRenamingFile(false);
    const stem = sanitizeFileStem(renameValue);
    if (!stem) return;
    if (templateId) {
      if (stem === templateTitle) return;
      try {
        if (code !== savedCode) await flushSave("");
        const renamed = await api.renameTemplate(templateId, stem);
        setTemplateTitle(renamed.title);
        navigate(`/templates/edit/${encodeURIComponent(renamed.id)}`, { replace: true });
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not rename the template");
      }
      return;
    }
    const nextName = `${stem}.mmd`;
    if (nextName.toLowerCase() === displayName(filePath).toLowerCase() + ".mmd".toLowerCase() && displayName(filePath) === stem) return;
    if (stem === displayName(filePath)) return;
    const parent = parentPath(filePath);
    const to = parent ? `${parent}/${nextName}` : nextName;
    try {
      if (code !== savedCode) await flushSave(filePath);
      const token = lockTokenRef.current;
      const sessionId = editorSessionId();
      const result = await api.rename(filePath, to, false, { lockToken: token, sessionId });
      renameCarry.current = { path: result.path, code: latestCodeRef.current };
      handoffStoredLock(filePath, result.path, token, sessionId);
      const store = localStorage;
      writeRecent(store, rewriteRecent(readRecent(store), filePath, result.path, false));
      navigate(`/edit/${result.path}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === "links") {
        setLinkUpdate({ from: filePath, to, files: err.files ?? [] });
        return;
      }
      setLoadError(err instanceof Error ? err.message : "Could not rename the file");
    }
  };

  const openCreateTemplate = () => {
    const parsed = parseDiagram(code);
    setTemplateName(parsed.title?.trim() || displayName(filePath) || templateTitle);
    setTemplateDescription(parsed.description);
    setTemplateTags(parsed.tags.join(", "));
    setTemplateClash(null);
    setTemplateDialog(true);
  };

  const saveAsTemplate = async (replace = false) => {
    setTemplateClash(null);
    try {
      const tags = templateTags.split(",").map((tag) => tag.trim()).filter(Boolean);
      await api.createTemplate({
        content: code,
        name: templateName.trim() || templateTitle || displayName(filePath),
        description: templateDescription,
        tags,
        replace,
      });
      setTemplateDialog(false);
      setTemplateNotice("Saved as a template.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setTemplateClash(err.message);
        return;
      }
      setExportError(err instanceof Error ? err.message : "Could not save the template");
    }
  };

  useEffect(() => {
    if (!loaded || presenting || conflict?.open || historyOpen) return;
    const onKey = (event: KeyboardEvent) => {
      const action = presentationAction(keyEventFrom(event), {
        presenting: false,
        available: true,
        formField: isFormField(event.target),
        codeEditor: isCodeEditorTarget(event.target),
        atFit: true,
      });
      if (action.type !== "start") return;
      event.preventDefault();
      event.stopPropagation();
      startPresentation(() => setPresenting(true));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loaded, presenting, conflict?.open, historyOpen]);

  const readOnly = access !== "edit";
  const info = useMemo(() => parseDiagram(code), [code]);
  const linkedPlanPaths = info.ipPlans;
  const linkedPlans = useLinkedIpPlans(linkedPlanPaths, ipPlanReload);
  const linkedCables = useLinkedDocuments(info.cableMaps, api.readCableMap, docReload);
  const linkedCircuits = useLinkedDocuments(info.circuitInventories, api.readCircuitInventory, docReload);
  const linkedRacks = useLinkedDocuments(info.rackElevations, api.readRackElevation, docReload);
  /** What the preview and exports draw: the file text plus any IP, cable, and circuit labels. */
  const drawCode = useIpLabelSource(code, { ipPlans: linkedPlans, cableMaps: linkedCables, circuitInventories: linkedCircuits });
  /** The lens narrows the labels the preview draws. Thumbnails, plain Present, and exports keep the file's labels unless Present this lens or Use current lens asks for the lens. */
  const [storedLens, setLens] = useLens(filePath);
  const lensCatalog = useMemo(() => layerChoices(parseElementTags(code)), [code]);
  const lensLayersOn = info.layers === true && diagramConfigKey(info.body) === "flowchart";
  const lens = effectiveLens(storedLens, lensCatalog, lensLayersOn);
  const lensShow = lensById(lens).labels;
  const previewDraw = useMemo(
    () => (lensShow ? labeledSource(code, { ipPlans: linkedPlans, cableMaps: linkedCables, circuitInventories: linkedCircuits }, lensShow) : drawCode),
    [code, drawCode, lensShow, linkedPlans, linkedCables, linkedCircuits],
  );
  const previewFull = previewDraw === drawCode;
  /** What Use current lens exports: the preview's labels. */
  const lensDraw = previewFull ? drawCode : previewDraw;
  /** The lens or finer view the preview shows, for Present this lens and Use current lens. Null shows everything. */
  const lensOutput = useLensOutput(filePath, code, storedLens, lensLayersOn, viewTick);
  /** The node or link the inspector shows. Only a flowchart with layers on gets one. */
  const [inspected, setInspected] = useState<{ path: string; target: TagTarget; targets: TagTarget[]; focusTag?: number } | null>(null);
  const openHref = useOpenHref();
  const inspection = lensLayersOn && inspected?.path === filePath ? inspected : null;
  const inspectDocs = useMemo(
    () => ({
      ipPlans: readyPathDocuments(linkedPlans),
      cableMaps: readyPathDocuments(linkedCables),
      circuitInventories: readyPathDocuments(linkedCircuits),
      rackElevations: readyPathDocuments(linkedRacks),
    }),
    [linkedPlans, linkedCables, linkedCircuits, linkedRacks],
  );
  const closeInspector = useCallback(() => setInspected(null), []);
  useEffect(() => {
    const root = previewCanvasRef.current;
    if (root) markInspected(root, inspection?.target ?? null);
  }, [inspection, svgHtml]);
  /** Hover text for tagged nodes and links. It needs no label setting and never changes the file. */
  const svgTitles = useDiagramTitles(code, { ipPlans: linkedPlans, cableMaps: linkedCables, circuitInventories: linkedCircuits, rackElevations: linkedRacks });
  useEffect(() => {
    const svg = previewStageRef.current?.querySelector("svg");
    if (svg && svgTitles) applySvgTitles(svg, svgTitles);
  }, [svgHtml, svgTitles, previewStageRef]);
  const cableCheck = useMemo(() => checkIdTags(code, "cable", linkedCables), [code, linkedCables]);
  const circuitCheck = useMemo(() => checkIdTags(code, "circuit", linkedCircuits), [code, linkedCircuits]);
  const rackCheck = useMemo(() => checkIdTags(code, "rack", linkedRacks), [code, linkedRacks]);
  const docLists = useMemo(() => {
    const list = (docs: readonly LinkedDocState<CableMapDocument | CircuitInventoryDocument | RackElevationDocument>[]) =>
      docs.map((doc) => ({ path: doc.path, name: doc.status === "ready" ? doc.document.name : "" }));
    return { cable: list(linkedCables), circuit: list(linkedCircuits), rack: list(linkedRacks) };
  }, [linkedCables, linkedCircuits, linkedRacks]);
  const docsFor = (kind: LinkedDocKind): readonly LinkedDocState<CableMapDocument | CircuitInventoryDocument | RackElevationDocument>[] =>
    kind === "cable" ? linkedCables : kind === "circuit" ? linkedCircuits : linkedRacks;
  /** Unlink waits until every linked document of that kind has loaded, so an ID another one shares is never taken out. */
  const docUnlinkReady = (kind: LinkedDocKind) => docsFor(kind).every((doc) => doc.status !== "loading");
  const requestDocUnlink = async (kind: LinkedDocKind, docPath: string) => {
    const docs = docsFor(kind);
    const wanted = normalizePlanPath(docPath);
    const target = docs.find((doc) => normalizePlanPath(doc.path) === wanted);
    if (!target || target.status === "loading" || !docUnlinkReady(kind)) return;
    const others = docs.flatMap((doc) => (doc !== target && doc.status === "ready" ? [doc.document] : []));
    const ids = target.status === "ready" ? idsOnlyIn(kind, target.document, others) : null;
    const preview = ids ? removeIdTags(code, kind, ids) : null;
    const noun = kind === "cable" ? "cable map" : kind === "circuit" ? "circuit inventory" : "rack elevation";
    const idNoun = kind === "cable" ? "cable" : kind === "circuit" ? "circuit" : "device";
    const element = LINKED_KINDS[kind].target;
    const name = target.status === "ready" && target.document.name.trim() ? target.document.name.trim() : displayName(target.path);
    const lines: string[] = [];
    if (!preview) {
      lines.push(`${target.path} is not in this library, so its ${idNoun} ${kind === "rack" ? "names" : "IDs"} cannot be matched. Their tags stay in the diagram.`);
    } else if (preview.removed > 0) {
      lines.push(
        `This also removes its ${idNoun} tags: ${preview.removed} ${preview.removed === 1 ? "tag" : "tags"} on ${preview.elements} ${preview.elements === 1 ? element : `${element}s`}.`,
      );
    } else {
      lines.push(`No ${element} carries a ${idNoun} from this ${noun}.`);
    }
    if (docs.length === 1 && labelsOnIn(parseDiagram(code), kind)) lines.push(`It is the last linked ${noun}, so ${idNoun} labels turn off.`);
    lines.push("Layered views stay on.");
    const ok = await confirmChoice({
      title: `Unlink ${noun}`,
      message: (
        <>
          Unlink <strong>{name}</strong> from this diagram? {lines.join(" ")}
        </>
      ),
      confirmLabel: `Unlink ${noun}`,
      danger: true,
    });
    if (!ok) return;
    setCode((current) => {
      const unlinked = unlinkDocumentInSource(current, kind, target.path);
      return ids ? removeIdTags(unlinked, kind, ids).source : unlinked;
    });
  };
  /** Labels the diagram turns on, written into its text for a file shared outside NerdGram. Waits until every linked document has loaded. */
  const labelsOn = info.ipLabels != null || info.cableLabels || info.circuitLabels;
  const labelDocsReady = [linkedPlans, linkedCables, linkedCircuits].every((docs) =>
    (docs as readonly { status: string }[]).every((doc) => doc.status !== "loading"),
  );
  const bakedLabels = (source: string) =>
    bakeDiagramLabels(source, {
      ipPlans: readyDocuments(linkedPlans),
      cableMaps: readyDocuments(linkedCables),
      circuitInventories: readyDocuments(linkedCircuits),
    });
  const writeLabelsIntoFile = async () => {
    if (readOnly || !loaded || !labelsOn || !labelDocsReady) return;
    const ok = await confirmChoice({ ...WRITE_LABELS_CONFIRM });
    if (!ok) return;
    const baked = bakedLabels(latestCodeRef.current);
    if (!baked.ok) {
      setExportError(baked.error);
      return;
    }
    if (baked.changed) setCode(baked.source);
  };
  const downloadLabeledMermaid = () => {
    if (!labelDocsReady) {
      setExportError("Linked documents are still loading. Try again in a moment.");
      return;
    }
    const baked = bakedLabels(code);
    if (!baked.ok) {
      setExportError(baked.error);
      return;
    }
    setExportError(null);
    const stem = (filePath.split("/").pop() || "diagram").replace(/\.mmd$/i, "") || "diagram";
    downloadExport(`${stem}-labels.mmd`, new Blob([baked.source], { type: "text/plain;charset=utf-8" }));
  };
  const docLines = (["cable", "circuit", "rack"] as const).map((kind) => ({
    kind,
    docs: docLists[kind],
    check: kind === "cable" ? cableCheck : kind === "circuit" ? circuitCheck : rackCheck,
    onAdd: readOnly || !loaded ? undefined : () => setDocLinkOpen(kind),
    onUnlink: readOnly || !loaded ? undefined : (docPath: string) => void requestDocUnlink(kind, docPath),
    unlinkReady: docUnlinkReady(kind),
  }));

  useEffect(() => {
    if (!loaded || !autoUpdate) return;
    if (renderTimer.current) window.clearTimeout(renderTimer.current);
    renderTimer.current = window.setTimeout(() => {
      void runRender(code, previewDraw, previewFull);
    }, 280);
    return () => {
      if (renderTimer.current) window.clearTimeout(renderTimer.current);
    };
  }, [code, previewDraw, previewFull, autoUpdate, loaded, runRender]);
  const linkedPlanList = useMemo(
    () => linkedPlans.map((plan) => ({ path: plan.path, name: plan.status === "ready" ? plan.document.name : "" })),
    [linkedPlans],
  );
  const linkedNames = useMemo(() => linkedPlanNames(linkedPlans), [linkedPlans]);
  const planCheck = useMemo(() => checkPlanTags(code, linkedPlans), [code, linkedPlans]);
  const lintRules = useLintRules();
  /** Linked-data warnings for the problems list, the same ones Diagram health lists. */
  const linkedProblems = useMemo(
    () =>
      linkedDataDiagnostics(
        linkedUse(code),
        { ipPlans: linkedPlans, cableMaps: linkedCables, circuitInventories: linkedCircuits, rackElevations: linkedRacks },
        { rules: lintRules },
      ),
    [code, linkedPlans, linkedCables, linkedCircuits, linkedRacks, lintRules],
  );
  const problems = useMemo(() => (diagnostics == null ? null : withLinkedProblems(code, diagnostics, linkedProblems)), [code, diagnostics, linkedProblems]);
  /** Unlink waits until every linked plan has loaded, so a value another plan shares is never taken out. */
  const unlinkReady = linkedPlans.every((plan) => plan.status !== "loading");
  const requestUnlink = async (planPath: string) => {
    const wanted = normalizePlanPath(planPath);
    const target = linkedPlans.find((plan) => normalizePlanPath(plan.path) === wanted);
    if (!target || target.status === "loading" || !unlinkReady) return;
    const others = linkedPlans.flatMap((plan) => (plan !== target && plan.status === "ready" ? [plan.document] : []));
    const values = target.status === "ready" ? valuesOnlyIn(target.document, others) : null;
    const preview = values ? removePlanTags(code, values) : null;
    const name = target.status === "ready" && target.document.name.trim() ? target.document.name.trim() : displayName(target.path);
    let shared = 0;
    if (target.status === "ready" && values) {
      const own = planValues(target.document);
      shared = own.vlans.size - values.vlans.size + (own.subnets.size - values.subnets.size);
    }
    const lines: string[] = [];
    if (!preview) {
      lines.push(`${target.path} is not in this library, so its VLANs and subnets cannot be matched. Their tags stay in the diagram.`);
    } else if (preview.removed > 0) {
      lines.push(
        `This also removes the plan's VLAN and subnet tags: ${preview.removed} ${preview.removed === 1 ? "value" : "values"} on ${preview.elements} ${preview.elements === 1 ? "node or link" : "nodes and links"}.`,
      );
    } else {
      lines.push("No node or link carries a VLAN or subnet from this plan.");
    }
    if (shared > 0) lines.push(`${shared === 1 ? "A value" : `${shared} values`} that another linked plan also defines ${shared === 1 ? "stays" : "stay"}.`);
    if (linkedPlans.length === 1 && parseDiagram(code).ipLabels != null) lines.push("It is the last linked plan, so IP labels turn off.");
    lines.push("Layered views stay on.");
    const ok = await confirmChoice({
      title: "Unlink IP plan",
      message: (
        <>
          Unlink <strong>{name}</strong> from this diagram? {lines.join(" ")}
        </>
      ),
      confirmLabel: "Unlink plan",
      danger: true,
    });
    if (!ok) return;
    setCode((current) => {
      const unlinked = unlinkPlanInSource(current, target.path);
      return values ? removePlanTags(unlinked, values).source : unlinked;
    });
  };
  const previewSurface = useMemo(() => {
    const theme = effectiveDiagramTheme(info);
    const surface = previewCanvasSurface(theme, info.malformed ? null : info.themeVariables);
    return {
      "--preview-surface": surface,
      "--preview-grid": previewGridInk(surface),
    } as CSSProperties;
  }, [info]);
  const diagramName = templateId ? templateTitle.trim() || "Template" : displayName(filePath) || "Diagram";
  const previewSingleRow = useMediaQuery(PREVIEW_TOOLBAR_SINGLE_ROW_QUERY);
  usePageTitle(presenting ? null : pageTitle(diagramName));
  const settingsTitle = info.malformed ? settingsBlockTooltip(info.errorLine, null, info.error) : "";
  const heading = diagramHeading(info.title, filePath);
  const exitHref = templateId
    ? "/templates"
    : workspaceTree
      ? editorExitHref(filePath, workspaceTree)
      : folderHref(parentPath(filePath));
  const trail = useMemo(
    () => trailFromState(location.state, { path: filePath, title: heading }),
    [location.state, filePath, heading],
  );
  const linkRows = useMemo(() => {
    const known = diagramPaths ?? [filePath];
    const indexed = indexDiagramLinks([
      { path: filePath, content: code },
      ...known.filter((path) => path !== filePath).map((path) => ({ path, content: "" })),
    ]);
    return linksFor(indexed, filePath).linksTo;
  }, [code, diagramPaths, filePath]);

  useEffect(() => {
    if (!loaded) return;
    if (trail.crumbs[trail.index]?.title === heading) return;
    const next = withCrumbTitle(trail, heading);
    if (next === trail) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: { drill: next } });
  }, [loaded, heading, trail, navigate, location.pathname, location.search]);

  useEffect(() => {
    if ((!infoOpen && !linksOpen) || !filePath) return;
    let cancelled = false;
    void api.diagramLinks(filePath).then(
      (result) => {
        if (!cancelled && result.path === filePath) setLinkedFrom(result.linkedFrom);
      },
      () => {
        if (!cancelled) setLinkedFrom([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [infoOpen, linksOpen, filePath, savedCode]);

  const openDiagram = (path: string, title?: string) => {
    if (!path || path === filePath) return;
    const next = drillForward(trail, { path, title: title || displayName(path) });
    const params = new URLSearchParams(searchParams);
    params.delete("line");
    params.delete("find");
    const qs = params.toString();
    navigate(`/edit/${path}${qs ? `?${qs}` : ""}`, { state: { drill: next } });
  };

  /** Open the inspector on the node or link a preview click landed on, or close it on the empty canvas. */
  const inspectClick = (clicked: EventTarget | null) => {
    const root = previewCanvasRef.current;
    if (!lensLayersOn || !root) return;
    const source = code;
    const path = filePath;
    void inspectMermaid(source)
      .then((result) => {
        if (latestCodeRef.current !== source) return;
        const targets = tagTargets(result.ok ? readAstFacts(result.diagram) : null);
        const hit = hitTarget(root, clicked, targets);
        setInspected(hit ? { path, target: hit, targets } : null);
      })
      .catch(() => undefined);
  };
  /** Move the editor to the statement a preview shape came from: Mermaid's AST first, then the id readers. */
  const revealSourceOf = (anchors: SourceAnchor[]) => {
    if (anchors.length === 0) return;
    const source = latestCodeRef.current;
    void inspectMermaid(source)
      .then((result) => {
        if (latestCodeRef.current !== source) return;
        const hit =
          sourceLocationFromAst(source, result.ok ? result.diagram : null, anchors) ?? sourceLocationForElement(source, anchors);
        if (hit) revealEditorLine(hit.line, hit.column);
      })
      .catch(() => undefined);
  };
  const showInspectedInCode = () => {
    if (!inspection) return;
    const range = tagLineRange(latestCodeRef.current, inspection.target.ref);
    if (range) {
      revealEditorRange(range.from, range.to);
      return;
    }
    const root = previewCanvasRef.current;
    const element = root ? previewElements(root, inspection.target)[0] : undefined;
    if (element) revealSourceOf(anchorsFromElement(element));
  };
  const followPreviewClick = (event: { target: EventTarget | null; preventDefault: () => void }) => {
    if (previewGestures.dragged()) return;
    const raw = clickTargetOnElement(code, event.target);
    if (!raw) {
      inspectClick(event.target);
      revealSourceOf(anchorsFromElement(event.target));
      return;
    }
    event.preventDefault();
    followLink(event.target);
  };
  /** Open the page or diagram a node's `click` line names. */
  const followLink = (element: EventTarget | null) => {
    const raw = clickTargetOnElement(code, element);
    if (!raw) return;
    const action = actionForClickTarget(raw, filePath, diagramPaths ?? null);
    if (action.type === "ignore") return;
    if (action.type === "broken") {
      setLinkMessage({ path: filePath, text: action.message });
      return;
    }
    if (action.type === "external") {
      setLinkMessage(null);
      openExternalLink(action.url);
      return;
    }
    setLinkMessage(null);
    if (access === "edit" && latestCodeRef.current !== lastSavedRef.current) {
      void flushSave(filePath).then(() => {
        if (conflictRef.current) return;
        openDiagram(action.path);
      });
      return;
    }
    openDiagram(action.path);
  };

  /**
   * Right-click on a node or link in the preview. Empty space, selected text,
   * and a drawing with no nodes or links keep the browser's menu.
   */
  const openPreviewMenu = (event: MouseEvent<HTMLElement>) => {
    const root = previewCanvasRef.current;
    if (event.shiftKey && event.button === 2) return;
    if (!root || !(event.target instanceof Element) || onSelectedText(event.target)) return;
    const at = { x: event.clientX, y: event.clientY };
    const element = drawnElementAt(root, event.target, at);
    if (!element) return;
    event.preventDefault();
    const anchors = anchorsFromElement(element);
    const active = document.activeElement;
    const source = code;
    const path = filePath;
    void inspectMermaid(source)
      .then((result) => {
        if (latestCodeRef.current !== source) return;
        const targets = lensLayersOn ? tagTargets(result.ok ? readAstFacts(result.diagram) : null) : [];
        const target = hitTarget(root, element, targets);
        const items: LibraryMenuItem[] = [];
        if (clickTargetOnElement(source, element)) items.push({ label: "Open link", onSelect: () => followLink(element) });
        items.push({ label: "Show in code", onSelect: () => revealSourceOf(anchors) });
        if (target) {
          items.push({ label: "Inspect", onSelect: () => setInspected({ path, target, targets }) });
          if (!readOnly) items.push({ label: "Add tag", onSelect: () => setInspected({ path, target, targets, focusTag: Date.now() }) });
          linkedDocumentItems(elementTags(source, target), inspectDocs, openHref).forEach((item, index) =>
            items.push(index === 0 ? { ...item, separated: true } : item),
          );
        }
        openLibraryMenu({ title: target ? inspectorHeading(target, targets) : drawnItemName(anchors), items, at, returnFocus: active instanceof HTMLElement ? active : null });
      })
      .catch(() => undefined);
  };

  const linksToRows: DiagramLinkRow[] = linkRows.map((link) => ({
    path: link.path,
    label: link.path ? displayName(link.path) : link.target,
    broken: link.broken,
    target: link.target,
    line: link.line,
  }));
  const linkedFromRows: DiagramLinkRow[] = linkedFrom.map((link) => ({
    path: link.path,
    label: displayName(link.path),
  }));

  const setInfoOpen = (open: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (open) next.set("info", "1");
    else next.delete("info");
    setSearchParams(next, { replace: true });
  };

  const commitInfo = (patch: DiagramPatch) => {
    if (readOnly || info.malformed) return;
    const next = applyDiagramPatch(code, patch);
    if (next.ok) setCode(next.source);
  };

  const migrateInit = () => {
    if (readOnly) return;
    const next = migrateInitDirectives(code);
    if (next.ok && next.migrated) setCode(next.source);
  };
  const dataSource = useMemo(() => readDataSource(code), [code]);
  const topologyEligible = topologyOffered(dataSource?.format, Boolean(templateId));
  const hasTopology = Boolean(readTopologyPath(code));
  const openTopology = (view: "3d" | "2d") => {
    const href = `/topology/${filePath.split("/").map(encodeURIComponent).join("/")}`;
    // Keep the opener so Back to diagram can focus this tab. noopener would drop it.
    const launch = () => window.open(href, "_blank");
    if (hasTopology) {
      launch();
      return;
    }
    void api
      .createTopology(filePath, view, lockToken)
      .then(() => api.readFile(filePath))
      .then((file) => {
        adoptTopologyDisk(file, filePath);
        launch();
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : "Could not create the topology view.");
      });
  };
  const removeTopology = () => {
    void api
      .deleteTopology(filePath, lockToken)
      .then(() => api.readFile(filePath))
      .then((file) => {
        adoptTopologyDisk(file, filePath);
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : "Could not remove the topology view.");
      });
  };
  const adoptTopologyDisk = (file: { content: string; mtimeMs: number; hash: string }, diagramPath: string) => {
    const adopted = editorAfterTopologyWrite(latestCodeRef.current, file, diagramPath);
    baselineRef.current = adopted.baseline;
    conflictRef.current = false;
    setConflict(null);
    latestCodeRef.current = adopted.content;
    if (adopted.content === file.content) {
      skipNextSave.current = true;
      lastSavedRef.current = adopted.content;
      setSavedCode(adopted.content);
      setCode(adopted.content);
      setSaveState("saved");
      return;
    }
    lastSavedRef.current = file.content;
    setSavedCode(file.content);
    setCode(adopted.content);
    setSaveState("saving");
  };
  const refreshFromData = () => {
    if (readOnly || !dataSource) return;
    const emptyDiff: RefreshDiff = {
      nodes: { added: [], removed: [], changed: [] },
      edges: { added: [], removed: [], changed: [] },
    };
    void api
      .refreshGenerate({ path: filePath, diagramText: code })
      .then((result) => {
        setRefresh({
          dataPath: result.dataPath,
          diff: result.diff,
          mermaid: result.mermaid,
          warnings: result.warnings ?? [],
          error: null,
          rowErrors: [],
        });
      })
      .catch((err: unknown) => {
        setRefresh({
          dataPath: dataSource.file,
          diff: emptyDiff,
          mermaid: code,
          warnings: [],
          error: err instanceof Error ? err.message : "Could not refresh this diagram.",
          rowErrors: err instanceof ApiError ? (err.errors ?? []) : [],
        });
      });
  };
  useCommandHost({
    route: "editor",
    actions: {
      editDiagramInfo: () => setInfoOpen(true),
      applyStylePreset: readOnly
        ? undefined
        : () => {
            setInfoOpen(true);
            setPresetFocus("apply");
          },
      saveStylePreset: readOnly
        ? undefined
        : () => {
            setInfoOpen(true);
            setPresetFocus("save");
          },
      renameFile: access === "edit" ? startRename : undefined,
      createTemplate: loaded && !templateId ? openCreateTemplate : undefined,
      goHome: () => navigate(exitHref),
      linkNode: readOnly ? undefined : () => setLinkNodeOpen(true),
      refreshFromData: readOnly || !dataSource || templateId ? undefined : refreshFromData,
      openHistory: templateId ? undefined : () => setHistoryOpen(true),
      toggleAutoUpdate: () => setAutoUpdate((current) => !current),
      setTheme: (theme) => commitInfo({ theme }),
      exportAs: (format) => {
        void handleExport(format);
      },
      suggestGroups: readOnly ? undefined : () => setGroupsOpen(true),
      present:
        loaded && !conflict?.open
          ? () => {
              startPresentation(() => setPresenting(true));
            }
          : undefined,
      find: () => {
        runFind();
      },
      replace: () => {
        runReplace();
      },
      gotoLine: () => {
        runGotoLine();
      },
    },
    items: [],
    trashItems: [],
    hasPreview: Boolean(svgHtml),
    autoUpdate,
    readOnly,
    conflictOpen: Boolean(conflict?.open),
  });

  const openGenerate = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const scheduled = filePath;
    void (async () => {
      for (let attempt = 0; attempt < 50 && savingRef.current; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      if (!mountedRef.current) return;
      if (latestCodeRef.current !== lastSavedRef.current) await flushSave(scheduled);
      if (!mountedRef.current) return;
      if (latestCodeRef.current !== lastSavedRef.current) return;
      navigate("/generate");
    })();
  };

  const dirty = code !== savedCode;
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const allowLeave = useRef(false);
  /** Router state for a guarded leave. Escalate to change runbook carries its draft here. */
  const leaveState = useRef<RunbookNewState | null>(null);
  const escalateToRunbook = (runbook: RunbookDocument) => {
    setHistoryOpen(false);
    const state: RunbookNewState = { runbook, folder: parentPath(filePath), escalatedFrom: filePath };
    if (dirty) {
      leaveState.current = state;
      setLeaveHref(RUNBOOK_NEW_HREF);
      return;
    }
    navigate(RUNBOOK_NEW_HREF, { state });
  };
  useEffect(() => {
    if (dirty) document.body.dataset.unsaved = "true";
    else delete document.body.dataset.unsaved;
    return () => {
      delete document.body.dataset.unsaved;
    };
  }, [dirty]);
  useEffect(() => {
    if (!dirty) {
      setCableLeaveGuard(null);
      return;
    }
    setCableLeaveGuard((href) => setLeaveHref(href));
    const onClick = (event: globalThis.MouseEvent) => guardDirtyClick(event, setLeaveHref);
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onLeave);
    window.history.pushState({ editorGuard: true }, "");
    const onPop = () => {
      window.history.pushState({ editorGuard: true }, "");
      setLeaveHref("__back__");
    };
    window.addEventListener("popstate", onPop);
    return () => {
      setCableLeaveGuard(null);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("popstate", onPop);
      if (!allowLeave.current && window.history.state?.editorGuard) window.history.back();
    };
  }, [dirty]);
  const saveLabel = saveStatusLabel(saveState, access === "readonly");

  return (
    <div className="editor-layout">
      <div className="editor-frame">
      <header className="editor-top">
        <div className="editor-top-title">
          <Link
            to={exitHref}
            aria-label={
              templateId ? "Back to templates" : parentPath(filePath) ? "Back to folder" : "Back to dashboard"
            }
          >
            <Brand compact />
          </Link>
          {templateId ? <span className="template-editing-badge">Editing template</span> : null}
          <EditorBreadcrumb
            filePath={filePath}
            templateName={templateId ? templateTitle || templateId : null}
            renaming={renamingFile}
            renameValue={renameValue}
            onRenameValue={setRenameValue}
            onStartRename={startRename}
            onCommitRename={() => void commitRename()}
            onCancelRename={() => {
              renamingRef.current = false;
              setRenamingFile(false);
            }}
          />
          {saveLabel ? (
            <span className="status-pill" data-state={saveState === "idle" ? "readonly" : saveState} aria-live="polite">
              {saveLabel}
            </span>
          ) : null}
        </div>
        <div className="editor-top-actions">
          {presenting ? (
            <CommandsButton />
          ) : (
            <HeaderActions className="header-actions" docs="editor" backToDashboard />
          )}
          <EditorMoreMenu
            items={[
              {
                id: "info",
                label: "Diagram info",
                disabled: !loaded,
                pressed: infoOpen,
                onSelect: () => setInfoOpen(!infoOpen),
              },
              ...(dataSource && !readOnly && !templateId
                ? [
                    {
                      id: "refresh",
                      label: "Refresh from data",
                      disabled: !loaded,
                      onSelect: refreshFromData,
                    },
                  ]
                : []),
              ...(templateId
                ? []
                : [
                    {
                      id: "history",
                      label: "History",
                      disabled: !loaded,
                      onSelect: () => setHistoryOpen(true),
                    },
                  ]),
              ...(templateId
                ? []
                : [
                    {
                      id: "template",
                      label: "Create as template",
                      disabled: !loaded,
                      onSelect: openCreateTemplate,
                    },
                  ]),
              {
                id: "reference",
                label: "Syntax reference",
                href: "/reference",
                external: true,
              },
            ]}
          />
          <ExportFormatMenu
            exporters={exporters}
            enabled={hasNetwork}
            onImage={(format, transparent) => {
              void handleExport(format, transparent ?? false);
            }}
            onMermaidLabels={labelsOn && info.malformed !== true ? downloadLabeledMermaid : undefined}
            lensName={lensOutput?.name ?? null}
            useLens={exportLens && lensOutput != null}
            onUseLens={setExportLens}
            onLab={(id) => {
              void handleLabExport(id);
            }}
            onOpenGenerate={openGenerate}
          />
        </div>
      </header>

      {templateLocked && templateId ? (
        <div className="status-banner" role="status" data-testid="template-readonly" style={{ margin: "0.75rem 1rem" }}>
          <strong>This built-in template is read-only.</strong>
          <div>Use this template to copy it into a folder, or duplicate it when you want a copy you can edit.</div>
          <div className="editor-banner-actions">
            <Link className="btn btn-primary" to={`/templates?use=${encodeURIComponent(templateId)}`}>
              Use this template
            </Link>
            <button type="button" className="btn" onClick={openCreateTemplate}>
              Duplicate to edit
            </button>
          </div>
        </div>
      ) : null}
      {readError && (
        <div className="editor-banner" role="alert" data-testid="cant-read-file">
          <strong>Can't read file</strong>
          <div>{readError}</div>
          <div className="editor-banner-actions">
            <button type="button" className="btn btn-primary" onClick={() => setLoadAttempt((value) => value + 1)}>
              Retry
            </button>
          </div>
        </div>
      )}
      {loadError && (
        <div className="error-banner" style={{ margin: "0.75rem 1rem" }}>
          {loadError}
        </div>
      )}
      {exportError && (
        <div className="error-banner" style={{ margin: "0.75rem 1rem" }}>
          {exportError}
        </div>
      )}
      <ExportWarnings notice={exportNotice} onDismiss={() => setExportNotice(null)} />
      {templateNotice ? (
        <div className="editor-banner" role="status">
          <div>{templateNotice}</div>
          <div className="editor-banner-actions">
            <Link className="btn btn-primary" to="/templates">
              Open gallery
            </Link>
            <button type="button" className="btn btn-ghost" onClick={() => setTemplateNotice(null)}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}
      {templateDialog ? (
        <Modal
          title="Create as template"
          confirmLabel="Save template"
          onClose={() => setTemplateDialog(false)}
          onConfirm={() => void saveAsTemplate(false)}
        >
          <p className="dialog-note">
            This saves a copy of the diagram as it is now. The original file is not changed. The
            category is User created.
          </p>
          {templateClash ? (
            <div className="error-banner">
              {templateClash}{" "}
              <button type="button" className="btn btn-ghost" onClick={() => void saveAsTemplate(true)}>
                Replace
              </button>
            </div>
          ) : null}
          <label htmlFor="template-save-name">Name</label>
          <input id="template-save-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
          <label htmlFor="template-save-description">Description</label>
          <input
            id="template-save-description"
            value={templateDescription}
            onChange={(event) => setTemplateDescription(event.target.value)}
          />
          <label htmlFor="template-save-tags">Tags</label>
          <input
            id="template-save-tags"
            value={templateTags}
            onChange={(event) => setTemplateTags(event.target.value)}
            placeholder="network, lab"
          />
          <p className="file-name-hint">Category: User created</p>
        </Modal>
      ) : null}
      {info.malformed && (
        <div className="editor-banner" role="alert" title={settingsTitle}>
          <strong>Settings error.</strong> Autosave keeps the text in the code pane and will not
          replace the header.
        </div>
      )}
      {info.hasLegacyInit && (
        <div className="editor-banner" role="status">
          <div>
            This diagram uses a deprecated <code>%%{"{init}"}%%</code> directive. It still renders.
            Move it into front matter to keep the same theme and options in the file header.
          </div>
          <div className="editor-banner-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={migrateInit}
              disabled={readOnly || info.malformed}
            >
              Move into front matter
            </button>
          </div>
          {info.initError && <div>{info.initError}</div>}
        </div>
      )}
      {(lockNote || lockRemote) && (
        <EditorLockBanner
          note={lockNote ?? ""}
          remote={lockRemote}
          readOnly={access === "readonly"}
          dirty={dirty}
          copyNote={copyNote}
          onTakeOver={() => setTakeoverOpen(true)}
          onSaveCopy={() => void saveCopy()}
        />
      )}
      {filePath ? <SyncOpenBanner path={filePath} hidden={access !== "edit"} /> : null}
      {takeoverOpen && (
        <TakeoverDialog
          onClose={() => setTakeoverOpen(false)}
          onConfirm={() => void confirmTakeover()}
        />
      )}
      {conflict && !conflict.open && (
        <div className="editor-banner" role="status">
          <div>Autosave is paused because the file on disk is different.</div>
          <div className="editor-banner-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConflict({ ...conflict, open: true })}>
              Review both versions
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void reloadFromDisk()}>
              Reload from disk
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void overwriteDisk()}>
              Overwrite with mine
            </button>
          </div>
        </div>
      )}
      </div>

      <div
        ref={editorPanelsRef}
        className={`editor-panels${infoOpen ? " with-info" : ""}`}
        style={
          split.codeWidth != null
            ? ({ "--editor-code-width": `${split.codeWidth}px` } as CSSProperties)
            : undefined
        }
      >
        <section className="panel code-panel">
          <div className="panel-header">
            <h2>Code</h2>
            <label className="toggle">
              <input
                type="checkbox"
                checked={autoUpdate}
                onChange={(e) => setAutoUpdate(e.target.checked)}
              />
              Auto-Update
            </label>
          </div>
          <div className="code-editor-wrap">
            <MermaidCodeEditor
              value={code}
              onChange={setCode}
              readOnly={readOnly}
              diagramPaths={diagramPaths}
              sourcePath={filePath}
              onDiagnostics={setDiagnostics}
              aria-label="Mermaid source editor"
            />
          </div>
          <ProblemsPanel
            diagnostics={problems ?? []}
            pending={problems == null}
            readOnly={readOnly}
            warningsMuted={warningsMuted(code)}
            onToggleWarnings={() => toggleDiagramWarnings(code, !warningsMuted(code), setCode)}
            onSelect={(diagnostic) => {
              revealEditorRange(diagnostic.from, diagnostic.to);
            }}
            onFix={(fix) => {
              if (fix.id === "repair-links") {
                setRepairOpen(true);
                return;
              }
              const view = getEditorView();
              if (view) applyLintFix(view, fix);
            }}
          />
          {!autoUpdate && (
            <div style={{ padding: "0.75rem 1rem" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void runRender(code, previewDraw, previewFull)}
              >
                Update preview
              </button>
            </div>
          )}
        </section>

        {infoOpen && (
          <DiagramInfoPanel
            source={code}
            fileName={displayName(filePath) || "Untitled"}
            readOnly={readOnly}
            linksTo={linksToRows}
            linkedFrom={linkedFromRows}
            onOpenDiagram={(path) => openDiagram(path)}
            onChange={setCode}
            onClose={() => setInfoOpen(false)}
            presetFocus={presetFocus}
            onPresetFocusHandled={handledPresetFocus}
          />
        )}

        {split.stacked ? null : (
          <EditorDivider
            value={split.percent}
            min={split.bounds.min}
            max={split.bounds.max}
            onChange={split.onChange}
            onReset={split.onReset}
            onPointerDown={split.onPointerDown}
            onPointerMove={split.onPointerMove}
            onPointerUp={split.onPointerUp}
          />
        )}

        <section className="panel preview-panel">
          <div className="panel-header preview-header">
            <h2>Preview</h2>
            <div className={`preview-toolbar${previewSingleRow ? " is-single-row" : ""}`}>
              <AppearanceSelect
                label="Theme"
                value={initDirectiveTheme(info) ?? info.theme ?? ""}
                emptyLabel="App default"
                emptyTitle="App default (classic dark)"
                options={MERMAID_THEMES.map((theme) => [theme, themeLabel(theme)])}
                disabled={readOnly || info.malformed || !loaded}
                onChange={(theme) => commitInfo({ theme })}
              />
              <AppearanceSelect
                label="Look"
                value={info.look ?? ""}
                emptyLabel="Engine default"
                options={MERMAID_LOOKS.map((look) => [look, lookLabel(look)])}
                valueLabel={lookLabel}
                disabled={readOnly || info.malformed || !loaded}
                onChange={(look) => commitInfo({ look })}
              />
              <AppearanceSelect
                label="Layout"
                value={info.layout ?? ""}
                emptyLabel="Engine default"
                options={MERMAID_LAYOUTS.map((layout) => [layout, layoutLabel(layout)])}
                valueLabel={layoutLabel}
                disabled={readOnly || info.malformed || !loaded}
                onChange={(layout) => commitInfo({ layout })}
              />
              <span className="preview-zoom" aria-live="polite" aria-label={preview.ready ? `Zoom ${preview.pct}%` : "Zoom"}>
                {preview.ready ? `${preview.pct}%` : "—"}
              </span>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => preview.camera.reset()}
                disabled={!svgHtml}
                title="Fit diagram to view"
                aria-label="Fit diagram to view"
              >
                Fit
              </button>
              <button
                type="button"
                className="btn btn-ghost preview-present"
                onClick={() => startPresentation(() => setPresenting(true))}
                disabled={!loaded}
                aria-keyshortcuts="F5"
                aria-label="Present"
                title="Present"
              >
                <svg className="preview-present-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path d="M4.2 2.4v11.2L13.2 8 4.2 2.4z" fill="currentColor" />
                </svg>
                <span className="preview-present-label">Present</span>
              </button>
              {lensOutput ? (
                <button
                  type="button"
                  className="btn btn-ghost preview-present-lens"
                  data-testid="present-lens-button"
                  onClick={() =>
                    startPresentation(() => {
                      setPresentLens(lensOutput);
                      setPresenting(true);
                    })
                  }
                  disabled={!loaded}
                  title={`Present ${lensOutput.name}: its labels, with the rest dimmed`}
                >
                  Present this lens
                </button>
              ) : null}
              <DiagramToolsMenu
                source={code}
                path={filePath}
                readOnly={readOnly}
                loaded={loaded}
                previewRef={previewStageRef}
                svgMark={svgHtml ?? ""}
                onSuggest={() => setGroupsOpen(true)}
                onLink={() => setLinkNodeOpen(true)}
                onLinks={() => setLinksOpen(true)}
                onAddFromPlan={() => setIpPlanLinkOpen(true)}
                onAddFromCableMap={() => setDocLinkOpen("cable")}
                onAddFromCircuits={() => setDocLinkOpen("circuit")}
                onAddFromRacks={() => setDocLinkOpen("rack")}
                onWriteLabels={labelsOn ? () => void writeLabelsIntoFile() : undefined}
                writeLabelsReady={labelDocsReady}
                onSource={setCode}
                showTopology={topologyEligible}
                hasTopology={hasTopology}
                onTopology={openTopology}
                onRemoveTopology={removeTopology}
              />
            </div>
            <LayerControls
              source={code}
              path={filePath}
              readOnly={readOnly || !loaded}
              previewRef={previewStageRef}
              svgMark={svgHtml ?? ""}
            onSource={setCode}
            showToggle={false}
            plans={linkedPlanList}
            planNames={linkedNames}
            planCheck={planCheck}
            onAddFromPlan={readOnly || !loaded ? undefined : () => setIpPlanLinkOpen(true)}
            onUnlinkPlan={readOnly || !loaded ? undefined : (planPath) => void requestUnlink(planPath)}
            unlinkReady={unlinkReady}
            linkedDocs={docLines}
            lens={lens}
            onLens={setLens}
            onViewChange={() => setViewTick((tick) => tick + 1)}
            onWriteLabels={labelsOn && !readOnly && loaded ? () => void writeLabelsIntoFile() : undefined}
            writeLabelsReady={labelDocsReady}
          />
          </div>
          <DrillTrail
            trail={trail}
            onBack={() => {
              const next = drillIndex(trail, trail.index - 1);
              const crumb = next.crumbs[next.index];
              if (crumb) navigate(`/edit/${crumb.path}`, { state: { drill: next } });
            }}
            onForward={() => {
              const next = drillIndex(trail, trail.index + 1);
              const crumb = next.crumbs[next.index];
              if (crumb) navigate(`/edit/${crumb.path}`, { state: { drill: next } });
            }}
            onSelect={(index) => {
              const next = drillIndex(trail, index);
              const crumb = next.crumbs[next.index];
              if (crumb) navigate(`/edit/${crumb.path}`, { state: { drill: next } });
            }}
          />
          {linkMessage?.path === filePath ? (
            <p className="dialog-note link-note" role="status">
              {linkMessage.text}
            </p>
          ) : null}
          {nodeQuery !== null ? (
            <NodeFindBar
              query={nodeQuery}
              onQuery={(value) => {
                setNodeQuery(value);
                setNodeIndex(0);
              }}
              index={Math.min(nodeIndex, Math.max(0, nodeMatches.length - 1))}
              count={nodeMatches.length}
              onStep={(delta) => setNodeIndex((current) => stepMatch(current, delta, nodeMatches.length))}
              onClose={() => setNodeQuery(null)}
            />
          ) : null}
          <div
            className={`preview-stage${previewStale ? " is-stale" : ""}${previewGestures.panning ? " is-panning" : ""}`}
            style={previewSurface}
            ref={previewStageRef}
            onPointerDown={previewGestures.onPointerDown}
            onPointerMove={previewGestures.onPointerMove}
            onPointerUp={previewGestures.onPointerUp}
            onPointerCancel={previewGestures.onPointerCancel}
            onClick={followPreviewClick}
            onContextMenu={openPreviewMenu}
          >
            {renderOverlay ? <RenderProgress text={renderOverlay} onCancel={cancelRender} /> : null}
            {svgHtml ? (
              <div
                ref={previewCanvasRef}
                className="preview-canvas"
                style={preview.canvasStyle}
                dangerouslySetInnerHTML={{ __html: svgHtml }}
              />
            ) : null}
            {inspection && svgHtml ? (
              <InspectorPanel
                key={inspection.target.ref}
                target={inspection.target}
                targets={inspection.targets}
                source={code}
                readOnly={readOnly || !loaded}
                documents={inspectDocs}
                addFrom={[
                  { key: "plan", label: "Add from IP plan", onSelect: () => setIpPlanLinkOpen(true) },
                  { key: "cable", label: "Add from cable map", onSelect: () => setDocLinkOpen("cable") },
                  { key: "circuit", label: "Add from circuit inventory", onSelect: () => setDocLinkOpen("circuit") },
                  { key: "rack", label: "Add from rack elevation", onSelect: () => setDocLinkOpen("rack") },
                ]}
                onSource={setCode}
                onShowInCode={showInspectedInCode}
                onClose={closeInspector}
                focusTag={inspection.focusTag}
              />
            ) : null}
            {cancelledPreviewNotice(Boolean(svgHtml), renderError) ? (
              <div className="preview-cancel-banner" role="status">
                {cancelledPreviewNotice(Boolean(svgHtml), renderError)}
              </div>
            ) : null}
            {previewStale && svgHtml && renderError !== RENDER_CANCELLED_MESSAGE ? (
              <div className="preview-stale-banner" role="status" title={settingsTitle || undefined}>
                <strong>Out of date.</strong> The last diagram that rendered is still shown.{" "}
                {info.malformed ? "Settings error" : shortRenderError(renderError)}
              </div>
            ) : null}
            {!svgHtml && (renderError || info.malformed) ? (
              <div className="preview-error" role="alert" title={settingsTitle || undefined}>
                {info.malformed ? "Settings error" : shortRenderError(renderError)}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {conflict?.open && (
        <ConflictDialog
          mine={conflict.mine}
          disk={conflict.disk}
          onKeep={() => setConflict({ ...conflict, open: false })}
          onReload={() => void reloadFromDisk()}
          onOverwrite={() => void overwriteDisk()}
        />
      )}
      {presenting && loaded ? (
        <PresentationView
          source={code}
          path={filePath}
          lens={presentLens}
          onExit={() => {
            setPresenting(false);
            setPresentLens(null);
          }}
          onRenderCancelled={() => {
            setPresenting(false);
            setPresentLens(null);
            setRenderError(RENDER_CANCELLED_MESSAGE);
          }}
        />
      ) : null}
      {groupsOpen ? (
        <SuggestGroupsDialog
          source={code}
          onClose={() => setGroupsOpen(false)}
          onAccept={(next) => {
            setCode(next);
            setGroupsOpen(false);
          }}
        />
      ) : null}
      {linksOpen ? (
        <LinksPanel
          currentPath={filePath}
          knownPaths={diagramPaths ?? null}
          linksTo={linksToRows}
          linkedFrom={linkedFromRows}
          onOpenDiagram={(path) => openDiagram(path)}
          onClose={() => setLinksOpen(false)}
        />
      ) : null}
      {linkUpdate ? (
        <AffectedLinksDialog
          title="Update diagram links?"
          intro="These diagrams in this library have click links that point here. Renaming updates those links. A diagram that is open in an editor is left unchanged and named afterward."
          files={linkUpdate.files}
          confirmLabel="Rename and update links"
          onClose={() => setLinkUpdate(null)}
          onConfirm={() => {
            const pending = linkUpdate;
            setLinkUpdate(null);
            void (async () => {
              const token = lockTokenRef.current;
              const sessionId = editorSessionId();
              const result = await api.rename(pending.from, pending.to, true, { lockToken: token, sessionId });
              renameCarry.current = { path: result.path, code: latestCodeRef.current };
              handoffStoredLock(pending.from, result.path, token, sessionId);
              const store = localStorage;
              writeRecent(store, rewriteRecent(readRecent(store), pending.from, result.path, false));
              const skipped = result.skippedLocked?.length
                ? ` Left links unchanged in ${result.skippedLocked.join(", ")} because that diagram is open in an editor.`
                : "";
              if (skipped) setLinkMessage({ path: result.path, text: skipped.trim() });
              navigate(`/edit/${result.path}`, { replace: true });
            })().catch((err: unknown) => {
              setLoadError(err instanceof Error ? err.message : "Could not rename the file");
            });
          }}
        />
      ) : null}
      {ipPlanLinkOpen ? (
        <IpPlanLinkDialog
          source={code}
          nodeId={nodeIdAtCursor(code)}
          linkedPlans={linkedPlanPaths}
          onUnlink={
            readOnly || !unlinkReady
              ? undefined
              : (planPath) => {
                  setIpPlanLinkOpen(false);
                  void requestUnlink(planPath);
                }
          }
          onClose={() => setIpPlanLinkOpen(false)}
          onApply={(next) => {
            setCode(next);
            setIpPlanLinkOpen(false);
            setIpPlanReload((current) => current + 1);
          }}
        />
      ) : null}
      {docLinkOpen ? (
        <LinkedDocDialog
          kind={docLinkOpen}
          source={code}
          linked={info[LINKED_KINDS[docLinkOpen].listKey]}
          onUnlink={
            readOnly || !docUnlinkReady(docLinkOpen)
              ? undefined
              : (docPath) => {
                  const kind = docLinkOpen;
                  setDocLinkOpen(null);
                  void requestDocUnlink(kind, docPath);
                }
          }
          onClose={() => setDocLinkOpen(null)}
          onApply={(next) => {
            setCode(next);
            setDocLinkOpen(null);
            setDocReload((current) => current + 1);
          }}
        />
      ) : null}
      {linkNodeOpen ? (
        <LinkNodeDialog
          nodeId={nodeIdAtCursor(code)}
          paths={diagramPaths ?? []}
          currentPath={filePath}
          onClose={() => setLinkNodeOpen(false)}
          onConfirm={(nodeId, diagramPath) => {
            const title = displayName(diagramPath);
            setCode(insertDiagramLink(code, nodeId, diagramPath, `Open ${title}`, filePath));
            setLinkNodeOpen(false);
          }}
        />
      ) : null}
      {refresh ? (
        <RefreshDiffDialog
          dataPath={refresh.dataPath}
          diff={refresh.diff}
          warnings={refresh.warnings}
          error={refresh.error}
          rowErrors={refresh.rowErrors}
          onClose={() => setRefresh(null)}
          onApply={() => {
            setCode(refresh.mermaid);
            setRefresh(null);
          }}
        />
      ) : null}
      {repairOpen ? (
        <RepairLinksDialog
          lockToken={lockToken}
          onClose={() => setRepairOpen(false)}
          onApplied={(saved) => {
            setRepairOpen(false);
            if (saved.includes(filePath)) void reloadFromDisk();
          }}
        />
      ) : null}
      {leaveHref ? (
        <ConfirmDialog
          title="Leave this diagram?"
          message="This diagram has unsaved edits. Leave without saving them?"
          confirmLabel="Leave"
          danger
          onConfirm={() => {
            const href = leaveHref;
            const state = leaveState.current;
            leaveState.current = null;
            setLeaveHref(null);
            allowLeave.current = true;
            if (href === "__back__") {
              window.setTimeout(() => window.history.go(-2), 0);
              return;
            }
            navigate(href, state ? { state } : undefined);
          }}
          onCancel={() => {
            leaveState.current = null;
            setLeaveHref(null);
          }}
        />
      ) : null}
      {historyOpen && (
        <HistoryDialog
          path={filePath}
          lockToken={lockToken}
          canRestore={access === "edit"}
          onClose={() => setHistoryOpen(false)}
          onEscalate={templateId ? undefined : escalateToRunbook}
          onRestored={(file) => {
            skipNextSave.current = true;
            lastSavedRef.current = file.content;
            setSavedCode(file.content);
            latestCodeRef.current = file.content;
            baselineRef.current = { mtimeMs: file.mtimeMs, hash: file.hash };
            setCode(file.content);
            setSaveState("saved");
          }}
        />
      )}
    </div>
  );
}

function nodeIdAtCursor(source: string): string {
  const view = getEditorView();
  const offset = view?.state.selection.main.head ?? source.length;
  const start = source.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  const endBreak = source.indexOf("\n", offset);
  const line = source.slice(start, endBreak < 0 ? source.length : endBreak);
  return extractNodeIds(line)[0] ?? extractNodeIds(source)[0] ?? "";
}

function diagramPathsIn(nodes: TreeNode[]): string[] {
  const paths: string[] = [];
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      if (node.type === "file") paths.push(node.path);
      else if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return paths;
}

function revealEditorRange(from: number, to: number): void {
  const view = getEditorView();
  if (!view) return;
  view.focus();
  view.dispatch({
    selection: { anchor: from, head: Math.max(to, from) },
    scrollIntoView: true,
  });
}

function shortRenderError(message: string | null): string {
  if (!message) return "The diagram could not be updated.";
  const line =
    message
      .split("\n")
      .map((item) => item.trim())
      .find((item) => item && !/^[-^]+$/.test(item)) ?? message;
  if (/^Parse error on line/i.test(line)) {
    return "Mermaid could not read the diagram. The problems list marks the line.";
  }
  return line.length > 180 ? `${line.slice(0, 177)}…` : line;
}

function AppearanceSelect({
  label,
  value,
  emptyLabel,
  options,
  disabled,
  onChange,
  valueLabel = (text: string) => text,
  emptyTitle,
}: {
  label: string;
  value: string;
  emptyLabel: string;
  /** Longer name for the empty choice, shown as the menu's tooltip. */
  emptyTitle?: string;
  options: [string, string][];
  disabled: boolean;
  onChange: (value: string | null) => void;
  /** Name for a value the file holds that is not one of the options, such as a Mermaid 12 `neo` look. */
  valueLabel?: (value: string) => string;
}) {
  const known = new Set(options.map(([option]) => option));
  const labels = [emptyLabel, ...options.map(([, text]) => text)];
  if (value && !known.has(value)) labels.push(valueLabel(value));
  const longest = labels.reduce((max, text) => Math.max(max, text.length), 1);
  const current = !value
    ? (emptyTitle ?? emptyLabel)
    : (options.find(([option]) => option === value)?.[1] ?? valueLabel(value));
  return (
    <label>
      {label}{" "}
      <select
        className="preview-appearance-select"
        aria-label={label}
        title={`${label}: ${current}`}
        value={value}
        disabled={disabled}
        style={{ width: `calc(${longest}ch + 1.75rem)` }}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="" title={emptyTitle}>
          {emptyLabel}
        </option>
        {value && !known.has(value) ? <option value={value}>{valueLabel(value)}</option> : null}
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
