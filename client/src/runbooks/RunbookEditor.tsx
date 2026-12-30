import { lazy, Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { currentFullscreen, requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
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
import { runbookRenameMessage } from "../lib/runbookLibrary";
import { RUNBOOKS_HOME, runbookEditHref, runbookFileName } from "../lib/runbookPaths";
import { RUNBOOK_EXPORTS, runbookEditorCommands } from "../lib/runbookCommands";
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
import { addStep, updateStep } from "../../../server/src/runbooks/grid.ts";
import {
  DEFAULT_RUNBOOK_NAME,
  normalizeRunbook,
  type RunbookDocument,
} from "../../../server/src/runbooks/model.ts";
import { clearRunRecord, hasRunRecord } from "../../../server/src/runbooks/run.ts";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { useStepTargets } from "../hooks/useStepTargets";
import { pageTitle, presentTitle } from "../lib/pageTitle";
import { withLinkUpdate } from "../lib/linkPrompts";
import { confirmChoice } from "../lib/confirmChoice";
import { registerCommands } from "../lib/commands";
import { displayName, parentPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import { readFailureMessage } from "../lib/readError";
import { saveStatusLabel } from "../lib/saveStatus";
import { downloadRunbookShareDocument } from "./shareRunbooks";
import { RunbookStepSummary, StepGrid } from "./StepGrid";
import { RunbookRecord } from "./RunbookRecord";
import { RunbookRun } from "./RunbookRun";
import { RunbookPresent } from "./RunbookPresent";
import {
  downloadRunbookCsv,
  downloadRunbookJson,
  downloadRunbookMarkdown,
  downloadRunbookPdf,
  runbookPrintSections,
  runbookTitle,
} from "./download";
import { PrintSheet } from "../components/PrintSheet";
import { useOpenAt } from "../lib/openAt";

type RunbookView = "record" | "steps" | "run";

const RUNBOOK_VIEWS: { id: RunbookView; label: string }[] = [
  { id: "record", label: "Change record" },
  { id: "steps", label: "Steps" },
  { id: "run", label: "Run" },
];

function viewFromParam(value: string | null | undefined): RunbookView {
  return RUNBOOK_VIEWS.find((item) => item.id === value)?.id ?? "record";
}

const HistoryDialog = lazy(() => import("../components/HistoryDialog").then((mod) => ({ default: mod.HistoryDialog })));

type PendingCell = { stepId: string; column: string; value: string };

function documentWithPending(
  current: RunbookDocument | null,
  pending: PendingCell | null,
): RunbookDocument | null {
  if (!current || !pending) return current;
  return updateStep(current, pending.stepId, pending.column, pending.value);
}

function documentIsUnsaved(current: RunbookDocument | null, pending: PendingCell | null, saved: string): boolean {
  const effective = documentWithPending(current, pending);
  return effective != null && saved !== "" && JSON.stringify(effective) !== saved;
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || DEFAULT_RUNBOOK_NAME;
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}

/**
 * One change runbook. It saves the way a cable map does: an edit lock, autosave after a short pause,
 * and a conflict dialog when the file on disk changed.
 */
export function RunbookEditor({
  filePath,
  bookmarked = false,
  exitHref = RUNBOOKS_HOME,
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
  const [doc, setDoc] = useState<RunbookDocument | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [presenting, setPresenting] = useState(() => searchParams.get("present") === "1");
  const [printing, setPrinting] = useState(false);
  const endPrint = useCallback(() => setPrinting(false), []);
  const [view, setView] = useState<RunbookView>(() => viewFromParam(searchParams.get("view")));
  const { openAt, linkKey, clearOpenAt } = useOpenAt((place) => setView(viewFromParam(place.view)));
  const onViewKey = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const index = RUNBOOK_VIEWS.findIndex((item) => item.id === view);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % RUNBOOK_VIEWS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + RUNBOOK_VIEWS.length) % RUNBOOK_VIEWS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = RUNBOOK_VIEWS.length - 1;
    else return;
    event.preventDefault();
    const target = RUNBOOK_VIEWS[next]!;
    setView(target.id);
    document.getElementById(`runbook-tab-${target.id}`)?.focus();
  };
  const viewNamed = useRef(searchParams.get("view") !== null);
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
  const noteCell = useCallback((stepId: string, column: string, value: string, committed: string) => {
    const current = pendingCell.current;
    const next =
      value === committed
        ? current?.stepId === stepId && current.column === column
          ? null
          : current
        : { stepId, column, value };
    const kept = documentIsUnsaved(docRef.current, next, savedJsonRef.current) ? next : null;
    pendingCell.current = kept;
    setPendingEdit(kept);
  }, []);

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
      .readRunbook(filePath)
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
          // A change that is under way opens where it was left, unless a link names a tab.
          if (!viewNamed.current && loaded.document.fields.actualStart.trim() && !loaded.document.fields.actualEnd.trim()) setView("run");
          viewNamed.current = true;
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
                setPresence({ path, message: lockStatusNote("change runbook", err instanceof ApiError ? err : {}) });
              },
            );
          }, every);
        },
        (err: unknown) => {
          if (dead) return;
          lockTokenRef.current = null;
          setLockHeld(false);
          const message = lockStatusNote(
            "change runbook",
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
    const target = copyName || runbookFileName(`${doc.name} copy`);
    try {
      const saved = await api.writeRunbook(target, copy, { lockToken: target === path ? lockTokenRef.current : null });
      setNotice(`Saved your edits as ${saved.path}. Reloaded the other copy.`);
      setConflict("");
      setReloadKey((value) => value + 1);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || runbookFileName(`${doc.name} 2`));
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
        name: mode === "copy" ? copyDisplayName(doc.name) : doc.name || DEFAULT_RUNBOOK_NAME,
      };
      const target =
        mode === "copy"
          ? copyPath || copyName || runbookFileName(`${doc.name} copy`)
          : path || runbookFileName(doc.name);
      try {
        const saved = await api.writeRunbook(target, document, {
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
          navigate(runbookEditHref(saved.path), { replace: true, state: { savedNotice } });
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
          setNameClash(err.message);
          setCopyName(err.suggestedPath || runbookFileName(`${doc.name} 2`));
        } else if (err instanceof ApiError && err.status === 409) {
          setConflict(CABLE_AUTOSAVE_PAUSED);
          setCopyName(runbookFileName(`${doc.name} copy`));
          setSaveState("paused");
        } else if (err instanceof ApiError && err.status === 423) {
          setReadOnly(true);
          setLockHeld(false);
          lockTokenRef.current = null;
          setConflict("");
          setPresence({ path, message: lockStatusNote("change runbook", err) });
          setSaveState("error");
        } else setError(err instanceof Error ? err.message : "Could not save that change runbook.");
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
        current = updateStep(current, pending.stepId, pending.column, pending.value);
        pendingCell.current = null;
        setPendingEdit(null);
        docRef.current = current;
        setDoc(current);
      }
      if (!currentPath || !current || readOnlyRef.current || !lockHeldRef.current || conflictRef.current) return;
      if (!normalizeRunbook(current)) {
        setSaveState("error");
        return;
      }
      const body = JSON.stringify(current);
      if (body === savedJsonRef.current) return;
      setSaveState("saving");
      try {
        const saved = await api.writeRunbook(currentPath, current, {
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
      } catch (err) {
        if (pathRef.current !== currentPath) return;
        if (err instanceof ApiError && err.status === 409 && err.code !== "exists") {
          const message = CABLE_AUTOSAVE_PAUSED;
          conflictRef.current = message;
          setConflict(message);
          setCopyName(runbookFileName(`${current.name} copy`));
          setSaveState("paused");
          return;
        }
        if (err instanceof ApiError && err.status === 423) {
          lockTokenRef.current = null;
          setLockHeld(false);
          setReadOnly(true);
          setPresence({ path: currentPath, message: lockStatusNote("change runbook", err) });
          setSaveState("error");
          return;
        }
        setSaveState("error");
        setNotice("Could not save that change runbook. Retrying.");
        const status = err instanceof ApiError ? err.status : null;
        if (cableSaveShouldRetry(status)) {
          retryRef.current += 1;
          window.setTimeout(() => {
            void flushRef.current();
          }, CABLE_AUTOSAVE_MS * Math.min(retryRef.current, 4));
        }
      }
    }
  }, [onSaved]);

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
  }, [busy, conflict, dirty, flushAutosave, hash, lockHeld, nameClash, path, readOnly]);

  /** A press on the Run tab is saved at once, not after the pause that typing waits for. */
  const saveNow = (next: RunbookDocument) => {
    if (readOnly) return;
    docRef.current = next;
    setDoc(next);
    void flushAutosave();
  };

  const clearRun = async () => {
    if (!doc || readOnly) return;
    const ok = await confirmChoice({
      title: "Clear run record?",
      message: "This clears the actual times, step statuses and results, the outcome, and the close notes, so the runbook is ready to plan again. The plan and the notes on each step stay. Version history keeps the runbook as it is now.",
      confirmLabel: "Clear run record",
      danger: true,
    });
    if (ok && docRef.current) saveNow(clearRunRecord(docRef.current));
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
        const loaded = await api.readRunbook(path);
        const parsed = normalizeRunbook(loaded.document);
        if (parsed) {
          setDoc(parsed);
          setSavedJson(JSON.stringify(parsed));
          setHash(loaded.hash);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setPresence({ path, message: stillHeldNote(err.lock, "change runbook") });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const shownPath = path || filePath;
  const visibleStem = shownPath ? displayName(shownPath) : doc?.name || DEFAULT_RUNBOOK_NAME;
  usePageTitle(presenting ? presentTitle(visibleStem) : pageTitle(visibleStem));
  const stepTargets = useStepTargets();
  const pillState = !readOnly && dirty && path && !conflict && !nameClash && saveState !== "paused" ? "saving" : saveState;
  const saveLabel = saveStatusLabel(pillState, readOnly);
  const exportStem = path ? displayName(path) : doc?.name || "change-runbook";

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
    const rejected = runbookRenameMessage(renameValue);
    if (rejected) {
      setError(rejected);
      return;
    }
    const stem = renameValue.trim().replace(/\.runbook\.json$/i, "");
    if (!path) {
      if (stem !== doc.name) setDoc({ ...doc, name: stem });
      return;
    }
    if (stem === displayName(path)) return;
    const to = parentPath(path) ? `${parentPath(path)}/${stem}.runbook.json` : `${stem}.runbook.json`;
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
      navigate(runbookEditHref(result.path), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename that change runbook.");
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
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that change runbook."),
    );
  };

  const chooseExport = (id: CableExportId) => {
    if (!doc) return;
    if (id === "markdown") downloadRunbookMarkdown(doc, exportStem);
    else if (id === "csv") downloadRunbookCsv(doc, exportStem);
    else if (id === "json") downloadRunbookJson(doc, exportStem);
    else if (id === "pdf") {
      void downloadRunbookPdf(doc, exportStem).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not export the PDF.");
      });
    } else if (id === "print") setPrinting(true);
    else if (id === "html") {
      try {
        downloadRunbookShareDocument({ ...doc, name: exportStem });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not share that change runbook.");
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
      await api.createRunbookTemplate({
        name: templateName.trim() || visibleStem,
        description: templateDescription,
        tags: templateTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        document: doc,
        replace,
      });
      setTemplateDialog(false);
      setTemplateNotice("Saved as a change runbook template.");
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
    route: "runbooks",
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
      runbookEditorCommands({
        saved: Boolean(path),
        readOnly,
        onHistory: openHistory,
        onCreateTemplate: openCreateTemplate,
        onPresent: () => startPresentation(() => setPresenting(true)),
        onRename: startRename,
        onBookmark: toggleBookmark,
        onExport: (id) => chooseExport(id),
        onRun: () => setView("run"),
        onAddRow: () => {
          if (!doc || readOnly) return;
          setDoc(addStep(doc));
          setView("steps");
        },
      }),
    );
  });

  return (
    <div className="editor-layout">
      <div className={`cable-editor-frame cable-editor runbook-editor${presenting ? " is-presenting" : ""}`}>
        <header className="editor-top">
          <div className="editor-top-title">
            <Link to={exitHref} aria-label={parentPath(shownPath) ? "Back to folder" : "Back to change runbook"}>
              <Brand compact />
            </Link>
            <EditorBreadcrumb
              filePath={shownPath || `${visibleStem}.runbook.json`}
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
            <HeaderActions className="header-actions" docs={view === "run" ? "runbookRun" : "runbooks"} backHref={RUNBOOKS_HOME} backLabel="Back to change runbook" />
            <EditorMoreMenu
              items={[
                { id: "template", label: "Create as template", disabled: !doc, onSelect: openCreateTemplate },
                { id: "clear-run", label: "Clear run record", disabled: !doc || readOnly || !hasRunRecord(doc), onSelect: () => void clearRun() },
                { id: "history", label: "History", disabled: !doc, onSelect: openHistory },
                { id: "bookmark", label: bookmarkOn ? "Remove bookmark" : "Bookmark", disabled: !doc, onSelect: toggleBookmark },
              ]}
            />
            <CableExportMenu disabled={!doc} schedule items={RUNBOOK_EXPORTS} onSelect={chooseExport} />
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
            <RunbookTags doc={doc} readOnly={readOnly} onChange={setDoc} />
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
                This runbook is close to the 8 MB save limit.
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
              This saves a copy of the change runbook as it is now, without actual times, step results, the outcome, or close notes. The original file is not changed.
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
            <label htmlFor="runbook-template-name">Name</label>
            <input id="runbook-template-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
            <label htmlFor="runbook-template-description">Description</label>
            <input
              id="runbook-template-description"
              value={templateDescription}
              onChange={(event) => setTemplateDescription(event.target.value)}
            />
            <label htmlFor="runbook-template-tags">Tags</label>
            <input
              id="runbook-template-tags"
              value={templateTags}
              onChange={(event) => setTemplateTags(event.target.value)}
              placeholder="maintenance, wan"
            />
            <p className="file-name-hint">Category: User created</p>
          </Modal>
        ) : null}
        {doc ? (
          <div className="cable-views">
            <div className="runbook-view-tabs" role="tablist" aria-label="Runbook view">
              {RUNBOOK_VIEWS.map((item) => (
                <button
                  key={item.id}
                  id={`runbook-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={view === item.id}
                  aria-controls={`runbook-panel-${item.id}`}
                  tabIndex={view === item.id ? 0 : -1}
                  className={view === item.id ? "btn is-selected" : "btn"}
                  onClick={() => setView(item.id)}
                  onKeyDown={onViewKey}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <RunbookStepSummary doc={doc} />
            <button type="button" className="btn" aria-keyshortcuts="F5" aria-label="Present" onClick={() => setPresenting(true)}>
              Present
            </button>
          </div>
        ) : readError ? null : (
          <p className="reference-hint">Opening change runbook…</p>
        )}
        {doc && presenting ? (
          <RunbookPresent doc={doc} title={visibleStem} onExit={() => setPresenting(false)} />
        ) : doc ? (
          <div
            className={readOnly ? "cable-stage is-readonly" : "cable-stage"}
            id={`runbook-panel-${view}`}
            role="tabpanel"
            aria-labelledby={`runbook-tab-${view}`}
          >
            {view === "record" ? (
              <RunbookRecord
                key={linkKey}
                doc={doc}
                readOnly={readOnly}
                openField={openAt?.view === "record" ? openAt.field : ""}
                onOpened={clearOpenAt}
                onChange={readOnly ? () => undefined : setDoc}
              />
            ) : view === "run" ? (
              <RunbookRun doc={doc} readOnly={readOnly} targets={stepTargets} onChange={readOnly ? () => undefined : setDoc} onPress={saveNow} />
            ) : (
              <StepGrid
                key={linkKey}
                doc={doc}
                readOnly={readOnly}
                onChange={readOnly ? () => undefined : setDoc}
                onCellDraft={noteCell}
                targets={stepTargets}
                openAt={openAt?.view === "steps" ? openAt : null}
                onOpened={clearOpenAt}
              />
            )}
          </div>
        ) : null}
        {doc && printing ? (
          <PrintSheet
            title={runbookTitle({ ...doc, name: exportStem })}
            subtitle="Method of procedure"
            sections={runbookPrintSections(doc)}
            onDone={endPrint}
          />
        ) : null}
        {takeoverOpen ? <TakeoverDialog onClose={() => setTakeoverOpen(false)} onConfirm={() => void confirmTakeover()} /> : null}
        {historyOpen && path ? (
          <Suspense fallback={null}>
            <HistoryDialog
              path={path}
              lockToken={historyToken}
              canRestore={!readOnly}
              subject="change runbook"
              onClose={() => setHistoryOpen(false)}
              onRestored={(file) => {
                let parsed: RunbookDocument | null = null;
                try {
                  parsed = normalizeRunbook(JSON.parse(file.content));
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
              aria-labelledby="runbook-name-title"
              onSubmit={(event) => {
                event.preventDefault();
                void save("copy", copyName);
              }}
            >
              <h3 id="runbook-name-title">Choose another name</h3>
              <p>{nameClash} This runbook is not saved over that file.</p>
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
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="runbook-conflict-title">
              <h3 id="runbook-conflict-title">Change runbook changed</h3>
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

function RunbookTags({
  doc,
  readOnly,
  onChange,
}: {
  doc: RunbookDocument;
  readOnly: boolean;
  onChange: (doc: RunbookDocument) => void;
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
