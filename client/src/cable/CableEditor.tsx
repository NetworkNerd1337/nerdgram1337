import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { PrintSheet } from "../components/PrintSheet";
import { currentFullscreen, requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useOpenImpact } from "../hooks/useOpenImpact";
import { useEscalateToRunbook } from "../hooks/useEscalateToRunbook";
import { ApiError, api } from "../api";
import { Brand } from "../components/Brand";
import { EditorBreadcrumb } from "../components/EditorBreadcrumb";
import { EditorMoreMenu } from "../components/EditorMoreMenu";
import { HeaderActions } from "../components/HeaderActions";

const HistoryDialog = lazy(() => import("../components/HistoryDialog").then((mod) => ({ default: mod.HistoryDialog })));
import { EditorLockBanner, TakeoverDialog } from "../components/EditorLockBanner";
import { SyncOpenBanner } from "../components/SyncOpenBanner";
import { TagCombobox } from "../components/TagCombobox";
import { FolderPicker } from "../components/FolderPicker";
import type { TreeNode } from "../types";
import { useAppearance } from "../hooks/useAppearance";
import { CableExportMenu, type CableExportId } from "./CableExportMenu";
import { bookmarkPaths, normalizeBookmarks } from "../lib/bookmarks";
import { cableRenameMessage } from "../lib/cableLibrary";
import { cableMapEditHref, cableMapFileName } from "../lib/cablePaths";
import {
  cancelScheduledLockRelease,
  clearStoredLock,
  consumeLockHandoff,
  editorSessionId,
  handoffStoredLock,
  readStoredLock,
  scheduleLockRelease,
  writeStoredLock,
} from "../lib/editorSession";
import { setCableLeaveFlush } from "../lib/cableLeave";
import { lockStatusNote, releaseEditorLock, stillHeldNote } from "../lib/editorLock";
import { isFormField, keyEventFrom, presentationAction } from "../lib/presentationKeys";
import { touchRecent, readRecent, rewriteRecent, writeRecent } from "../lib/recent";
import { addRun, updateRun } from "../../../server/src/cableMap/grid.ts";
import { emptyCableMap, normalizeDocument, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { useCommandHost } from "../components/commandPaletteContext";
import { Modal } from "../components/Modal";
import { LinkedIdRetagDialog } from "../components/LinkedIdRetagDialog";
import { CableNeighborCheck } from "./CableNeighborCheck";
import { LinkedIdWhereUsed } from "../components/LinkedIdWhereUsed";
import { useHeldEdit } from "../hooks/useHeldEdit";
import { useLinkedIdUsage } from "../hooks/useLinkedIdUsage";
import { cableIdRows, changedId, pickedRetags, retagSummary, usedIdChanges, type UsedIdChange } from "../lib/linkedIdChanges";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle, presentTitle } from "../lib/pageTitle";
import { cableEditorCommands, type CableViewId } from "../lib/cableCommands";
import { withLinkUpdate } from "../lib/linkPrompts";
import { registerCommands } from "../lib/commands";
import { displayName, parentPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import { readFailureMessage } from "../lib/readError";
import { saveStatusLabel } from "../lib/saveStatus";
import { CABLE_AUTOSAVE_MS, CABLE_AUTOSAVE_PAUSED, cableSaveShouldRetry } from "./autosave";
import { CONNECTION_MERMAID_LIMIT, connectionFastSvg, connectionMermaid, hierarchySvg, rackLayout, traceSvg } from "../../../server/src/cableMap/views.ts";
import { sanitizeSvg } from "./sanitizeSvg";
import { renderForExport } from "../lib/mermaidRender";
import { liveMapSvg } from "../lib/markmapEngine";
import { CableGrid } from "./CableGrid";
import { CablePresent } from "./CablePresent";
import { ConnectionView, HierarchyView, RackView, TraceView } from "./CableViews";
import { viewTitle } from "./titles";
import { downloadBlob, downloadCableJson, downloadLabelCsv, downloadScheduleCsv, downloadSchedulePdf, downloadText, gridSvg, inlineExportColors, labelsAsSvgText, omitPageBackground, rackSvg, rasterFileName, svgToPngPages } from "./download";
import { downloadCableShareDocument } from "../lib/shareCable";
import { FiberStrandsView } from "./FiberStrandsView";
import { useCircuitDirectory } from "../hooks/useCircuitDirectory";
import { useOpenHref } from "../hooks/useOpenHref";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import type { LibraryMenuItem } from "../lib/libraryMenu";
import { circuitKey } from "../../../server/src/strandCircuits.ts";
import { IpPlanRackLinksDialog, useLinkedRacks } from "../ipplans/IpPlanRackLinks";
import { cableRackWarnings } from "../../../server/src/cableMap/rackCheck.ts";
import { CABLE_RACK_LINKS_NOTE, withRackLinks } from "../lib/cableRackLinks";
import { FiberSplicesView } from "./FiberSplicesView";
import { activeFiberCable, activeSplicePoint } from "./fiberScreen";
import { downloadFiberCsv, downloadFiberPdf, downloadFiberRaster, downloadFiberSvg, fiberExportSvg, fiberPrintSections, type FiberKind } from "./fiberDownload";
import { svgWithPixelSize } from "./svgSize";

type ViewId = CableViewId;

const VIEW_IDS: readonly ViewId[] = ["grid", "connection", "trace", "racks", "hierarchy", "strands", "splices"];

function fiberKind(view: ViewId): FiberKind | null {
  return view === "strands" || view === "splices" ? view : null;
}
type PendingCell = { runId: string; column: string; value: string };

const NO_RACK_LINKS: readonly string[] = [];

function documentWithPending(current: CableMapDocument | null, pending: PendingCell | null): CableMapDocument | null {
  if (!current || !pending) return current;
  return updateRun(current, pending.runId, pending.column, pending.value);
}

function documentIsUnsaved(current: CableMapDocument | null, pending: PendingCell | null, saved: string): boolean {
  const effective = documentWithPending(current, pending);
  return effective != null && saved !== "" && JSON.stringify(effective) !== saved;
}

export function CableEditor({
  filePath,
  draft,
  templateId = "",
  bookmarked = false,
  exitHref = "/tools/cables",
  onSaved,
  onDirty,
  tree = [],
}: {
  filePath: string;
  draft: CableMapDocument | null;
  /** A saved cable template. Save writes the template, not a library file. */
  templateId?: string;
  /** This file is in the library bookmarks. The More menu uses the same words as a card. */
  bookmarked?: boolean;
  exitHref?: string;
  onSaved: () => void;
  onDirty?: (dirty: boolean) => void;
  /** Workspace tree, used by the Mermaid export dialog to pick a destination folder. */
  tree?: TreeNode[];
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { resolved } = useAppearance();
  const [doc, setDoc] = useState<CableMapDocument | null>(filePath ? null : draft ?? emptyCableMap("Cable map"));
  const [savedJson, setSavedJson] = useState(() => (filePath ? "" : JSON.stringify(draft ?? emptyCableMap("Cable map"))));
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState("");
  /** Open in cable map from a circuit inventory names a fiber cable: open on its strands. */
  const [fiberFromNav] = useState(() => {
    const state = location.state as { fiberCable?: unknown } | null;
    // A library search hit links with ?fiber=, so the link still works when it is copied.
    return typeof state?.fiberCable === "string" ? state.fiberCable : (searchParams.get("fiber") ?? "");
  });
  /** Open in cable map from a circuit's physical path names a Cable ID: open the schedule filtered to it. */
  const [cableFromNav, setCableFromNav] = useState(() => {
    const state = location.state as { cableRun?: unknown } | null;
    return typeof state?.cableRun === "string" ? state.cableRun : (searchParams.get("cable") ?? "");
  });
  const [splicePoint, setSplicePoint] = useState(() => searchParams.get("splice") ?? "");
  const [view, setView] = useState<ViewId>(fiberFromNav ? "strands" : splicePoint ? "splices" : "grid");
  const [presenting, setPresenting] = useState(() => searchParams.get("present") === "1");
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [renamingFile, setRenamingFile] = useState(false);
  const [templateDialog, setTemplateDialog] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [templateTags, setTemplateTags] = useState("");
  const [templateClash, setTemplateClash] = useState("");
  const [templateError, setTemplateError] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const renamingRef = useRef(false);
  const savedFromNav = (() => {
    const state = location.state as { savedNotice?: string } | null;
    return typeof state?.savedNotice === "string" ? state.savedNotice : "";
  })();
  const [notice, setNotice] = useState(savedFromNav);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [bookmarkLive, setBookmarkLive] = useState<{ path: string; on: boolean } | null>(null);
  const bookmarkOn = bookmarkLive?.path === path ? bookmarkLive.on : bookmarked;
  const bookmarkTicket = useRef(0);
  useEffect(() => {
    if (!savedFromNav) return;
    navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null });
  }, [savedFromNav, location.hash, location.pathname, location.search, navigate]);
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const openImpact = useOpenImpact(templateId ? null : path, setError);
  const escalateToRunbook = useEscalateToRunbook(path, (message) => {
    setHistoryOpen(false);
    setError(message);
  });
  const [historyToken, setHistoryToken] = useState<string | null>(null);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [conflict, setConflict] = useState("");
  const [nameClash, setNameClash] = useState("");
  const [copyName, setCopyName] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [traceQuery, setTraceQuery] = useState(() => draft?.runs[0]?.label ?? "");
  const [fiberCable, setFiberCable] = useState(fiberFromNav);
  /** A search result for this same map, followed while it is open, moves to the match. */
  const [seenLink, setSeenLink] = useState(location.key);
  const [gridKey, setGridKey] = useState(0);
  if (seenLink !== location.key) {
    setSeenLink(location.key);
    const cable = searchParams.get("cable");
    const fiber = searchParams.get("fiber");
    const splice = searchParams.get("splice");
    if (cable) {
      setCableFromNav(cable);
      setGridKey(gridKey + 1);
      setView("grid");
    } else if (fiber) {
      setFiberCable(fiber);
      setView("strands");
    } else if (splice) {
      setSplicePoint(splice);
      setView("splices");
    }
  }
  const circuitDirectory = useCircuitDirectory(view === "strands" || view === "grid" || view === "racks");
  const openHref = useOpenHref();
  /** Choosing a view shows all of it. A filter from a link or a port's menu does not come back with the schedule. */
  const showView = (next: ViewId) => {
    setCableFromNav("");
    setView(next);
  };
  /** The menu of a port in the Rack and panel view, for the cable on it. */
  const portMenu = (runId: string): LibraryMenuItem[] => {
    const run = doc?.runs.find((item) => item.id === runId);
    if (!run) return [];
    const home = run.circuit ? circuitDirectory?.ids.get(circuitKey(run.circuit)) : undefined;
    return [
      {
        label: "Show in schedule",
        onSelect: () => {
          setCableFromNav(run.label);
          setView("grid");
        },
      },
      {
        label: "Trace",
        onSelect: () => {
          setTraceQuery(run.label);
          setView("trace");
        },
      },
      ...(openImpact ? [{ label: "Impact", onSelect: () => openImpact("cable", runId) }] : []),
      ...(home ? [{ label: "Open in circuit inventory", onSelect: () => openHref(circuitInventoryEditHref(home.path)) }] : []),
    ];
  };
  const [rackLinksOpen, setRackLinksOpen] = useState(false);
  const linkedRacks = useLinkedRacks(doc?.rackElevations ?? NO_RACK_LINKS);
  const rackWarnings = useMemo(() => {
    if (!doc || !linkedRacks.racks) return [];
    const missing = linkedRacks.missing.map((item) => ({ runId: "", message: `Linked rack elevation ${item} could not be read.` }));
    return [...missing, ...cableRackWarnings(doc, linkedRacks.racks)];
  }, [doc, linkedRacks]);
  const [printing, setPrinting] = useState(false);
  const endPrint = useCallback(() => setPrinting(false), []);
  /** The fiber cable or splice point the open fiber tab shows, so an export draws the same one. */
  const fiberTarget = (current: CableMapDocument, kind: FiberKind) =>
    kind === "strands" ? activeFiberCable(current, fiberCable) : activeSplicePoint(current, splicePoint);
  const [presence, setPresence] = useState<{ path: string; message: string } | null>(null);
  const presenceText = presence?.path === path ? presence.message : "";
  const [readOnly, setReadOnly] = useState(false);
  const [lockHeld, setLockHeld] = useState(false);
  const [lockRun, setLockRun] = useState(0);
  const [exportDialog, setExportDialog] = useState(false);
  const [exportFolder, setExportFolder] = useState("");
  const [exportName, setExportName] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportedDiagram, setExportedDiagram] = useState<{
    folder: string;
    name: string;
    path: string;
  } | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error" | "paused">("idle");
  const lockTokenRef = useRef<string | null>(null);
  const docRef = useRef(doc);
  const savedJsonRef = useRef(savedJson);
  const pathRef = useRef(path);
  const hashRef = useRef(hash);
  const readOnlyRef = useRef(readOnly);
  const lockHeldRef = useRef(lockHeld);
  const conflictRef = useRef(conflict);
  const savingRef = useRef(false);
  const retryRef = useRef(0);
  const pendingCell = useRef<PendingCell | null>(null);
  const [pendingEdit, setPendingEdit] = useState<PendingCell | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const flushTail = useRef(Promise.resolve());
  const linkedUse = useLinkedIdUsage("cable", templateId ? "" : path);
  const refreshUsage = linkedUse.refresh;
  const usageRef = linkedUse.usageRef;
  const applyEditRef = useRef<(proposed: CableMapDocument) => void>(() => undefined);
  /** This page has its edit lock, or an answer that it cannot. An ID change saved before then would be skipped. */
  const lockSettled = !path || lockHeld || readOnly || presence !== null;
  const { mustWait, hold, dialog: heldDialog } = useHeldEdit(linkedUse.settled && lockSettled, () => {
    pendingCell.current = null;
    setPendingEdit(null);
  });
  const [usageOpen, setUsageOpen] = useState(false);
  const [neighborsOpen, setNeighborsOpen] = useState(false);
  const [usedPrompt, setUsedPrompt] = useState<{ next: CableMapDocument; changes: UsedIdChange[] } | null>(null);
  const [retagNotice, setRetagNotice] = useState("");

  useEffect(() => {
    if (presenting || searchParams.get("present") !== "1") return;
    const next = new URLSearchParams(searchParams);
    next.delete("present");
    setSearchParams(next, { replace: true });
  }, [presenting, searchParams, setSearchParams]);

  useEffect(() => {
    if (!doc || historyOpen || conflict || nameClash || takeoverOpen) return;
    const onKey = (event: KeyboardEvent) => {
      const action = presentationAction(keyEventFrom(event), {
        presenting,
        available: true,
        formField: isFormField(event.target),
        codeEditor: false,
        atFit: true,
      });
      if (action.type !== "start" && action.type !== "suppress") return;
      event.preventDefault();
      event.stopPropagation();
      if (action.type === "start") setPresenting(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [conflict, doc, historyOpen, nameClash, presenting, takeoverOpen]);

  useEffect(() => {
    if (!presenting) return;
    document.body.dataset.presenting = "true";
    const root = document.getElementById("presentation-root");
    let engaged = false;
    if (root) {
      void requestElementFullscreen(root).then((ok) => {
        engaged = ok;
      });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPresenting(false);
    };
    const onFullscreen = () => {
      const active = root && root.isConnected && currentFullscreen() === root;
      if (active) {
        engaged = true;
        return;
      }
      if (engaged) setPresenting(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("webkitfullscreenchange", onFullscreen);
    return () => {
      engaged = false;
      delete document.body.dataset.presenting;
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("webkitfullscreenchange", onFullscreen);
      if (currentFullscreen()) void document.exitFullscreen?.();
    };
  }, [presenting]);

  const dirty = documentIsUnsaved(doc, pendingEdit, savedJson);
  const noteCell = useCallback((runId: string, column: string, value: string, committed: string) => {
    const current = pendingCell.current;
    const next =
      value === committed
        ? current?.runId === runId && current.column === column
          ? null
          : current
        : { runId, column, value };
    const kept = documentIsUnsaved(docRef.current, next, savedJsonRef.current) ? next : null;
    pendingCell.current = kept;
    setPendingEdit(kept);
  }, []);

  /**
   * Edits from the schedule and the fiber tabs come through here. A Cable ID
   * that diagrams use asks whether to update those diagrams first.
   */
  const applyEdit = useCallback(
    (proposed: CableMapDocument) => {
      const before = docRef.current;
      if (!before || readOnlyRef.current) return;
      const changed = changedId(cableIdRows(before), cableIdRows(proposed));
      if (mustWait(changed !== "")) {
        hold(changed, () => applyEditRef.current(proposed));
        return;
      }
      const changes = usedIdChanges(cableIdRows(before), cableIdRows(proposed), usageRef.current);
      if (changes.length > 0) {
        setUsedPrompt({ next: proposed, changes });
        return;
      }
      docRef.current = proposed;
      setDoc(proposed);
    },
    [hold, mustWait, usageRef],
  );
  useEffect(() => {
    applyEditRef.current = applyEdit;
  }, [applyEdit]);

  const docBytes = doc ? new TextEncoder().encode(JSON.stringify(doc)).length : 0;

  useEffect(() => {
    onDirty?.(dirty);
    if (dirty) document.body.dataset.unsaved = "true";
    else delete document.body.dataset.unsaved;
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!documentIsUnsaved(docRef.current, pendingCell.current, savedJsonRef.current)) return;
      void flushRef.current();
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      delete document.body.dataset.unsaved;
    };
  }, [dirty, onDirty]);

  useEffect(() => {
    if (!filePath) return;
    let dead = false;
    void api.readCableMap(filePath).then(
      (loaded) => {
        if (dead) return;
        setDoc(loaded.document);
        setSavedJson(JSON.stringify(loaded.document));
        setHash(loaded.hash);
        setPath(loaded.path);
        setSaveState("idle");
        setError("");
        setReadError("");
        setTraceQuery(loaded.document.runs[0]?.label ?? "");
        const store = localStorage;
        writeRecent(store, touchRecent(readRecent(store), loaded.path));
      },
      (err: unknown) => {
        if (dead) return;
        const fallback = err instanceof Error ? err.message : "The file could not be read";
        setReadError(readFailureMessage(filePath, err) ?? `Couldn't read \`${filePath}\`. ${fallback.replace(/\.$/, "")}.`);
        setDoc(null);
      },
    ).finally(() => {
      if (!dead) setBusy(false);
    });
    return () => {
      dead = true;
    };
  }, [filePath, reloadKey]);

  useEffect(() => {
    if (!path) return;
    cancelScheduledLockRelease(path);
    let dead = false;
    let token = "";
    let timer = 0;
    const sessionId = editorSessionId();
    const release = (held: string) => {
      if (lockTokenRef.current === held) lockTokenRef.current = null;
      releaseEditorLock(path, held);
    };
    const stored = readStoredLock(path);
    const pending =
      stored && stored.sessionId === sessionId
        ? api.heartbeatLock(path, stored.token).catch(() => null)
        : Promise.resolve(null);
    void pending.then((held) => (held?.token ? held : api.acquireLock(path, sessionId))).then(
      (lock) => {
        if (dead) {
          const current = readStoredLock(path);
          if (current?.token !== lock.token) releaseEditorLock(path, lock.token);
          return;
        }
        token = lock.token;
        lockTokenRef.current = lock.token;
        writeStoredLock(path, { token: lock.token, sessionId: lock.sessionId || sessionId });
        setLockHeld(true);
        setReadOnly(false);
        setPresence(null);
        const every = lock.heartbeatEveryMs > 0 ? lock.heartbeatEveryMs : 15_000;
        timer = window.setInterval(() => {
          void api.heartbeatLock(path, token).then(
            () => {
              if (!dead) setPresence(null);
            },
            (err: unknown) => {
              if (dead) return;
              const lost = err instanceof ApiError && (err.status === 423 || err.code === "locked");
              if (!lost) return;
              window.clearInterval(timer);
              lockTokenRef.current = null;
              setLockHeld(false);
              setReadOnly(true);
              setSaveState("error");
              setPresence({ path, message: lockStatusNote("cable map", err instanceof ApiError ? err : {}) });
            },
          );
        }, every);
      },
      (err: unknown) => {
        if (dead) return;
        lockTokenRef.current = null;
        setLockHeld(false);
        const message = lockStatusNote("cable map", err instanceof ApiError ? err : { message: err instanceof Error ? err.message : "" });
        setPresence({ path, message });
        if (err instanceof ApiError && err.status === 423) setReadOnly(true);
      },
    );
    const onHide = () => {
      void flushRef.current();
      const held = token || lockTokenRef.current;
      if (!held) return;
      // The next page would otherwise heartbeat a token this window already released.
      clearStoredLock(path);
      release(held);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      dead = true;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
      const held = token || lockTokenRef.current;
      if (!held) return;
      scheduleLockRelease(path, () => {
        if (consumeLockHandoff(path, held)) return;
        if (readStoredLock(path)?.token === held) clearStoredLock(path);
        if (lockTokenRef.current === held) lockTokenRef.current = null;
        release(held);
      });
    };
  }, [path, lockRun]);

  const keepMineAndReload = async () => {
    if (!doc || !path) return;
    setBusy(true);
    setError("");
    const copy = { ...doc, name: copyDisplayName(doc.name || "Cable map") };
    const target = copyName || cableMapFileName(`${doc.name} copy`);
    try {
      const saved = await api.writeCableMap(target, copy, { lockToken: target === path ? lockTokenRef.current : null });
      setNotice(`Saved your edits as ${saved.path}. Reloaded the other copy.`);
      setConflict("");
      setReloadKey((value) => value + 1);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || cableMapFileName(`${doc.name} 2`));
      } else setError(err instanceof Error ? err.message : "Could not keep a copy of your edits.");
    } finally {
      setBusy(false);
    }
  };

  const save = useCallback(async (mode: "write" | "overwrite" | "copy" = "write", copyPath = "") => {
    if (!doc) return;
    setBusy(true);
    setError("");
    const document = {
      ...doc,
      name: mode === "copy" ? copyDisplayName(doc.name || "Cable map") : doc.name || "Cable map",
    };
    if (templateId && mode === "write") {
      try {
        await api.updateCableTemplate(templateId, { name: document.name, tags: document.tags, document });
        setDoc(document);
        setSavedJson(JSON.stringify(document));
        setSaveState("saved");
        setNotice("Saved the template.");
        onSaved();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save that template.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const target = mode === "copy" ? copyPath || copyName || cableMapFileName(`${doc.name} copy`) : path || cableMapFileName(doc.name);
    try {
      const saved = await api.writeCableMap(target, document, {
        ...(mode === "overwrite" ? { force: true } : path && mode === "write" ? { expectedHash: hash ?? undefined } : {}),
        lockToken: target === path ? lockTokenRef.current : null,
      });
      setDoc(document);
      setHash(saved.hash);
      setPath(saved.path);
      setSavedJson(JSON.stringify(document));
      setSaveState("saved");
      const savedNotice = mode === "overwrite" ? `Saved ${saved.path}. The previous copy is in Trash.` : path ? "" : `Saved ${saved.path}`;
      setNotice(savedNotice);
      setConflict("");
      setNameClash("");
      onSaved();
      if (saved.path === path) refreshUsage(saved.path);
      if (!filePath || filePath !== saved.path) {
        navigate(`/tools/cables/edit/${saved.path}`, { replace: true, state: { savedNotice } });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || cableMapFileName(`${doc.name} 2`));
      } else if (err instanceof ApiError && err.status === 409) {
        setConflict(CABLE_AUTOSAVE_PAUSED);
        setCopyName(cableMapFileName(`${doc.name} copy`));
        setSaveState("paused");
      } else if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setLockHeld(false);
        lockTokenRef.current = null;
        setConflict("");
        setPresence({ path, message: lockStatusNote("cable map", err) });
        setSaveState("error");
      } else setError(err instanceof Error ? err.message : "Could not save that cable map.");
    } finally {
      setBusy(false);
    }
  }, [copyName, doc, filePath, hash, navigate, onSaved, path, refreshUsage, templateId]);

  const flushAutosave = useCallback(() => {
    const run = flushTail.current.catch(() => undefined).then(() => flushOnce());
    flushTail.current = run.then(() => undefined, () => undefined);
    return run;

    async function flushOnce(): Promise<void> {
    const currentPath = pathRef.current;
    let current = docRef.current;
    const pending = pendingCell.current;
    if (current && pending) {
      const candidate = updateRun(current, pending.runId, pending.column, pending.value);
      // A typed Cable ID that diagrams use waits in its cell; the question opens when the cell is left.
      if (!mustWait(changedId(cableIdRows(current), cableIdRows(candidate)) !== "") && usedIdChanges(cableIdRows(current), cableIdRows(candidate), usageRef.current).length === 0) {
        current = candidate;
        pendingCell.current = null;
        setPendingEdit(null);
        docRef.current = current;
        setDoc(current);
      }
    }
    if (!currentPath || !current || readOnlyRef.current || !lockHeldRef.current || conflictRef.current) return;
    if (!normalizeDocument(current)) {
      setSaveState("error");
      return;
    }
    const body = JSON.stringify(current);
    if (body === savedJsonRef.current) return;
    savingRef.current = true;
    setSaveState("saving");
    try {
      const saved = await api.writeCableMap(currentPath, current, {
        expectedHash: hashRef.current ?? undefined,
        lockToken: lockTokenRef.current,
        keepalive: document.visibilityState === "hidden",
      });
      if (pathRef.current !== currentPath) return;
      const latest = JSON.stringify(docRef.current);
      setHash(saved.hash);
      hashRef.current = saved.hash;
      if (latest === body && pendingCell.current == null) {
        setSavedJson(body);
        savedJsonRef.current = body;
        setSaveState("saved");
        setNotice("");
        retryRef.current = 0;
      } else if (pendingCell.current != null) {
        setPendingEdit(pendingCell.current);
      }
      onSaved();
      refreshUsage(currentPath);
    } catch (err) {
      if (pathRef.current !== currentPath) return;
      if (err instanceof ApiError && err.status === 409 && err.code !== "exists") {
        const message = CABLE_AUTOSAVE_PAUSED;
        conflictRef.current = message;
        setConflict(message);
        setCopyName(cableMapFileName(`${current.name} copy`));
        setSaveState("paused");
        return;
      }
      if (err instanceof ApiError && err.status === 423) {
        lockTokenRef.current = null;
        setLockHeld(false);
        setReadOnly(true);
        setPresence({ path: currentPath, message: lockStatusNote("cable map", err) });
        setSaveState("error");
        return;
      }
      setSaveState("error");
      setNotice("Could not save that cable map. Retrying.");
      const status = err instanceof ApiError ? err.status : null;
      if (cableSaveShouldRetry(status)) {
        retryRef.current += 1;
        window.setTimeout(() => {
          void flushRef.current();
        }, CABLE_AUTOSAVE_MS * Math.min(retryRef.current, 4));
      }
    } finally {
      savingRef.current = false;
    }
    }
  }, [mustWait, onSaved, refreshUsage, usageRef]);

  useEffect(() => {
    docRef.current = doc;
    savedJsonRef.current = savedJson;
    pathRef.current = path;
    hashRef.current = hash;
    readOnlyRef.current = readOnly;
    lockHeldRef.current = lockHeld;
    conflictRef.current = conflict;
    flushRef.current = flushAutosave;
  }, [conflict, doc, flushAutosave, hash, lockHeld, path, readOnly, savedJson]);

  useEffect(() => {
    setCableLeaveFlush(async () => {
      await flushRef.current();
      const current = docRef.current;
      return pendingCell.current == null && current != null && JSON.stringify(current) === savedJsonRef.current;
    });
    return () => setCableLeaveFlush(null);
  }, []);

  useEffect(() => {
    if (!dirty || !hash || conflict || nameClash || busy || readOnly || !lockHeld) return;
    const timer = window.setTimeout(() => {
      void flushAutosave();
    }, CABLE_AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [busy, conflict, dirty, flushAutosave, hash, linkedUse.settled, lockHeld, nameClash, path, readOnly]);

  const openExportDialog = () => {
    if (!doc) return;
    const stem = path ? displayName(path) : doc.name || "cable-map";
    setExportFolder(path ? parentPath(path) : "");
    setExportName(`${stem}.mmd`);
    setExportDialog(true);
  };

  function exportNameProblem(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return "Name is required";
    const stem = trimmed.replace(/\.mmd$/i, "");
    if (!stem || stem === "." || stem === "..") return "Name is required";
    if (/[\\/]/.test(stem)) return "A name cannot contain / or \\.";
    return null;
  }

  const exportTaken = tree.some(
    (node) =>
      node.type === "file" &&
      (node.path.includes("/") ? node.path.slice(0, node.path.lastIndexOf("/")) : "") === exportFolder &&
      node.name === exportName,
  );
  const exportProblem = exportNameProblem(exportName) || (exportTaken ? "That name is already in that folder." : null);

  const confirmExport = async () => {
    if (!doc) return;
    const problem = exportNameProblem(exportName);
    if (problem || exportTaken) {
      return;
    }
    setExportBusy(true);
    try {
      const stem = exportName.replace(/\.mmd$/i, "").trim() || "Cable map";
      const saved = await api.exportCableDiagram(stem, connectionMermaid(doc, resolved), exportFolder);
      setExportedDiagram({ folder: exportFolder, name: exportName, path: saved.path });
      setExportDialog(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the connection view.");
    } finally {
      setExportBusy(false);
    }
  };

  const exportStem = path ? displayName(path) : doc?.name || "cable-map";

  const viewSvg = async (transparent = false): Promise<string> => {
    if (!doc) return "";
    const paint = (svg: string) => {
      const labeled = labelsAsSvgText(svg, resolved, { backdrop: !transparent });
      const sized = svgWithPixelSize(inlineExportColors(sanitizeSvg(labeled))).svg;
      return transparent ? omitPageBackground(sized) : sized;
    };
    if (view === "grid") return paint(gridSvg(doc, { background: !transparent }));
    const kind = fiberKind(view);
    if (kind) return fiberExportSvg(doc, kind, fiberTarget(doc, kind), transparent);
    if (view === "connection") {
      if (doc.runs.length > CONNECTION_MERMAID_LIMIT) return paint(connectionFastSvg(doc));
      return paint(await renderForExport(connectionMermaid(doc, resolved)));
    }
    if (view === "hierarchy") {
      // The map on screen, folds included. Without one, the server's static picture.
      return paint(liveMapSvg(document.querySelector(".cable-hierarchy svg")) ?? hierarchySvg(doc));
    }
    if (view === "trace") {
      if (!traceQuery.trim()) throw new Error("Choose a cable or port to trace before exporting SVG or PNG.");
      return paint(traceSvg(doc, traceQuery));
    }
    return paint(rackSvg(doc, rackLayout(doc), { background: !transparent }));
  };

  const exportSvg = async () => {
    if (!doc) return;
    const kind = fiberKind(view);
    if (kind) {
      downloadFiberSvg(doc, kind, fiberTarget(doc, kind), exportStem);
      setError("");
      return;
    }
    try {
      downloadText(`${exportStem}.svg`, await viewSvg(), "image/svg+xml");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export SVG.");
    }
  };

  const exportRaster = async (kind: "png" | "png-transparent" | "jpg") => {
    if (!doc) return;
    const fiber = fiberKind(view);
    if (fiber) {
      try {
        const count = await downloadFiberRaster(doc, fiber, fiberTarget(doc, fiber), kind, exportStem);
        if (count > 1) setNotice(`Saved ${count} ${kind === "jpg" ? "JPG" : "PNG"} pages so the picture stays readable.`);
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not export that picture.");
      }
      return;
    }
    try {
      const pages = await svgToPngPages(await viewSvg(kind === "png-transparent"), {
        mime: kind === "jpg" ? "image/jpeg" : "image/png",
        transparent: kind === "png-transparent",
      });
      const ext = kind === "jpg" ? "jpg" : "png";
      pages.forEach((blob, index) => {
        downloadBlob(blob, rasterFileName(exportStem, kind, index, pages.length));
      });
      if (pages.length > 1) setNotice(`Saved ${pages.length} ${ext.toUpperCase()} pages so the picture stays readable.`);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export that picture.");
    }
  };

  const changeDocumentOnly = () => {
    if (!usedPrompt) return;
    docRef.current = usedPrompt.next;
    setDoc(usedPrompt.next);
    setUsedPrompt(null);
    pendingCell.current = null;
    setPendingEdit(null);
  };

  const cancelUsed = () => {
    setUsedPrompt(null);
    pendingCell.current = null;
    setPendingEdit(null);
  };

  /** Save the map with the new IDs, then rewrite the old ones in the checked documents. */
  const updateDocuments = async (picked: Set<string>[]) => {
    if (!usedPrompt) return;
    const { next, changes } = usedPrompt;
    setUsedPrompt(null);
    pendingCell.current = null;
    setPendingEdit(null);
    docRef.current = next;
    setDoc(next);
    const target = pathRef.current;
    if (!target) return;
    await flushRef.current();
    if (pathRef.current !== target || savedJsonRef.current !== JSON.stringify(docRef.current)) {
      setError("The cable map was not saved, so no other document was changed. Save the map, then change the Cable ID again.");
      return;
    }
    try {
      const result = await api.retagLinkedIds("cable", target, pickedRetags(changes, picked));
      setRetagNotice(retagSummary(result));
      refreshUsage(target);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the other documents.");
    }
  };

  const confirmTakeover = async () => {
    if (!path) return;
    setTakeoverOpen(false);
    try {
      const lock = await api.takeoverLock(path, editorSessionId());
      lockTokenRef.current = lock.token;
      writeStoredLock(path, { token: lock.token, sessionId: lock.sessionId });
      // Runs the lock effect again, which picks up the stored lock and starts its heartbeat.
      setLockRun((run) => run + 1);
      setLockHeld(true);
      setReadOnly(false);
      setPresence(null);
      setSaveState(dirty ? "saving" : "idle");
      if (!dirty) {
        const loaded = await api.readCableMap(path);
        const parsed = normalizeDocument(loaded.document);
        if (parsed) {
          setDoc(parsed);
          setSavedJson(JSON.stringify(parsed));
          setHash(loaded.hash);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setPresence({ path, message: stillHeldNote(err.lock, "cable map") });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const shownPath = path || filePath;
  const visibleStem = shownPath ? displayName(shownPath) : doc?.name || "Cable map";
  usePageTitle(presenting ? presentTitle(visibleStem) : pageTitle(templateId ? `${visibleStem} template` : visibleStem));
  const pillState =
    !readOnly && dirty && path && !conflict && !nameClash && saveState !== "paused" ? "saving" : saveState;
  const saveLabel = saveStatusLabel(pillState, readOnly);
  const fiberEmpty =
    doc != null && ((view === "strands" && doc.trunks.length === 0) || (view === "splices" && (doc.closures?.length ?? 0) === 0));
  const pictureBlocked = (view === "trace" && !traceQuery.trim()) || fiberEmpty;
  const pictureTitle =
    view === "strands"
      ? "Add a fiber cable before exporting a strand picture."
      : view === "splices"
        ? "Add a splice point before exporting a splice diagram."
        : "Choose a cable or port to trace before exporting SVG or PNG.";

  useEffect(() => {
    if (!templateId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || renamingRef.current) return;
      setError("");
      setNotice((current) => (current === "Renamed the template." ? "" : current));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [templateId]);

  const startRename = () => {
    if (readOnly || !doc) return;
    setError("");
    if (templateId) setNotice("");
    setRenameValue(path ? displayName(path) : doc.name);
    renamingRef.current = true;
    setRenamingFile(true);
  };

  const commitRename = async () => {
    if (!renamingRef.current || !doc) return;
    renamingRef.current = false;
    setRenamingFile(false);
    const rejected = cableRenameMessage(renameValue);
    if (rejected) {
      if (templateId) setNotice("");
      setError(rejected);
      return;
    }
    const stem = renameValue.trim().replace(/\.cablemap\.json$/i, "");
    if (/[\\/]/.test(stem)) {
      if (templateId) setNotice("");
      setError("Type a file name, not a folder path.");
      return;
    }
    if (templateId) {
      if (stem === doc.name) return;
      try {
        const renamed = await api.renameCableTemplate(templateId, stem);
        const next = { ...doc, name: renamed.title || stem };
        docRef.current = next;
        setDoc(next);
        setSavedJson(JSON.stringify(next));
        setError("");
        navigate(`/tools/cables/template/${encodeURIComponent(renamed.id)}`, {
          replace: true,
          state: { savedNotice: "Renamed the template." },
        });
      } catch (err) {
        setNotice("");
        setError(err instanceof Error ? err.message : "Could not rename that template.");
      }
      return;
    }
    if (!path) {
      if (stem !== doc.name) setDoc({ ...doc, name: stem });
      return;
    }
    if (stem === displayName(path)) return;
    const to = parentPath(path) ? `${parentPath(path)}/${stem}.cablemap.json` : `${stem}.cablemap.json`;
    try {
      if (doc.name !== stem) {
        const next = { ...doc, name: stem };
        docRef.current = next;
        setDoc(next);
      }
      await flushRef.current();
      const token = lockTokenRef.current;
      const sessionId = editorSessionId();
      const result = await withLinkUpdate("Renaming", (updateLinks) => api.rename(path, to, updateLinks, { lockToken: token, sessionId }));
      if (!result) return;
      handoffStoredLock(path, result.path, token, sessionId);
      writeRecent(localStorage, rewriteRecent(readRecent(localStorage), path, result.path, false));
      setError("");
      navigate(`/tools/cables/edit/${result.path}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename that cable map.");
    }
  };

  useEffect(() => {
    if (!path || typeof api.bookmarks !== "function") return;
    let dead = false;
    const pull = () => {
      const mine = ++bookmarkTicket.current;
      void api
        .bookmarks()
        .then((raw) => {
          if (dead || mine !== bookmarkTicket.current) return;
          setBookmarkLive({ path, on: bookmarkPaths(normalizeBookmarks(raw)).includes(path) });
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 4000);
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      dead = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [path]);

  const toggleBookmark = () => {
    if (!path) return;
    const mine = ++bookmarkTicket.current;
    void api.toggleFavorite(path).then(
      (result) => {
        if (mine !== bookmarkTicket.current) return;
        setBookmarkLive({ path, on: result.favorited });
        setNotice(result.favorited ? "Bookmark added." : "Bookmark removed.");
        onSaved();
      },
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that cable map."),
    );
  };

  const chooseExport = (id: CableExportId) => {
    if (!doc) return;
    const kind = fiberKind(view);
    if (kind && (id === "csv" || id === "pdf" || id === "print")) {
      // On a fiber tab the standard types export that tab: the strand or splice report.
      if (id === "csv") downloadFiberCsv(doc, kind, exportStem);
      else if (id === "pdf") void downloadFiberPdf(doc, kind, exportStem).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not export the PDF."));
      else setPrinting(true);
      return;
    }
    if (id === "csv") downloadScheduleCsv(doc, exportStem);
    else if (id === "json") downloadCableJson(doc, exportStem);
    else if (id === "mermaid") openExportDialog();
    else if (id === "svg") void exportSvg();
    else if (id === "png" || id === "png-transparent" || id === "jpg") void exportRaster(id);
    else if (id === "pdf") void downloadSchedulePdf(doc, exportStem);
    else if (id === "print") window.print();
    else if (id === "html") {
      try {
        downloadCableShareDocument(doc);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not share that cable map.");
      }
    } else downloadLabelCsv(doc, exportStem);
  };

  const openCreateTemplate = () => {
    if (!doc) return;
    setTemplateName(shownPath ? displayName(shownPath) : doc.name);
    setTemplateDescription("");
    setTemplateTags((doc.tags ?? []).join(", "));
    setTemplateClash("");
    setTemplateError("");
    setTemplateDialog(true);
  };

  const saveAsTemplate = async (replace = false) => {
    if (!doc) return;
    setTemplateClash("");
    setTemplateError("");
    try {
      await api.createCableTemplate({
        name: templateName.trim() || doc.name,
        description: templateDescription,
        tags: templateTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        document: doc,
        replace,
      });
      setTemplateDialog(false);
      setTemplateNotice("Saved as a cable map template.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setTemplateClash(err.message);
        return;
      }
      setTemplateError(err instanceof Error ? err.message : "Could not save the template.");
    }
  };

  useCommandHost({
    route: "cable",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly,
    conflictOpen: Boolean(conflict),
  });

  useEffect(() => {
    return registerCommands(
      cableEditorCommands({
        saved: Boolean(path),
        readOnly,
        onHistory: () => {
          setHistoryToken(lockTokenRef.current);
          setHistoryOpen(true);
        },
        onPresent: () => startPresentation(() => setPresenting(true)),
        onRename: startRename,
        onBookmark: toggleBookmark,
        onExport: (id) => chooseExport(id),
        onView: (id: CableViewId) => showView(id),
        onCheckNeighbors: () => setNeighborsOpen(true),
        onAddRow: () => {
          if (!doc || readOnly) return;
          setView("grid");
          setDoc(addRun(doc));
        },
        onCreateTemplate: openCreateTemplate,
        view,
        template: Boolean(templateId),
      }),
    );
  });

  const stage = doc ? (
    <>
      {view === "grid" ? (
        <CableGrid
          key={gridKey}
          doc={doc}
          readOnly={readOnly}
          onChange={readOnly ? () => undefined : applyEdit}
          onCellDraft={noteCell}
          onImpact={openImpact && ((id) => openImpact("cable", id))}
          onLinkRacks={templateId || readOnly ? undefined : () => setRackLinksOpen(true)}
          rackWarnings={rackWarnings}
          circuits={circuitDirectory}
          initialFilter={cableFromNav}
        />
      ) : null}
      {view === "connection" ? <ConnectionView doc={doc} theme={resolved} /> : null}
      {view === "trace" ? <TraceView doc={doc} query={traceQuery} onQuery={setTraceQuery} /> : null}
      {view === "racks" ? <RackView doc={doc} menuFor={portMenu} /> : null}
      {view === "hierarchy" ? <HierarchyView doc={doc} themeKey={resolved} /> : null}
      {view === "strands" ? (
        <FiberStrandsView
          doc={doc}
          readOnly={readOnly}
          onChange={readOnly ? () => undefined : applyEdit}
          cableId={fiberCable}
          onCable={setFiberCable}
          onImpact={openImpact && ((id) => openImpact("fiber", id))}
          circuits={circuitDirectory}
        />
      ) : null}
      {view === "splices" ? (
        <FiberSplicesView doc={doc} readOnly={readOnly} onChange={readOnly ? () => undefined : applyEdit} closureId={splicePoint} onClosure={setSplicePoint} />
      ) : null}
    </>
  ) : null;

  return (
    <div className="editor-layout">
    <div className={`cable-editor-frame cable-editor${presenting ? " is-presenting" : ""}`}>
      <header className="editor-top">
        <div className="editor-top-title">
          <Link to={exitHref} aria-label={templateId ? "Back to templates" : parentPath(shownPath) ? "Back to folder" : "Back to cable maps"}>
            <Brand compact />
          </Link>
          {templateId ? <span className="template-editing-badge">Editing template</span> : null}
          <EditorBreadcrumb
            filePath={shownPath || `${visibleStem}.cablemap.json`}
            templateName={templateId ? visibleStem : null}
            templateCategory={templateId ? "User created" : undefined}
            renameLabel={templateId ? "Template name" : "File name"}
            renaming={renamingFile}
            renameValue={renameValue}
            onRenameValue={setRenameValue}
            onStartRename={startRename}
            onCommitRename={() => void commitRename()}
            onCancelRename={() => {
              renamingRef.current = false;
              setRenamingFile(false);
              setError("");
              if (templateId) setNotice("");
            }}
          />
          {saveLabel ? (
            <span className="status-pill" data-state={pillState === "idle" ? "readonly" : pillState} aria-live="polite">
              {saveLabel}
            </span>
          ) : null}
        </div>
        <div className="editor-top-actions">
          <HeaderActions
            className="header-actions"
            docs="cables"
            backHref={templateId ? exitHref : "/tools/cables"}
            backLabel={templateId ? "Back to gallery" : "Back to cable maps"}
          />
          <EditorMoreMenu
            items={[
              {
                id: "template",
                label: "Create as template",
                disabled: !doc,
                onSelect: openCreateTemplate,
              },
              {
                id: "history",
                label: "History",
                disabled: !doc,
                onSelect: () => {
                  setHistoryToken(lockTokenRef.current);
                  setHistoryOpen(true);
                },
              },
              {
                id: "bookmark",
                label: bookmarkOn ? "Remove bookmark" : "Bookmark",
                disabled: !doc,
                onSelect: toggleBookmark,
              },
            ]}
          />
          <CableExportMenu
            disabled={!doc}
            pictureDisabled={pictureBlocked}
            pictureTitle={pictureTitle}
            schedule={view === "grid"}
            onSelect={chooseExport}
          />
        </div>
      </header>
      {readError ? (
        <div className="editor-banner" role="alert" data-testid="cant-read-file">
          <strong>Can't read file</strong>
          <div>{readError}</div>
          <div className="editor-banner-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setReadError("");
                setReloadKey((value) => value + 1);
              }}
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}
      {doc ? (
        <>
          {templateId ? (
            saveState === "saved" ? null : (
              <p className="cable-hint">Editing a cable map template. Save writes this template.</p>
            )
          ) : null}
          <CableTags doc={doc} readOnly={readOnly} onChange={setDoc} />
          {path && presenceText ? (
            <EditorLockBanner
              note={presenceText}
              readOnly={readOnly}
              dirty={dirty}
              copyNote={null}
              onTakeOver={() => setTakeoverOpen(true)}
              onSaveCopy={() => void save("copy")}
            />
          ) : null}
          {path ? <SyncOpenBanner path={path} hidden={readOnly} /> : null}
          {docBytes > 7_000_000 ? <p className="cable-note" role="status">This map is close to the 8 MB save limit.</p> : null}
        </>
      ) : null}
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <p className="status-banner" role="status">{notice}</p> : null}
      {retagNotice ? (
        <div className="status-banner banner-row" role="status">
          <p>{retagNotice}</p>
          <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setRetagNotice("")}>
            ×
          </button>
        </div>
      ) : null}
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
      {doc ? (
      <div className="cable-views">
        <div role="tablist" aria-label="Cable map views">
          {VIEW_IDS.map((id) => (
            <button
              key={id}
              id={`cable-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={view === id}
              aria-controls={`cable-panel-${id}`}
              tabIndex={view === id ? 0 : -1}
              className={view === id ? "btn is-selected" : "btn"}
              onClick={() => { setError(""); showView(id); }}
              onKeyDown={(event) => onViewKey(event, id, showView)}
            >
              {viewTitle(id)}
            </button>
          ))}
        </div>
        {templateId ? null : (
          <button
            type="button"
            className={usageOpen ? "btn is-selected" : "btn"}
            aria-expanded={usageOpen}
            aria-controls="cable-where-used"
            onClick={() => setUsageOpen((open) => !open)}
          >
            Where used
          </button>
        )}
        {templateId ? null : (
          <button
            type="button"
            className={neighborsOpen ? "btn is-selected" : "btn"}
            aria-expanded={neighborsOpen}
            aria-controls="cable-neighbor-check"
            onClick={() => setNeighborsOpen((open) => !open)}
          >
            Check neighbors
          </button>
        )}
        <button type="button" className="btn" aria-keyshortcuts="F5" aria-label="Present" onClick={() => setPresenting(true)}>Present</button>
      </div>
      ) : readError ? null : <p className="reference-hint">Opening cable map…</p>}
      {doc && usageOpen && !presenting && !templateId ? (
        <div id="cable-where-used" className="linked-use-wrap">
          <LinkedIdWhereUsed
            kind="cable"
            usage={linkedUse.usage}
            loading={linkedUse.loading}
            error={linkedUse.error}
            saved={Boolean(path)}
            path={path}
            onRefresh={() => refreshUsage()}
          />
        </div>
      ) : null}
      {doc && neighborsOpen && !presenting && !templateId ? (
        <div id="cable-neighbor-check" className="linked-use-wrap">
          <CableNeighborCheck
            path={path}
            onShowCable={(cable) => {
              setCableFromNav(cable);
              // An open schedule reads its filter only when it mounts.
              setGridKey((key) => key + 1);
              setView("grid");
            }}
          />
        </div>
      ) : null}
      {doc && presenting ? (
        <CablePresent
          doc={doc}
          view={view}
          title={visibleStem}
          theme={resolved}
          traceQuery={traceQuery}
          onTrace={setTraceQuery}
          fiberId={fiberKind(view) ? fiberTarget(doc, fiberKind(view)!) : ""}
          onExit={() => setPresenting(false)}
        />
      ) : doc ? (
        <div key="cable-stage" id={`cable-panel-${view}`} role="tabpanel" aria-labelledby={`cable-tab-${view}`} className={readOnly ? "cable-stage is-readonly" : "cable-stage"} data-theme={resolved}>{stage}</div>
      ) : null}
      {doc && printing && fiberKind(view) ? (
        <PrintSheet title={visibleStem} sections={fiberPrintSections(doc, fiberKind(view)!)} onDone={endPrint} />
      ) : null}
      {heldDialog}
      {usedPrompt ? (
        <LinkedIdRetagDialog
          document="cable map"
          changes={usedPrompt.changes}
          onUpdate={(picked) => void updateDocuments(picked)}
          onDocumentOnly={changeDocumentOnly}
          onCancel={cancelUsed}
        />
      ) : null}
      {takeoverOpen ? (
        <TakeoverDialog onClose={() => setTakeoverOpen(false)} onConfirm={() => void confirmTakeover()} />
      ) : null}
      {doc && rackLinksOpen && !readOnly ? (
        <IpPlanRackLinksDialog
          linked={doc.rackElevations ?? NO_RACK_LINKS}
          missing={linkedRacks.missing}
          owner="cable map"
          note={CABLE_RACK_LINKS_NOTE}
          onClose={() => setRackLinksOpen(false)}
          onApply={(paths) => {
            setRackLinksOpen(false);
            if (paths.join("\n") !== (doc.rackElevations ?? []).join("\n")) applyEdit(withRackLinks(doc, paths));
          }}
        />
      ) : null}
      {historyOpen && path ? (
        <Suspense fallback={null}>
          <HistoryDialog
            path={path}
            lockToken={historyToken}
            canRestore={!readOnly}
            subject="cable map"
            onEscalate={templateId ? undefined : escalateToRunbook}
            onClose={() => setHistoryOpen(false)}
            onRestored={(file) => {
              const parsed = normalizeDocument(JSON.parse(file.content));
              if (parsed) {
                setDoc(parsed);
                setSavedJson(JSON.stringify(parsed));
                setHash(file.hash);
                setSaveState("saved");
              }
              setHistoryOpen(false);
              onSaved();
              refreshUsage();
            }}
          />
        </Suspense>
      ) : null}
      {templateDialog ? (
        <Modal
          title="Create as template"
          confirmLabel="Save template"
          onClose={() => setTemplateDialog(false)}
          onConfirm={() => void saveAsTemplate(false)}
        >
          <p className="dialog-note">
            This saves a copy of the cable map as it is now. The original file is not changed. The
            The category is User created.
          </p>
          {templateError ? <div className="error-banner">{templateError}</div> : null}
          {templateClash ? (
            <div className="error-banner">
              {templateClash}{" "}
              <button type="button" className="btn btn-ghost" onClick={() => void saveAsTemplate(true)}>
                Replace
              </button>
            </div>
          ) : null}
          <label htmlFor="cable-template-name">Name</label>
          <input id="cable-template-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
          <label htmlFor="cable-template-description">Description</label>
          <input
            id="cable-template-description"
            value={templateDescription}
            onChange={(event) => setTemplateDescription(event.target.value)}
          />
          <label htmlFor="cable-template-tags">Tags</label>
          <input
            id="cable-template-tags"
            value={templateTags}
            onChange={(event) => setTemplateTags(event.target.value)}
            placeholder="lab, closet"
          />
          <p className="file-name-hint">Category: User created</p>
        </Modal>
      ) : null}
      {nameClash ? (
        <div className="modal-backdrop" role="presentation">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cable-name-title"
            onSubmit={(event) => {
              event.preventDefault();
              void save("copy", copyName);
            }}
          >
            <h3 id="cable-name-title">Choose another name</h3>
            <p>{nameClash} This schedule is not saved over that file.</p>
            <label className="cable-field">Save as
              <input value={copyName} onChange={(event) => setCopyName(event.target.value)} />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setNameClash("")}>Keep editing</button>
              <button type="submit" className="btn btn-primary">Save as this name</button>
            </div>
          </form>
        </div>
      ) : null}
      {conflict ? (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cable-conflict-title">
            <h3 id="cable-conflict-title">Cable map changed</h3>
            <p>{conflict} {readOnly ? presenceText : "Overwrite keeps the previous file in Trash. Save as a copy leaves that file alone."}</p>
            <label className="cable-field">Copy name
              <input value={copyName} onChange={(event) => setCopyName(event.target.value)} />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => { setConflict(""); setReloadKey((value) => value + 1); }}>Reload</button>
              <button type="button" className="btn" onClick={() => void save("copy", copyName)}>Save as a copy</button>
              <button type="button" className="btn" onClick={() => void keepMineAndReload()}>Reload and keep mine as a copy</button>
              <button type="button" className="btn btn-primary" disabled={readOnly} title={readOnly ? presenceText : undefined} onClick={() => void save("overwrite")}>Overwrite</button>
            </div>
          </div>
        </div>
      ) : null}
      {exportedDiagram ? (
        <div className="editor-banner" role="status">
          Saved "{exportedDiagram.name}" to {exportedDiagram.folder ? `the ${exportedDiagram.folder} folder` : "the workspace root"}.
          The cable map was not changed.
          <div className="editor-banner-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setExportedDiagram(null)}>
              Dismiss
            </button>
            <a href={cableMapEditHref(exportedDiagram.path)} className="btn btn-primary">
              Open diagram
            </a>
          </div>
        </div>
      ) : null}
      {exportDialog ? (
        <Modal
          title="Export as Mermaid"
          confirmLabel="Export"
          onClose={() => setExportDialog(false)}
          onConfirm={confirmExport}
        >
          <p>
            The connection view is saved as a new Mermaid diagram. The cable map is not changed.
          </p>
          <label className="cable-field">
            Folder
            <FolderPicker
              tree={tree}
              value={exportFolder}
              onChange={setExportFolder}
              disabledReason={exportBusy ? () => "Exporting…" : undefined}
            />
          </label>
          <label className="cable-field">
            File name
            <input
              value={exportName}
              onChange={(event) => setExportName(event.target.value)}
            />
            {exportProblem ? (
              <p className="field-note">{exportProblem}</p>
            ) : (
              <p className="field-note">
                Nothing is overwritten: a taken name gets "2", "3", … after it.
              </p>
            )}
          </label>
        </Modal>
      ) : null}
    </div>
    </div>
  );
}

function CableTags({
  doc,
  readOnly,
  onChange,
}: {
  doc: CableMapDocument;
  readOnly: boolean;
  onChange: (doc: CableMapDocument) => void;
}) {
  const [catalog, setCatalog] = useState<{ tag: string; count: number }[]>([]);
  useEffect(() => {
    let dead = false;
    void api.tags().then(
      (result) => {
        if (!dead) setCatalog(result.tags);
      },
      () => {
        if (!dead) setCatalog([]);
      },
    );
    return () => {
      dead = true;
    };
  }, []);
  const tags = doc.tags ?? [];
  const setTags = (next: string[]) => {
    const copy = { ...doc };
    if (next.length === 0) delete copy.tags;
    else copy.tags = next;
    onChange(copy);
  };
  return (
    <div className="info-tags cable-editor-tags">
      <span>Tags</span>
      <div className="tag-row">
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="tag-chip"
            disabled={readOnly}
            onClick={() => setTags(tags.filter((item) => item !== tag))}
          >
            {tag} ×
          </button>
        ))}
      </div>
      <TagCombobox
        catalog={catalog}
        exclude={tags}
        disabled={readOnly}
        onAdd={(tag) => {
          const text = tag.trim();
          if (!text || tags.some((item) => item.toLowerCase() === text.toLowerCase())) return;
          setTags([...tags, text]);
        }}
      />
    </div>
  );
}

function onViewKey(event: ReactKeyboardEvent<HTMLButtonElement>, id: ViewId, setView: (next: ViewId) => void) {
  const views = VIEW_IDS;
  const index = views.indexOf(id);
  let next = index;
  if (event.key === "ArrowRight") next = (index + 1) % views.length;
  else if (event.key === "ArrowLeft") next = (index - 1 + views.length) % views.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = views.length - 1;
  else return;
  event.preventDefault();
  const idNext = views[next] ?? id;
  setView(idNext);
  document.getElementById(`cable-tab-${idNext}`)?.focus();
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || "Cable map";
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}