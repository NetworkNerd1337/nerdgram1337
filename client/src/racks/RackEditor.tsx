import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { currentFullscreen, requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useOpenImpact } from "../hooks/useOpenImpact";
import { useEscalateToRunbook } from "../hooks/useEscalateToRunbook";
import { ApiError, api } from "../api";
import { Brand } from "../components/Brand";
import { EditorBreadcrumb } from "../components/EditorBreadcrumb";
import { EditorMoreMenu } from "../components/EditorMoreMenu";
import { HeaderActions } from "../components/HeaderActions";
import { Modal } from "../components/Modal";
import { EditorLockBanner, TakeoverDialog } from "../components/EditorLockBanner";
import { SyncOpenBanner } from "../components/SyncOpenBanner";
import { TagCombobox } from "../components/TagCombobox";
import { CableExportMenu, type CableExportId } from "../cable/CableExportMenu";
import { CABLE_AUTOSAVE_MS, CABLE_AUTOSAVE_PAUSED, cableSaveShouldRetry } from "../cable/autosave";
import { bookmarkPaths, normalizeBookmarks } from "../lib/bookmarks";
import { racksRenameMessage } from "../lib/rackLibrary";
import { RACKS_HOME, racksEditHref, racksFileName } from "../lib/rackPaths";
import { RACKS_EXPORTS, racksEditorCommands } from "../lib/rackCommands";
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
import { addRow, tableRowLabel, updateRow } from "../../../server/src/racks/grid.ts";
import {
  DEFAULT_RACKS_NAME,
  normalizeRackElevation,
  tableRows,
  type RackElevationDocument,
  type RackTable,
} from "../../../server/src/racks/model.ts";
import { gapLabel, type RackGap } from "../../../server/src/racks/freeSpace.ts";
import { portCounts, portDeviceKey, roleHasPorts } from "../../../server/src/racks/ports.ts";
import type { LibraryMenuItem } from "../lib/libraryMenu";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle, presentTitle } from "../lib/pageTitle";
import { withLinkUpdate } from "../lib/linkPrompts";
import { registerCommands } from "../lib/commands";
import { displayName, parentPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import { readFailureMessage } from "../lib/readError";
import { saveStatusLabel } from "../lib/saveStatus";
import { downloadRacksShareDocument } from "./shareRacks";
import { RackTableGrid } from "./RackTableGrid";
import { RackSite } from "./RackSite";
import { RackPresent } from "./RackPresent";
import { DeviceRenameDialog } from "./DeviceRenameDialog";
import { deviceNamesKey, devicePortsKey, renamedDevice, renameRequest, renameSummary, usedDeviceRenames, type UsedDeviceRename } from "./deviceRenames";
import { useDocumentUsage } from "../hooks/useDocumentUsage";
import { useHeldEdit } from "../hooks/useHeldEdit";
import { RackCableWhereUsed } from "./RackCableWhereUsed";
import { useRackPlans } from "../hooks/useRackPlans";
import { rackPlanAddressWarnings, rackPlanVlanWarnings } from "../../../server/src/ipplans/rackAddresses.ts";
import { RackElevationView, RackSummaryLine, RackTotalsTable, type RackDrawingItem } from "./RackElevationView";
import {
  DEFAULT_ELEVATION_VIEW,
  downloadElevationRaster,
  downloadElevationSvg,
  downloadRacksCsv,
  downloadRacksJson,
  downloadRacksPdf,
  racksPrintSections,
  racksSubtitle,
  racksTitle,
  type ElevationView,
} from "./download";
import { AddPortsDialog } from "./AddPortsDialog";
import { addDeviceInGap, reservePorts } from "./finderEdits";
import { FindPortDialog } from "./FindPortDialog";
import { FindSpaceDialog } from "./FindSpaceDialog";
import { plural } from "./finderText";
import { PrintSheet } from "../components/PrintSheet";
import { useOpenAt } from "../lib/openAt";

type RackView = "elevation" | "site" | RackTable;

const RACK_VIEWS: { id: RackView; label: string }[] = [
  { id: "elevation", label: "Elevation" },
  { id: "site", label: "Site" },
  { id: "racks", label: "Racks" },
  { id: "devices", label: "Devices" },
  { id: "ports", label: "Ports" },
  { id: "pdus", label: "Power" },
];

function viewFromParam(value: string | null): RackView {
  return RACK_VIEWS.some((item) => item.id === value) ? (value as RackView) : "elevation";
}

const HistoryDialog = lazy(() => import("../components/HistoryDialog").then((mod) => ({ default: mod.HistoryDialog })));

type PendingCell = { table: RackTable; rowId: string; column: string; value: string };

function documentWithPending(
  current: RackElevationDocument | null,
  pending: PendingCell | null,
): RackElevationDocument | null {
  if (!current || !pending) return current;
  return updateRow(current, pending.table, pending.rowId, pending.column, pending.value);
}

function documentIsUnsaved(current: RackElevationDocument | null, pending: PendingCell | null, saved: string): boolean {
  const effective = documentWithPending(current, pending);
  return effective != null && saved !== "" && JSON.stringify(effective) !== saved;
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || DEFAULT_RACKS_NAME;
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}

/** Every document that names a device in this rack elevation. */
const readPortUses = (path: string) => Promise.resolve().then(() => api.rackPortUsage(path));
const readDeviceUses = (path: string) => Promise.resolve().then(() => api.rackDeviceUsage(path));

/**
 * One rack elevation. It saves the way a cable map does: an edit lock, autosave after a short pause,
 * and a conflict dialog when the file on disk changed.
 */
export function RackEditor({
  filePath,
  bookmarked = false,
  exitHref = RACKS_HOME,
  onSaved,
  onDirty,
}: {
  filePath: string;
  /** This file is in the library bookmarks. The More menu uses the same words as a card. */
  bookmarked?: boolean;
  exitHref?: string;
  onSaved: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [doc, setDoc] = useState<RackElevationDocument | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [presenting, setPresenting] = useState(() => searchParams.get("present") === "1");
  const [usageOpen, setUsageOpen] = useState(false);
  const deviceUse = useDocumentUsage(readDeviceUses, path);
  const refreshUses = deviceUse.refresh;
  const usesRef = deviceUse.usageRef;
  // Only a rack elevation with ports reads the cable maps and circuits for them.
  const portsPath = doc && doc.ports.length > 0 ? path : "";
  const portUse = useDocumentUsage(readPortUses, portsPath);
  const refreshPorts = portUse.refresh;
  useEffect(() => {
    if (!portsPath) return;
    const pull = () => refreshPorts();
    window.addEventListener("focus", pull);
    return () => window.removeEventListener("focus", pull);
  }, [portsPath, refreshPorts]);
  const [renamePrompt, setRenamePrompt] = useState<{ next: RackElevationDocument; renames: UsedDeviceRename[] } | null>(null);
  const [renameNotice, setRenameNotice] = useState("");
  const [finderNotice, setFinderNotice] = useState("");
  const linkingPlans = useRackPlans(path);
  const planWarnings = useMemo(() => (doc && linkingPlans.length > 0 ? [...rackPlanAddressWarnings(doc.devices, linkingPlans), ...rackPlanVlanWarnings(doc.ports, linkingPlans)] : []), [doc, linkingPlans]);
  const [printing, setPrinting] = useState(false);
  const endPrint = useCallback(() => setPrinting(false), []);
  const [view, setView] = useState<RackView>(() => viewFromParam(searchParams.get("view")));
  /** The device the Ports tab shows, by row id. Blank shows every device. */
  const [portDevice, setPortDevice] = useState("");
  /** The device Add ports opens for. Blank lets the dialog choose, and null is closed. */
  const [addPortsTo, setAddPortsTo] = useState<string | null>(null);
  /** Which finder is open. */
  const [finder, setFinder] = useState<"" | "port" | "space">("");
  /** The gap Find rack space showed in the elevation, until it is dismissed or the document changes. */
  const [shownGap, setShownGap] = useState<{ doc: RackElevationDocument; gap: RackGap } | null>(null);
  const { openAt, linkKey, clearOpenAt, goTo } = useOpenAt((place) => {
    setPortDevice("");
    setView(viewFromParam(place.view));
  });
  const [elevationView, setElevationView] = useState<ElevationView>(DEFAULT_ELEVATION_VIEW);
  const onViewKey = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const index = RACK_VIEWS.findIndex((item) => item.id === view);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % RACK_VIEWS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + RACK_VIEWS.length) % RACK_VIEWS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = RACK_VIEWS.length - 1;
    else return;
    event.preventDefault();
    const target = RACK_VIEWS[next]!;
    setView(target.id);
    document.getElementById(`racks-tab-${target.id}`)?.focus();
  };
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [renamingFile, setRenamingFile] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const renamingRef = useRef(false);
  const savedFromNav = (() => {
    const state = location.state as { savedNotice?: string } | null;
    return typeof state?.savedNotice === "string" ? state.savedNotice : "";
  })();
  const [notice, setNotice] = useState(savedFromNav);
  const [bookmarkLive, setBookmarkLive] = useState<{ path: string; on: boolean } | null>(null);
  const bookmarkOn = bookmarkLive?.path === path ? bookmarkLive.on : bookmarked;
  const bookmarkTicket = useRef(0);
  useEffect(() => {
    if (!savedFromNav) return;
    navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null });
  }, [savedFromNav, location.hash, location.pathname, location.search, navigate]);
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const openImpact = useOpenImpact(path, setError);
  const gapShown = shownGap && shownGap.doc === doc ? shownGap.gap : null;
  /** Right-click in the elevation picture: the item's row, its ports, and what depends on it. */
  const drawingMenu = ({ table, id }: RackDrawingItem) => {
    const row = doc ? tableRows(doc, table).find((item) => item.id === id) : undefined;
    if (!doc || !row) return { title: "", items: [] };
    const named = (row.name ?? "").trim() !== "";
    const impactKind = table === "devices" ? "device" : table === "pdus" ? "pdu" : null;
    const ports = named && table === "devices" ? (portCounts(doc).get(portDeviceKey(row.rack ?? "", row.name ?? "")) ?? 0) : 0;
    const items: LibraryMenuItem[] = [
      { label: `Show in ${RACK_VIEWS.find((item) => item.id === table)?.label} table`, onSelect: () => goTo({ view: table, row: id, field: "" }) },
    ];
    if (table === "racks") {
      const alone = elevationView.rackId === id;
      items.push({ label: alone ? "Show every rack" : "Show only this rack", onSelect: () => setElevationView({ ...elevationView, rackId: alone ? "" : id }) });
    }
    if (ports > 0) {
      items.push({
        label: "Show ports",
        onSelect: () => {
          setPortDevice(id);
          setView("ports");
        },
      });
    } else if (named && table === "devices" && !readOnly && roleHasPorts(row.role ?? "")) items.push({ label: "Add ports", onSelect: () => setAddPortsTo(id) });
    if (named && impactKind && openImpact) items.push({ label: "Impact", onSelect: () => openImpact(impactKind, id) });
    return { title: tableRowLabel(doc, table, id), items };
  };
  const escalateToRunbook = useEscalateToRunbook(path, (message) => {
    setHistoryOpen(false);
    setError(message);
  });
  const [templateDialog, setTemplateDialog] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [templateTags, setTemplateTags] = useState("");
  const [templateClash, setTemplateClash] = useState("");
  const [templateError, setTemplateError] = useState("");
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [historyToken, setHistoryToken] = useState<string | null>(null);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [conflict, setConflict] = useState("");
  const [nameClash, setNameClash] = useState("");
  const [copyName, setCopyName] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [presence, setPresence] = useState<{ path: string; message: string } | null>(null);
  const presenceText = presence?.path === path ? presence.message : "";
  const [readOnly, setReadOnly] = useState(false);
  const [lockHeld, setLockHeld] = useState(false);
  const [lockRun, setLockRun] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error" | "paused">("idle");
  const lockTokenRef = useRef<string | null>(null);
  const docRef = useRef(doc);
  const savedJsonRef = useRef(savedJson);
  const pathRef = useRef(path);
  const hashRef = useRef(hash);
  const readOnlyRef = useRef(readOnly);
  const lockHeldRef = useRef(lockHeld);
  const conflictRef = useRef(conflict);
  const retryRef = useRef(0);
  const pendingCell = useRef<PendingCell | null>(null);
  const [pendingEdit, setPendingEdit] = useState<PendingCell | null>(null);
  const applyEditRef = useRef<(proposed: RackElevationDocument) => void>(() => undefined);
  /** This page has its edit lock, or an answer that it cannot. An ID change saved before then would be skipped. */
  const lockSettled = !path || lockHeld || readOnly || presence !== null;
  const { mustWait, hold, dialog: heldDialog } = useHeldEdit(deviceUse.settled && lockSettled, () => {
    pendingCell.current = null;
    setPendingEdit(null);
  });
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const flushTail = useRef(Promise.resolve());
  /** Device names and racks as last saved here, so only a change to them reads the uses again. */
  const namesRef = useRef("");
  const portsKeyRef = useRef("");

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
    const onFullscreen = () => {
      const active = root && root.isConnected && currentFullscreen() === root;
      if (active) {
        engaged = true;
        return;
      }
      if (engaged) setPresenting(false);
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("webkitfullscreenchange", onFullscreen);
    return () => {
      engaged = false;
      delete document.body.dataset.presenting;
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("webkitfullscreenchange", onFullscreen);
      if (currentFullscreen()) void document.exitFullscreen?.();
    };
  }, [presenting]);

  const dirty = documentIsUnsaved(doc, pendingEdit, savedJson);
  const noteCell = useCallback((table: RackTable, rowId: string, column: string, value: string, committed: string) => {
    const current = pendingCell.current;
    const next =
      value === committed
        ? current?.table === table && current.rowId === rowId && current.column === column
          ? null
          : current
        : { table, rowId, column, value };
    const kept = documentIsUnsaved(docRef.current, next, savedJsonRef.current) ? next : null;
    pendingCell.current = kept;
    setPendingEdit(kept);
  }, []);

  /** Edits from the tables come through here. Renaming a device that other documents use asks about them first. */
  const applyEdit = useCallback(
    (proposed: RackElevationDocument) => {
      const before = docRef.current;
      if (!before || readOnlyRef.current) return;
      const changed = renamedDevice(before, proposed);
      if (mustWait(changed !== "")) {
        hold(changed, () => applyEditRef.current(proposed));
        return;
      }
      const renames = usedDeviceRenames(before, proposed, usesRef.current);
      if (renames.length > 0) {
        setRenamePrompt({ next: proposed, renames });
        return;
      }
      docRef.current = proposed;
      setDoc(proposed);
    },
    [hold, mustWait, usesRef],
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
    void api
      .readRackElevation(filePath)
      .then(
        (loaded) => {
          if (dead) return;
          setDoc(loaded.document);
          namesRef.current = deviceNamesKey(loaded.document);
          portsKeyRef.current = devicePortsKey(loaded.document);
          setSavedJson(JSON.stringify(loaded.document));
          setHash(loaded.hash);
          setPath(loaded.path);
          setSaveState("idle");
          setError("");
          setReadError("");
          const store = localStorage;
          writeRecent(store, touchRecent(readRecent(store), loaded.path));
        },
        (err: unknown) => {
          if (dead) return;
          const fallback = err instanceof Error ? err.message : "The file could not be read";
          setReadError(readFailureMessage(filePath, err) ?? `Couldn't read \`${filePath}\`. ${fallback.replace(/\.$/, "")}.`);
          setDoc(null);
        },
      )
      .finally(() => {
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
    void pending
      .then((held) => (held?.token ? held : api.acquireLock(path, sessionId)))
      .then(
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
                setPresence({ path, message: lockStatusNote("rack elevation", err instanceof ApiError ? err : {}) });
              },
            );
          }, every);
        },
        (err: unknown) => {
          if (dead) return;
          lockTokenRef.current = null;
          setLockHeld(false);
          const message = lockStatusNote(
            "rack elevation",
            err instanceof ApiError ? err : { message: err instanceof Error ? err.message : "" },
          );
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
    const copy = { ...doc, name: copyDisplayName(doc.name) };
    const target = copyName || racksFileName(`${doc.name} copy`);
    try {
      const saved = await api.writeRackElevation(target, copy, { lockToken: target === path ? lockTokenRef.current : null });
      setNotice(`Saved your edits as ${saved.path}. Reloaded the other copy.`);
      setConflict("");
      setReloadKey((value) => value + 1);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || racksFileName(`${doc.name} 2`));
      } else setError(err instanceof Error ? err.message : "Could not keep a copy of your edits.");
    } finally {
      setBusy(false);
    }
  };

  const save = useCallback(
    async (mode: "write" | "overwrite" | "copy" = "write", copyPath = "") => {
      if (!doc) return;
      setBusy(true);
      setError("");
      const document = {
        ...doc,
        name: mode === "copy" ? copyDisplayName(doc.name) : doc.name || DEFAULT_RACKS_NAME,
      };
      const target =
        mode === "copy"
          ? copyPath || copyName || racksFileName(`${doc.name} copy`)
          : path || racksFileName(doc.name);
      try {
        const saved = await api.writeRackElevation(target, document, {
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
        if (!filePath || filePath !== saved.path) {
          navigate(racksEditHref(saved.path), { replace: true, state: { savedNotice } });
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
          setNameClash(err.message);
          setCopyName(err.suggestedPath || racksFileName(`${doc.name} 2`));
        } else if (err instanceof ApiError && err.status === 409) {
          setConflict(CABLE_AUTOSAVE_PAUSED);
          setCopyName(racksFileName(`${doc.name} copy`));
          setSaveState("paused");
        } else if (err instanceof ApiError && err.status === 423) {
          setReadOnly(true);
          setLockHeld(false);
          lockTokenRef.current = null;
          setConflict("");
          setPresence({ path, message: lockStatusNote("rack elevation", err) });
          setSaveState("error");
        } else setError(err instanceof Error ? err.message : "Could not save that rack elevation.");
      } finally {
        setBusy(false);
      }
    },
    [copyName, doc, filePath, hash, navigate, onSaved, path],
  );

  const flushAutosave = useCallback(() => {
    const run = flushTail.current.catch(() => undefined).then(() => flushOnce());
    flushTail.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;

    async function flushOnce(): Promise<void> {
      const currentPath = pathRef.current;
      let current = docRef.current;
      const pending = pendingCell.current;
      if (current && pending) {
        const candidate = updateRow(current, pending.table, pending.rowId, pending.column, pending.value);
        // A typed name of a device that other documents use waits in its cell. The question opens when the cell is left.
        if (!mustWait(renamedDevice(current, candidate) !== "") && usedDeviceRenames(current, candidate, usesRef.current).length === 0) {
          current = candidate;
          pendingCell.current = null;
          setPendingEdit(null);
          docRef.current = current;
          setDoc(current);
        }
      }
      if (!currentPath || !current || readOnlyRef.current || !lockHeldRef.current || conflictRef.current) return;
      if (!normalizeRackElevation(current)) {
        setSaveState("error");
        return;
      }
      const body = JSON.stringify(current);
      if (body === savedJsonRef.current) return;
      setSaveState("saving");
      try {
        const saved = await api.writeRackElevation(currentPath, current, {
          expectedHash: hashRef.current ?? undefined,
          lockToken: lockTokenRef.current,
          keepalive: document.visibilityState === "hidden",
        });
        if (pathRef.current !== currentPath) return;
        const names = deviceNamesKey(current);
        if (namesRef.current !== names) {
          namesRef.current = names;
          refreshUses(currentPath);
        }
        const ports = devicePortsKey(current);
        if (portsKeyRef.current !== ports) {
          portsKeyRef.current = ports;
          if (ports) refreshPorts(currentPath);
        }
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
      } catch (err) {
        if (pathRef.current !== currentPath) return;
        if (err instanceof ApiError && err.status === 409 && err.code !== "exists") {
          const message = CABLE_AUTOSAVE_PAUSED;
          conflictRef.current = message;
          setConflict(message);
          setCopyName(racksFileName(`${current.name} copy`));
          setSaveState("paused");
          return;
        }
        if (err instanceof ApiError && err.status === 423) {
          lockTokenRef.current = null;
          setLockHeld(false);
          setReadOnly(true);
          setPresence({ path: currentPath, message: lockStatusNote("rack elevation", err) });
          setSaveState("error");
          return;
        }
        setSaveState("error");
        setNotice("Could not save that rack elevation. Retrying.");
        const status = err instanceof ApiError ? err.status : null;
        if (cableSaveShouldRetry(status)) {
          retryRef.current += 1;
          window.setTimeout(() => {
            void flushRef.current();
          }, CABLE_AUTOSAVE_MS * Math.min(retryRef.current, 4));
        }
      }
    }
  }, [mustWait, onSaved, refreshPorts, refreshUses, usesRef]);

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
  }, [busy, conflict, deviceUse.settled, dirty, flushAutosave, hash, lockHeld, nameClash, path, readOnly]);

  const closeRenamePrompt = () => {
    setRenamePrompt(null);
    pendingCell.current = null;
    setPendingEdit(null);
  };

  const renameHereOnly = () => {
    if (!renamePrompt) return;
    docRef.current = renamePrompt.next;
    setDoc(renamePrompt.next);
    closeRenamePrompt();
  };

  /** Save the rack elevation with the new names, then rename the devices in the documents that were picked. */
  const renameEverywhere = async (picked: Set<string>[]) => {
    if (!renamePrompt) return;
    const changes = renameRequest(renamePrompt.renames, picked);
    renameHereOnly();
    const target = pathRef.current;
    if (!target) return;
    await flushRef.current();
    if (pathRef.current !== target || savedJsonRef.current !== JSON.stringify(docRef.current)) {
      setError("The rack elevation was not saved, so the other documents were not changed. Save it, then change the device name again.");
      return;
    }
    try {
      setRenameNotice(renameSummary(await api.renameRackDevices(target, changes)));
      refreshUses(target);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename the device in the other documents.");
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
        const loaded = await api.readRackElevation(path);
        const parsed = normalizeRackElevation(loaded.document);
        if (parsed) {
          setDoc(parsed);
          setSavedJson(JSON.stringify(parsed));
          setHash(loaded.hash);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setPresence({ path, message: stillHeldNote(err.lock, "rack elevation") });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const shownPath = path || filePath;
  const visibleStem = shownPath ? displayName(shownPath) : doc?.name || DEFAULT_RACKS_NAME;
  usePageTitle(presenting ? presentTitle(visibleStem) : pageTitle(visibleStem));
  const pillState = !readOnly && dirty && path && !conflict && !nameClash && saveState !== "paused" ? "saving" : saveState;
  const saveLabel = saveStatusLabel(pillState, readOnly);
  const exportStem = path ? displayName(path) : doc?.name || "rack-elevation";

  const startRename = () => {
    if (readOnly || !doc) return;
    setError("");
    setRenameValue(path ? displayName(path) : doc.name);
    renamingRef.current = true;
    setRenamingFile(true);
  };

  const commitRename = async () => {
    if (!renamingRef.current || !doc) return;
    renamingRef.current = false;
    setRenamingFile(false);
    const rejected = racksRenameMessage(renameValue);
    if (rejected) {
      setError(rejected);
      return;
    }
    const stem = renameValue.trim().replace(/\.racks\.json$/i, "");
    if (!path) {
      if (stem !== doc.name) setDoc({ ...doc, name: stem });
      return;
    }
    if (stem === displayName(path)) return;
    const to = parentPath(path) ? `${parentPath(path)}/${stem}.racks.json` : `${stem}.racks.json`;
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
      navigate(racksEditHref(result.path), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename that rack elevation.");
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
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that rack elevation."),
    );
  };

  const chooseExport = (id: CableExportId) => {
    if (!doc) return;
    if (id === "csv") downloadRacksCsv(doc, exportStem);
    else if (id === "json") downloadRacksJson(doc, exportStem);
    else if (id === "svg") downloadElevationSvg(doc, elevationView, exportStem);
    else if (id === "png" || id === "png-transparent" || id === "jpg") {
      void downloadElevationRaster(doc, elevationView, id, exportStem).then(
        (pages) => {
          if (pages > 1) setNotice(`The elevation is tall, so it was saved as ${pages} pages.`);
        },
        (err: unknown) => setError(err instanceof Error ? err.message : "Could not export the picture."),
      );
    } else if (id === "pdf") {
      void downloadRacksPdf(doc, elevationView, exportStem).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not export the PDF.");
      });
    } else if (id === "print") setPrinting(true);
    else if (id === "html") {
      try {
        downloadRacksShareDocument({ ...doc, name: exportStem }, elevationView);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not share that rack elevation.");
      }
    }
  };

  const openHistory = () => {
    setHistoryToken(lockTokenRef.current);
    setHistoryOpen(true);
  };

  const openCreateTemplate = () => {
    if (!doc) return;
    setTemplateName(visibleStem);
    setTemplateDescription("");
    setTemplateTags((doc.tags ?? []).join(", "));
    setTemplateClash("");
    setTemplateError("");
    setTemplateDialog(true);
  };

  const saveAsTemplate = async (replace = false) => {
    if (!doc || templateSaving) return;
    setTemplateClash("");
    setTemplateError("");
    setTemplateSaving(true);
    try {
      await api.createRacksTemplate({
        name: templateName.trim() || visibleStem,
        description: templateDescription,
        tags: templateTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        document: doc,
        replace,
      });
      setTemplateDialog(false);
      setTemplateNotice("Saved as a rack elevation template.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setTemplateClash(err.message);
      } else {
        setTemplateError(err instanceof Error ? err.message : "Could not save the template.");
      }
    } finally {
      setTemplateSaving(false);
    }
  };

  useCommandHost({
    route: "racks",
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
      racksEditorCommands({
        saved: Boolean(path),
        readOnly,
        onHistory: openHistory,
        onCreateTemplate: openCreateTemplate,
        onPresent: () => startPresentation(() => setPresenting(true)),
        onRename: startRename,
        onBookmark: toggleBookmark,
        onExport: (id) => chooseExport(id),
        onAddRack: () => {
          if (!doc || readOnly) return;
          setDoc(addRow(doc, "racks"));
          setView("racks");
        },
        onAddDevice: () => {
          if (!doc || readOnly) return;
          setDoc(addRow(doc, "devices"));
          setView("devices");
        },
        onAddPorts: () => {
          if (!doc || readOnly) return;
          setAddPortsTo(view === "ports" ? portDevice : "");
        },
        onFindPort: () => {
          if (doc) setFinder("port");
        },
        onFindSpace: () => {
          if (doc) setFinder("space");
        },
      }),
    );
  });

  return (
    <div className="editor-layout">
      <div className={`cable-editor-frame cable-editor racks-editor${presenting ? " is-presenting" : ""}`}>
        <header className="editor-top">
          <div className="editor-top-title">
            <Link to={exitHref} aria-label={parentPath(shownPath) ? "Back to folder" : "Back to rack elevation"}>
              <Brand compact />
            </Link>
            <EditorBreadcrumb
              filePath={shownPath || `${visibleStem}.racks.json`}
              renameLabel="File name"
              renaming={renamingFile}
              renameValue={renameValue}
              onRenameValue={setRenameValue}
              onStartRename={startRename}
              onCommitRename={() => void commitRename()}
              onCancelRename={() => {
                renamingRef.current = false;
                setRenamingFile(false);
                setError("");
              }}
            />
            {saveLabel ? (
              <span className="status-pill" data-state={pillState === "idle" ? "readonly" : pillState} aria-live="polite">
                {saveLabel}
              </span>
            ) : null}
          </div>
          <div className="editor-top-actions">
            <HeaderActions className="header-actions" docs="racks" backHref={RACKS_HOME} backLabel="Back to rack elevation" />
            <EditorMoreMenu
              items={[
                { id: "template", label: "Create as template", disabled: !doc, onSelect: openCreateTemplate },
                { id: "history", label: "History", disabled: !doc, onSelect: openHistory },
                { id: "bookmark", label: bookmarkOn ? "Remove bookmark" : "Bookmark", disabled: !doc, onSelect: toggleBookmark },
              ]}
            />
            <CableExportMenu disabled={!doc} items={RACKS_EXPORTS} onSelect={chooseExport} />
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
            <RackTags doc={doc} readOnly={readOnly} onChange={setDoc} />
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
            {docBytes > 7_000_000 ? (
              <p className="cable-note" role="status">
                This rack elevation is close to the 8 MB save limit.
              </p>
            ) : null}
          </>
        ) : null}
        {error ? (
          <div className="error-banner" role="alert">
            {error}
          </div>
        ) : null}
        {notice ? (
          <p className="status-banner" role="status">
            {notice}
          </p>
        ) : null}
        {renameNotice ? (
          <div className="status-banner banner-row" role="status">
            <p>{renameNotice}</p>
            <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setRenameNotice("")}>
              ×
            </button>
          </div>
        ) : null}
        {finderNotice ? (
          <div className="status-banner banner-row" role="status">
            <p>{finderNotice}</p>
            <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setFinderNotice("")}>
              ×
            </button>
          </div>
        ) : null}
        {gapShown && view === "elevation" && !presenting ? (
          <div className="status-banner banner-row" role="status">
            <p>
              {gapShown.rack} has {gapShown.units}U free, {gapLabel(gapShown)}. It is outlined in green below.
            </p>
            <button type="button" className="banner-dismiss" aria-label="Stop showing the gap" onClick={() => setShownGap(null)}>
              ×
            </button>
          </div>
        ) : null}
        {templateNotice ? (
          <div className="editor-banner" role="status">
            <div>{templateNotice}</div>
            <div className="editor-banner-actions">
              <Link className="btn btn-primary" to="/templates?category=User%20created#template-user-created">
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
            confirmLabel={templateSaving ? "Saving…" : "Save template"}
            onClose={() => setTemplateDialog(false)}
            onConfirm={() => void saveAsTemplate(false)}
          >
            <p className="dialog-note">
              This saves a copy of the rack elevation as it is now. The original file is not changed.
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
            <label htmlFor="racks-template-name">Name</label>
            <input id="racks-template-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
            <label htmlFor="racks-template-description">Description</label>
            <input
              id="racks-template-description"
              value={templateDescription}
              onChange={(event) => setTemplateDescription(event.target.value)}
            />
            <label htmlFor="racks-template-tags">Tags</label>
            <input
              id="racks-template-tags"
              value={templateTags}
              onChange={(event) => setTemplateTags(event.target.value)}
              placeholder="datacenter, row-a"
            />
            <p className="file-name-hint">Category: User created</p>
          </Modal>
        ) : null}
        {doc ? (
          <div className="cable-views">
            <div className="runbook-view-tabs" role="tablist" aria-label="Rack elevation view">
              {RACK_VIEWS.map((item) => (
                <button
                  key={item.id}
                  id={`racks-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={view === item.id}
                  aria-controls={`racks-panel-${item.id}`}
                  tabIndex={view === item.id ? 0 : -1}
                  className={view === item.id ? "btn is-selected" : "btn"}
                  onClick={() => setView(item.id)}
                  onKeyDown={onViewKey}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <RackSummaryLine doc={doc} />
            <button
              type="button"
              className={usageOpen ? "btn is-selected" : "btn"}
              aria-expanded={usageOpen}
              aria-controls="rack-where-used"
              onClick={() => setUsageOpen((open) => !open)}
            >
              Where used
            </button>
            <button type="button" className="btn" aria-keyshortcuts="F5" aria-label="Present" onClick={() => setPresenting(true)}>
              Present
            </button>
          </div>
        ) : readError ? null : (
          <p className="reference-hint">Opening rack elevation…</p>
        )}
        {doc && usageOpen && !presenting ? (
          <div id="rack-where-used" className="linked-use-wrap">
            <RackCableWhereUsed path={path} devices={deviceUse.usage} devicesError={deviceUse.error} onRefresh={() => refreshUses()} />
          </div>
        ) : null}
        {doc && presenting ? (
          <RackPresent doc={doc} title={visibleStem} view={elevationView} onExit={() => setPresenting(false)} />
        ) : doc ? (
          <div
            className={readOnly ? "cable-stage is-readonly" : "cable-stage"}
            id={`racks-panel-${view}`}
            role="tabpanel"
            aria-labelledby={`racks-tab-${view}`}
          >
            {view === "elevation" ? (
              <RackElevationView doc={doc} view={elevationView} onView={setElevationView} menuFor={drawingMenu} onChange={readOnly ? undefined : setDoc} highlight={gapShown} onFindSpace={() => setFinder("space")} />
            ) : view === "site" ? (
              <RackSite
                key={linkKey}
                doc={doc}
                readOnly={readOnly}
                openField={openAt?.view === "site" ? openAt.field : ""}
                onOpened={clearOpenAt}
                onChange={readOnly ? () => undefined : setDoc}
              />
            ) : (
              <>
                <RackTableGrid
                  key={linkKey}
                  doc={doc}
                  table={view}
                  readOnly={readOnly}
                  onChange={readOnly ? () => undefined : applyEdit}
                  onCellDraft={noteCell}
                  onImpact={openImpact}
                  planWarnings={planWarnings}
                  portUse={portUse.usage}
                  portUseError={portUse.error}
                  openAt={openAt?.view === view ? openAt : null}
                  onOpened={clearOpenAt}
                  portDevice={portDevice}
                  onPortDevice={(id) => {
                    setPortDevice(id);
                    setView("ports");
                  }}
                  onAddPorts={setAddPortsTo}
                  onFindPort={() => setFinder("port")}
                  onFindSpace={() => setFinder("space")}
                />
                {view === "pdus" ? <RackTotalsTable doc={doc} /> : null}
              </>
            )}
          </div>
        ) : null}
        {doc && printing ? (
          <PrintSheet
            title={racksTitle({ ...doc, name: exportStem })}
            subtitle={racksSubtitle(doc)}
            sections={racksPrintSections(doc, elevationView)}
            onDone={endPrint}
          />
        ) : null}
        {doc && !readOnly && addPortsTo !== null ? (
          <AddPortsDialog
            doc={doc}
            deviceId={addPortsTo}
            onAdd={(next, id) => {
              applyEdit(next);
              setPortDevice(id);
              setView("ports");
              setAddPortsTo(null);
            }}
            onClose={() => setAddPortsTo(null)}
          />
        ) : null}
        {doc && finder === "port" ? (
          <FindPortDialog
            doc={doc}
            usage={portUse.usage}
            usageError={portUse.error}
            initialDevice={view === "ports" ? portDevice : ""}
            readOnly={readOnly}
            onReserve={(ids, description) => {
              applyEdit(reservePorts(doc, ids, description));
              setFinderNotice(`Reserved ${plural(ids.length, "port")}.`);
              setFinder("");
              setView("ports");
            }}
            onOpen={(row) => {
              setFinder("");
              goTo({ view: "ports", row, field: "status" });
            }}
            onClose={() => setFinder("")}
          />
        ) : null}
        {doc && finder === "space" ? (
          <FindSpaceDialog
            doc={doc}
            readOnly={readOnly}
            onShow={(gap, face) => {
              setFinder("");
              setShownGap({ doc, gap });
              setElevationView({ face, row: "", rackId: gap.rackId });
              setView("elevation");
            }}
            onAdd={(gap, query) => {
              const added = addDeviceInGap(doc, gap, query);
              applyEdit(added.document);
              setFinderNotice(`Added a Planned device in ${gap.rack} at U${gap.position}. Give it a name and a role.`);
              setFinder("");
              goTo({ view: "devices", row: added.id, field: "name" });
            }}
            onClose={() => setFinder("")}
          />
        ) : null}
        {heldDialog}
        {renamePrompt ? (
          <DeviceRenameDialog
            renames={renamePrompt.renames}
            onUpdate={(picked) => void renameEverywhere(picked)}
            onDocumentOnly={renameHereOnly}
            onCancel={closeRenamePrompt}
          />
        ) : null}
        {takeoverOpen ? <TakeoverDialog onClose={() => setTakeoverOpen(false)} onConfirm={() => void confirmTakeover()} /> : null}
        {historyOpen && path ? (
          <Suspense fallback={null}>
            <HistoryDialog
              path={path}
              lockToken={historyToken}
              canRestore={!readOnly}
              subject="rack elevation"
              onEscalate={escalateToRunbook}
              onClose={() => setHistoryOpen(false)}
              onRestored={(file) => {
                let parsed: RackElevationDocument | null = null;
                try {
                  parsed = normalizeRackElevation(JSON.parse(file.content));
                } catch {
                  parsed = null;
                }
                if (parsed) {
                  setDoc(parsed);
                  setSavedJson(JSON.stringify(parsed));
                  setHash(file.hash);
                  setSaveState("saved");
                }
                setHistoryOpen(false);
                onSaved();
              }}
            />
          </Suspense>
        ) : null}
        {nameClash ? (
          <div className="modal-backdrop" role="presentation">
            <form
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="racks-name-title"
              onSubmit={(event) => {
                event.preventDefault();
                void save("copy", copyName);
              }}
            >
              <h3 id="racks-name-title">Choose another name</h3>
              <p>{nameClash} This rack elevation is not saved over that file.</p>
              <label className="cable-field">
                Save as
                <input value={copyName} onChange={(event) => setCopyName(event.target.value)} />
              </label>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setNameClash("")}>
                  Keep editing
                </button>
                <button type="submit" className="btn btn-primary">
                  Save as this name
                </button>
              </div>
            </form>
          </div>
        ) : null}
        {conflict ? (
          <div className="modal-backdrop" role="presentation">
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="racks-conflict-title">
              <h3 id="racks-conflict-title">Rack elevation changed</h3>
              <p>
                {conflict}{" "}
                {readOnly ? presenceText : "Overwrite keeps the previous file in Trash. Save as a copy leaves that file alone."}
              </p>
              <label className="cable-field">
                Copy name
                <input value={copyName} onChange={(event) => setCopyName(event.target.value)} />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setConflict("");
                    setReloadKey((value) => value + 1);
                    refreshUses();
                  }}
                >
                  Reload
                </button>
                <button type="button" className="btn" onClick={() => void save("copy", copyName)}>
                  Save as a copy
                </button>
                <button type="button" className="btn" onClick={() => void keepMineAndReload()}>
                  Reload and keep mine as a copy
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={readOnly}
                  title={readOnly ? presenceText : undefined}
                  onClick={() => void save("overwrite")}
                >
                  Overwrite
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function RackTags({
  doc,
  readOnly,
  onChange,
}: {
  doc: RackElevationDocument;
  readOnly: boolean;
  onChange: (doc: RackElevationDocument) => void;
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
          <button key={tag} type="button" className="tag-chip" disabled={readOnly} onClick={() => setTags(tags.filter((item) => item !== tag))}>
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
