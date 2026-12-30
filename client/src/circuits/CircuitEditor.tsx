import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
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
import { LinkedIdRetagDialog } from "../components/LinkedIdRetagDialog";
import { LinkedIdWhereUsed } from "../components/LinkedIdWhereUsed";
import { useHeldEdit } from "../hooks/useHeldEdit";
import { useLinkedIdUsage } from "../hooks/useLinkedIdUsage";
import { circuitIdRows, changedId, pickedRetags, retagSummary, usedIdChanges, type UsedIdChange } from "../lib/linkedIdChanges";
import { EditorLockBanner, TakeoverDialog } from "../components/EditorLockBanner";
import { SyncOpenBanner } from "../components/SyncOpenBanner";
import { TagCombobox } from "../components/TagCombobox";
import { CableExportMenu, type CableExportId } from "../cable/CableExportMenu";
import { CABLE_AUTOSAVE_MS, CABLE_AUTOSAVE_PAUSED, cableSaveShouldRetry } from "../cable/autosave";
import { bookmarkPaths, normalizeBookmarks } from "../lib/bookmarks";
import { circuitRenameMessage } from "../lib/circuitLibrary";
import { CIRCUITS_HOME, circuitInventoryEditHref, circuitInventoryFileName } from "../lib/circuitPaths";
import { CIRCUIT_EXPORTS, circuitEditorCommands } from "../lib/circuitCommands";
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
import { addCircuit, updateCircuit } from "../../../server/src/circuits/grid.ts";
import {
  DEFAULT_INVENTORY_NAME,
  normalizeCircuitInventory,
  type CircuitInventoryDocument,
} from "../../../server/src/circuits/model.ts";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle, presentTitle } from "../lib/pageTitle";
import { withLinkUpdate } from "../lib/linkPrompts";
import { registerCommands } from "../lib/commands";
import { displayName, parentPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import { readFailureMessage } from "../lib/readError";
import { saveStatusLabel } from "../lib/saveStatus";
import { downloadCircuitShareDocument } from "../lib/shareCircuits";
import { useCircuitEnds } from "../hooks/useCircuitEnds";
import { CircuitGrid, CircuitSummary } from "./CircuitGrid";
import { CircuitPresent } from "./CircuitPresent";
import { downloadCircuitCsv, downloadCircuitJson, downloadCircuitPdf } from "./download";
import { ExportColumnsDialog } from "../components/ExportColumnsDialog";
import { PrintSheet } from "../components/PrintSheet";
import { useOpenAt } from "../lib/openAt";
import { circuitRowsForColumns } from "../../../server/src/circuits/csv.ts";
import { CIRCUIT_COLUMNS, CIRCUIT_EXPORT_SUGGESTED } from "../../../server/src/circuits/model.ts";

const HistoryDialog = lazy(() => import("../components/HistoryDialog").then((mod) => ({ default: mod.HistoryDialog })));

type PendingCell = { circuitId: string; column: string; value: string };

function documentWithPending(
  current: CircuitInventoryDocument | null,
  pending: PendingCell | null,
): CircuitInventoryDocument | null {
  if (!current || !pending) return current;
  return updateCircuit(current, pending.circuitId, pending.column, pending.value);
}

function documentIsUnsaved(current: CircuitInventoryDocument | null, pending: PendingCell | null, saved: string): boolean {
  const effective = documentWithPending(current, pending);
  return effective != null && saved !== "" && JSON.stringify(effective) !== saved;
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || DEFAULT_INVENTORY_NAME;
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}

type ColumnExportId = "csv" | "pdf" | "print" | "html";

/** Exports that ask which columns to include, with the dialog's title and confirm button. */
const COLUMN_EXPORTS: Record<ColumnExportId, { label: string; confirm: string }> = {
  csv: { label: "CSV", confirm: "Export CSV" },
  pdf: { label: "PDF", confirm: "Export PDF" },
  print: { label: "Print", confirm: "Print" },
  html: { label: "Share (HTML)", confirm: "Share" },
};

function isColumnExport(id: CableExportId): id is ColumnExportId {
  return id in COLUMN_EXPORTS;
}

/**
 * One circuit inventory. It saves the way a cable map does: an edit lock, autosave after a short pause,
 * and a conflict dialog when the file on disk changed.
 */
export function CircuitEditor({
  filePath,
  bookmarked = false,
  exitHref = CIRCUITS_HOME,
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
  const [doc, setDoc] = useState<CircuitInventoryDocument | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const circuitEnds = useCircuitEnds(path);
  const [presenting, setPresenting] = useState(() => searchParams.get("present") === "1");
  const { openAt, linkKey, clearOpenAt } = useOpenAt();
  // The export waiting on the column dialog, and the columns of a print in progress.
  const [columnExport, setColumnExport] = useState<ColumnExportId | null>(null);
  const [printColumns, setPrintColumns] = useState<string[] | null>(null);
  const endPrint = useCallback(() => setPrintColumns(null), []);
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
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const flushTail = useRef(Promise.resolve());
  const linkedUse = useLinkedIdUsage("circuit", path);
  const refreshUsage = linkedUse.refresh;
  const usageRef = linkedUse.usageRef;
  const applyEditRef = useRef<(proposed: CircuitInventoryDocument) => void>(() => undefined);
  /** This page has its edit lock, or an answer that it cannot. An ID change saved before then would be skipped. */
  const lockSettled = !path || lockHeld || readOnly || presence !== null;
  const { mustWait, hold, dialog: heldDialog } = useHeldEdit(linkedUse.settled && lockSettled, () => {
    pendingCell.current = null;
    setPendingEdit(null);
  });
  const [usageOpen, setUsageOpen] = useState(false);
  const [usedPrompt, setUsedPrompt] = useState<{ next: CircuitInventoryDocument; changes: UsedIdChange[] } | null>(null);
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
  const noteCell = useCallback((circuitId: string, column: string, value: string, committed: string) => {
    const current = pendingCell.current;
    const next =
      value === committed
        ? current?.circuitId === circuitId && current.column === column
          ? null
          : current
        : { circuitId, column, value };
    const kept = documentIsUnsaved(docRef.current, next, savedJsonRef.current) ? next : null;
    pendingCell.current = kept;
    setPendingEdit(kept);
  }, []);

  /** Grid edits come through here. A circuit ID that other documents use asks whether to update them first. */
  const applyEdit = useCallback(
    (proposed: CircuitInventoryDocument) => {
      const before = docRef.current;
      if (!before || readOnlyRef.current) return;
      const changed = changedId(circuitIdRows(before), circuitIdRows(proposed));
      if (mustWait(changed !== "")) {
        hold(changed, () => applyEditRef.current(proposed));
        return;
      }
      const changes = usedIdChanges(circuitIdRows(before), circuitIdRows(proposed), usageRef.current);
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
    void api
      .readCircuitInventory(filePath)
      .then(
        (loaded) => {
          if (dead) return;
          setDoc(loaded.document);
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
                setPresence({ path, message: lockStatusNote("circuit inventory", err instanceof ApiError ? err : {}) });
              },
            );
          }, every);
        },
        (err: unknown) => {
          if (dead) return;
          lockTokenRef.current = null;
          setLockHeld(false);
          const message = lockStatusNote(
            "circuit inventory",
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
    const target = copyName || circuitInventoryFileName(`${doc.name} copy`);
    try {
      const saved = await api.writeCircuitInventory(target, copy, { lockToken: target === path ? lockTokenRef.current : null });
      setNotice(`Saved your edits as ${saved.path}. Reloaded the other copy.`);
      setConflict("");
      setReloadKey((value) => value + 1);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || circuitInventoryFileName(`${doc.name} 2`));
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
        name: mode === "copy" ? copyDisplayName(doc.name) : doc.name || DEFAULT_INVENTORY_NAME,
      };
      const target =
        mode === "copy"
          ? copyPath || copyName || circuitInventoryFileName(`${doc.name} copy`)
          : path || circuitInventoryFileName(doc.name);
      try {
        const saved = await api.writeCircuitInventory(target, document, {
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
          navigate(circuitInventoryEditHref(saved.path), { replace: true, state: { savedNotice } });
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
          setNameClash(err.message);
          setCopyName(err.suggestedPath || circuitInventoryFileName(`${doc.name} 2`));
        } else if (err instanceof ApiError && err.status === 409) {
          setConflict(CABLE_AUTOSAVE_PAUSED);
          setCopyName(circuitInventoryFileName(`${doc.name} copy`));
          setSaveState("paused");
        } else if (err instanceof ApiError && err.status === 423) {
          setReadOnly(true);
          setLockHeld(false);
          lockTokenRef.current = null;
          setConflict("");
          setPresence({ path, message: lockStatusNote("circuit inventory", err) });
          setSaveState("error");
        } else setError(err instanceof Error ? err.message : "Could not save that circuit inventory.");
      } finally {
        setBusy(false);
      }
    },
    [copyName, doc, filePath, hash, navigate, onSaved, path, refreshUsage],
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
        const candidate = updateCircuit(current, pending.circuitId, pending.column, pending.value);
        // A typed circuit ID that diagrams use waits in its cell; the question opens when the cell is left.
        if (!mustWait(changedId(circuitIdRows(current), circuitIdRows(candidate)) !== "") && usedIdChanges(circuitIdRows(current), circuitIdRows(candidate), usageRef.current).length === 0) {
          current = candidate;
          pendingCell.current = null;
          setPendingEdit(null);
          docRef.current = current;
          setDoc(current);
        }
      }
      if (!currentPath || !current || readOnlyRef.current || !lockHeldRef.current || conflictRef.current) return;
      if (!normalizeCircuitInventory(current)) {
        setSaveState("error");
        return;
      }
      const body = JSON.stringify(current);
      if (body === savedJsonRef.current) return;
      setSaveState("saving");
      try {
        const saved = await api.writeCircuitInventory(currentPath, current, {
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
          setCopyName(circuitInventoryFileName(`${current.name} copy`));
          setSaveState("paused");
          return;
        }
        if (err instanceof ApiError && err.status === 423) {
          lockTokenRef.current = null;
          setLockHeld(false);
          setReadOnly(true);
          setPresence({ path: currentPath, message: lockStatusNote("circuit inventory", err) });
          setSaveState("error");
          return;
        }
        setSaveState("error");
        setNotice("Could not save that circuit inventory. Retrying.");
        const status = err instanceof ApiError ? err.status : null;
        if (cableSaveShouldRetry(status)) {
          retryRef.current += 1;
          window.setTimeout(() => {
            void flushRef.current();
          }, CABLE_AUTOSAVE_MS * Math.min(retryRef.current, 4));
        }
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

  /** Save the inventory with the new IDs, then rewrite the old ones in the checked documents. */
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
      setError("The circuit inventory was not saved, so no other document was changed. Save the inventory, then change the circuit ID again.");
      return;
    }
    try {
      const result = await api.retagLinkedIds("circuit", target, pickedRetags(changes, picked));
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
        const loaded = await api.readCircuitInventory(path);
        const parsed = normalizeCircuitInventory(loaded.document);
        if (parsed) {
          setDoc(parsed);
          setSavedJson(JSON.stringify(parsed));
          setHash(loaded.hash);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setPresence({ path, message: stillHeldNote(err.lock, "circuit inventory") });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const shownPath = path || filePath;
  const visibleStem = shownPath ? displayName(shownPath) : doc?.name || DEFAULT_INVENTORY_NAME;
  usePageTitle(presenting ? presentTitle(visibleStem) : pageTitle(visibleStem));
  const pillState = !readOnly && dirty && path && !conflict && !nameClash && saveState !== "paused" ? "saving" : saveState;
  const saveLabel = saveStatusLabel(pillState, readOnly);
  const exportStem = path ? displayName(path) : doc?.name || "circuit-inventory";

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
    const rejected = circuitRenameMessage(renameValue);
    if (rejected) {
      setError(rejected);
      return;
    }
    const stem = renameValue.trim().replace(/\.circuits\.json$/i, "");
    if (!path) {
      if (stem !== doc.name) setDoc({ ...doc, name: stem });
      return;
    }
    if (stem === displayName(path)) return;
    const to = parentPath(path) ? `${parentPath(path)}/${stem}.circuits.json` : `${stem}.circuits.json`;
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
      navigate(circuitInventoryEditHref(result.path), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename that circuit inventory.");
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
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that circuit inventory."),
    );
  };

  // JSON is the inventory file itself, so it is always whole. The other exports ask for columns first.
  const chooseExport = (id: CableExportId) => {
    if (!doc) return;
    if (id === "json") downloadCircuitJson(doc, exportStem);
    else if (isColumnExport(id)) setColumnExport(id);
  };

  const runColumnExport = (id: ColumnExportId, columns: string[]) => {
    setColumnExport(null);
    if (!doc || columns.length === 0) return;
    if (id === "csv") downloadCircuitCsv(doc, exportStem, columns);
    else if (id === "pdf") {
      void downloadCircuitPdf(doc, exportStem, columns).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not export the PDF.");
      });
    } else if (id === "print") setPrintColumns(columns);
    else {
      try {
        downloadCircuitShareDocument({ ...doc, name: exportStem }, columns);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not share that circuit inventory.");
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
      await api.createCircuitTemplate({
        name: templateName.trim() || visibleStem,
        description: templateDescription,
        tags: templateTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        document: doc,
        replace,
      });
      setTemplateDialog(false);
      setTemplateNotice("Saved as a circuit inventory template.");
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
    route: "circuits",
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
      circuitEditorCommands({
        saved: Boolean(path),
        readOnly,
        onHistory: openHistory,
        onCreateTemplate: openCreateTemplate,
        onPresent: () => startPresentation(() => setPresenting(true)),
        onRename: startRename,
        onBookmark: toggleBookmark,
        onExport: (id) => chooseExport(id),
        onAddRow: () => {
          if (!doc || readOnly) return;
          setDoc(addCircuit(doc));
        },
      }),
    );
  });

  return (
    <div className="editor-layout">
      <div className={`cable-editor-frame cable-editor circuit-editor${presenting ? " is-presenting" : ""}`}>
        <header className="editor-top">
          <div className="editor-top-title">
            <Link to={exitHref} aria-label={parentPath(shownPath) ? "Back to folder" : "Back to circuit inventory"}>
              <Brand compact />
            </Link>
            <EditorBreadcrumb
              filePath={shownPath || `${visibleStem}.circuits.json`}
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
            <HeaderActions className="header-actions" docs="circuits" backHref={CIRCUITS_HOME} backLabel="Back to circuit inventory" />
            <EditorMoreMenu
              items={[
                { id: "template", label: "Create as template", disabled: !doc, onSelect: openCreateTemplate },
                { id: "history", label: "History", disabled: !doc, onSelect: openHistory },
                { id: "bookmark", label: bookmarkOn ? "Remove bookmark" : "Bookmark", disabled: !doc, onSelect: toggleBookmark },
              ]}
            />
            <CableExportMenu disabled={!doc} schedule items={CIRCUIT_EXPORTS} onSelect={chooseExport} />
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
            <CircuitTags doc={doc} readOnly={readOnly} onChange={setDoc} />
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
                This inventory is close to the 8 MB save limit.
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
              This saves a copy of the circuit inventory as it is now. The original file is not changed.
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
            <label htmlFor="circuit-template-name">Name</label>
            <input id="circuit-template-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
            <label htmlFor="circuit-template-description">Description</label>
            <input
              id="circuit-template-description"
              value={templateDescription}
              onChange={(event) => setTemplateDescription(event.target.value)}
            />
            <label htmlFor="circuit-template-tags">Tags</label>
            <input
              id="circuit-template-tags"
              value={templateTags}
              onChange={(event) => setTemplateTags(event.target.value)}
              placeholder="branch, wan"
            />
            <p className="file-name-hint">Category: User created</p>
          </Modal>
        ) : null}
        {doc ? (
          <div className="cable-views">
            <CircuitSummary doc={doc} />
            <button
              type="button"
              className={usageOpen ? "btn is-selected" : "btn"}
              aria-expanded={usageOpen}
              aria-controls="circuit-where-used"
              onClick={() => setUsageOpen((open) => !open)}
            >
              Where used
            </button>
            <button type="button" className="btn" aria-keyshortcuts="F5" aria-label="Present" onClick={() => setPresenting(true)}>
              Present
            </button>
          </div>
        ) : readError ? null : (
          <p className="reference-hint">Opening circuit inventory…</p>
        )}
        {doc && usageOpen && !presenting ? (
          <div id="circuit-where-used" className="linked-use-wrap">
            <LinkedIdWhereUsed
              kind="circuit"
              usage={linkedUse.usage}
              loading={linkedUse.loading}
              error={linkedUse.error}
              saved={Boolean(path)}
              path={path}
              onRefresh={() => refreshUsage()}
              circuits={doc?.circuits ?? []}
            />
          </div>
        ) : null}
        {doc && presenting ? (
          <CircuitPresent doc={doc} title={visibleStem} onExit={() => setPresenting(false)} />
        ) : doc ? (
          <div className={readOnly ? "cable-stage is-readonly" : "cable-stage"}>
            <CircuitGrid
              key={linkKey}
              doc={doc}
              readOnly={readOnly}
              onChange={readOnly ? () => undefined : applyEdit}
              onCellDraft={noteCell}
              onImpact={openImpact && ((id) => openImpact("circuit", id))}
              ends={circuitEnds}
              openAt={openAt}
              onOpened={clearOpenAt}
            />
          </div>
        ) : null}
        {doc && columnExport ? (
          <ExportColumnsDialog
            exportLabel={COLUMN_EXPORTS[columnExport].label}
            confirmLabel={COLUMN_EXPORTS[columnExport].confirm}
            columns={CIRCUIT_COLUMNS}
            suggested={CIRCUIT_EXPORT_SUGGESTED}
            onClose={() => setColumnExport(null)}
            onConfirm={(columns) => runColumnExport(columnExport, columns)}
          />
        ) : null}
        {doc && printColumns ? (
          <PrintSheet
            title={exportStem}
            sections={[{ heading: "Circuits", table: circuitRowsForColumns(doc, printColumns), emptyText: "No circuits yet." }]}
            onDone={endPrint}
          />
        ) : null}
        {heldDialog}
        {usedPrompt ? (
          <LinkedIdRetagDialog
            document="circuit inventory"
            changes={usedPrompt.changes}
            onUpdate={(picked) => void updateDocuments(picked)}
            onDocumentOnly={changeDocumentOnly}
            onCancel={cancelUsed}
          />
        ) : null}
        {takeoverOpen ? <TakeoverDialog onClose={() => setTakeoverOpen(false)} onConfirm={() => void confirmTakeover()} /> : null}
        {historyOpen && path ? (
          <Suspense fallback={null}>
            <HistoryDialog
              path={path}
              lockToken={historyToken}
              canRestore={!readOnly}
              subject="circuit inventory"
              onEscalate={escalateToRunbook}
              onClose={() => setHistoryOpen(false)}
              onRestored={(file) => {
                let parsed: CircuitInventoryDocument | null = null;
                try {
                  parsed = normalizeCircuitInventory(JSON.parse(file.content));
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
                refreshUsage();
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
              aria-labelledby="circuit-name-title"
              onSubmit={(event) => {
                event.preventDefault();
                void save("copy", copyName);
              }}
            >
              <h3 id="circuit-name-title">Choose another name</h3>
              <p>{nameClash} This inventory is not saved over that file.</p>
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
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="circuit-conflict-title">
              <h3 id="circuit-conflict-title">Circuit inventory changed</h3>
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

function CircuitTags({
  doc,
  readOnly,
  onChange,
}: {
  doc: CircuitInventoryDocument;
  readOnly: boolean;
  onChange: (doc: CircuitInventoryDocument) => void;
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
