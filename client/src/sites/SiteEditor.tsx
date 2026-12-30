import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { currentFullscreen, requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, api } from "../api";
import { Brand } from "../components/Brand";
import { EditorBreadcrumb } from "../components/EditorBreadcrumb";
import { EditorMoreMenu } from "../components/EditorMoreMenu";
import { HeaderActions } from "../components/HeaderActions";
import { EditorLockBanner, TakeoverDialog } from "../components/EditorLockBanner";
import { SyncOpenBanner } from "../components/SyncOpenBanner";
import { TagCombobox } from "../components/TagCombobox";
import { downloadBlob } from "../cable/download";
import { CableExportMenu, type CableExportId } from "../cable/CableExportMenu";
import { CABLE_AUTOSAVE_MS, CABLE_AUTOSAVE_PAUSED, cableSaveShouldRetry } from "../cable/autosave";
import { bookmarkPaths, normalizeBookmarks } from "../lib/bookmarks";
import { siteRenameMessage } from "../lib/siteLibrary";
import { SITES_HOME, siteEditHref, siteFileName } from "../lib/sitePaths";
import { siteEditorCommands } from "../lib/siteCommands";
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
import { addSiteLinks, DEFAULT_SITE_NAME, normalizeSite, replaceSiteLink, siteLinkKind, linkName, withLinkRows, type SiteDocument, type SiteLink } from "../../../server/src/sites/model.ts";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { useProgressTask } from "../hooks/useProgressTask";
import { pageTitle, presentTitle } from "../lib/pageTitle";
import { withLinkUpdate } from "../lib/linkPrompts";
import { registerCommands } from "../lib/commands";
import { displayName, parentPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import { readFailureMessage } from "../lib/readError";
import { saveStatusLabel } from "../lib/saveStatus";
import { saveShareFile } from "../lib/shareDiagram";
import { focusRecordField, useOpenAt } from "../lib/openAt";
import { SiteDocumentPicker } from "./SiteDocumentPicker";
import { SiteExportDialog, type SiteExportChoice } from "./SiteExportDialog";
import { buildSiteExport } from "./siteExport";
import { serverSiteFiles } from "./siteFiles";
import { dismissedLinks, dismissLinks, linkKey, unlinkedCount } from "./linkNotice";
import { SiteLinksDialog } from "./SiteLinksDialog";
import { SitePageView } from "./SitePageView";
import { SitePresent } from "./SitePresent";
import { SiteRowsDialog } from "./SiteRowsDialog";
import { siteShareHtml } from "./shareSite";
import { useSiteOverview } from "./useSiteOverview";

const HistoryDialog = lazy(() => import("../components/HistoryDialog").then((mod) => ({ default: mod.HistoryDialog })));

const SITE_EXPORTS: readonly CableExportId[] = ["archive", "html"];

type OpenDialog =
  | { kind: "add" }
  | { kind: "replace"; link: SiteLink }
  | { kind: "rows"; link: SiteLink; rows: boolean }
  | { kind: "export"; document: SiteDocument }
  | { kind: "links" };

function documentIsUnsaved(current: SiteDocument | null, saved: string): boolean {
  return current != null && saved !== "" && JSON.stringify(current) !== saved;
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || DEFAULT_SITE_NAME;
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}

/**
 * One site package. It saves the way a cable map does: an edit lock, autosave after a short pause,
 * and a conflict dialog when the file on disk changed.
 */
export function SiteEditor({
  filePath,
  bookmarked = false,
  exitHref = SITES_HOME,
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
  const [doc, setDoc] = useState<SiteDocument | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [presenting, setPresenting] = useState(() => searchParams.get("present") === "1");
  const { openAt, clearOpenAt } = useOpenAt();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const runProgress = useProgressTask();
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
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const flushTail = useRef(Promise.resolve());

  useEffect(() => {
    if (presenting || searchParams.get("present") !== "1") return;
    const next = new URLSearchParams(searchParams);
    next.delete("present");
    setSearchParams(next, { replace: true });
  }, [presenting, searchParams, setSearchParams]);

  useEffect(() => {
    if (!doc || historyOpen || conflict || nameClash || takeoverOpen || dialog) return;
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
  }, [conflict, doc, historyOpen, dialog, nameClash, presenting, takeoverOpen]);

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

  const dirty = documentIsUnsaved(doc, savedJson);
  const docBytes = doc ? new TextEncoder().encode(JSON.stringify(doc)).length : 0;

  useEffect(() => {
    onDirty?.(dirty);
    if (dirty) document.body.dataset.unsaved = "true";
    else delete document.body.dataset.unsaved;
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!documentIsUnsaved(docRef.current, savedJsonRef.current)) return;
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
      .readSite(filePath)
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
                setPresence({ path, message: lockStatusNote("site package", err instanceof ApiError ? err : {}) });
              },
            );
          }, every);
        },
        (err: unknown) => {
          if (dead) return;
          lockTokenRef.current = null;
          setLockHeld(false);
          const message = lockStatusNote(
            "site package",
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
    const target = copyName || siteFileName(`${doc.name} copy`);
    try {
      const saved = await api.writeSite(target, copy, { lockToken: target === path ? lockTokenRef.current : null });
      setNotice(`Saved your edits as ${saved.path}. Reloaded the other copy.`);
      setConflict("");
      setReloadKey((value) => value + 1);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || siteFileName(`${doc.name} 2`));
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
        name: mode === "copy" ? copyDisplayName(doc.name) : doc.name || DEFAULT_SITE_NAME,
      };
      const target =
        mode === "copy"
          ? copyPath || copyName || siteFileName(`${doc.name} copy`)
          : path || siteFileName(doc.name);
      try {
        const saved = await api.writeSite(target, document, {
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
          navigate(siteEditHref(saved.path), { replace: true, state: { savedNotice } });
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
          setNameClash(err.message);
          setCopyName(err.suggestedPath || siteFileName(`${doc.name} 2`));
        } else if (err instanceof ApiError && err.status === 409) {
          setConflict(CABLE_AUTOSAVE_PAUSED);
          setCopyName(siteFileName(`${doc.name} copy`));
          setSaveState("paused");
        } else if (err instanceof ApiError && err.status === 423) {
          setReadOnly(true);
          setLockHeld(false);
          lockTokenRef.current = null;
          setConflict("");
          setPresence({ path, message: lockStatusNote("site package", err) });
          setSaveState("error");
        } else setError(err instanceof Error ? err.message : "Could not save that site package.");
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
      const current = docRef.current;
      if (!currentPath || !current || readOnlyRef.current || !lockHeldRef.current || conflictRef.current) return;
      if (!normalizeSite(current)) {
        setSaveState("error");
        return;
      }
      const body = JSON.stringify(current);
      if (body === savedJsonRef.current) return;
      setSaveState("saving");
      try {
        const saved = await api.writeSite(currentPath, current, {
          expectedHash: hashRef.current ?? undefined,
          lockToken: lockTokenRef.current,
          keepalive: document.visibilityState === "hidden",
        });
        if (pathRef.current !== currentPath) return;
        const latest = JSON.stringify(docRef.current);
        setHash(saved.hash);
        hashRef.current = saved.hash;
        if (latest === body) {
          setSavedJson(body);
          savedJsonRef.current = body;
          setSaveState("saved");
          setNotice("");
          retryRef.current = 0;
        }
        onSaved();
      } catch (err) {
        if (pathRef.current !== currentPath) return;
        if (err instanceof ApiError && err.status === 409 && err.code !== "exists") {
          const message = CABLE_AUTOSAVE_PAUSED;
          conflictRef.current = message;
          setConflict(message);
          setCopyName(siteFileName(`${current.name} copy`));
          setSaveState("paused");
          return;
        }
        if (err instanceof ApiError && err.status === 423) {
          lockTokenRef.current = null;
          setLockHeld(false);
          setReadOnly(true);
          setPresence({ path: currentPath, message: lockStatusNote("site package", err) });
          setSaveState("error");
          return;
        }
        setSaveState("error");
        setNotice("Could not save that site package. Retrying.");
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
      return current != null && JSON.stringify(current) === savedJsonRef.current;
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
        const loaded = await api.readSite(path);
        const parsed = normalizeSite(loaded.document);
        if (parsed) {
          setDoc(parsed);
          setSavedJson(JSON.stringify(parsed));
          setHash(loaded.hash);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setPresence({ path, message: stillHeldNote(err.lock, "site package") });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const shownPath = path || filePath;
  const visibleStem = shownPath ? displayName(shownPath) : doc?.name || DEFAULT_SITE_NAME;
  usePageTitle(presenting ? presentTitle(visibleStem) : pageTitle(visibleStem));
  const page = useSiteOverview(path || filePath, doc);
  const { health } = useDiagramLintSummary(page.revision);
  const pillState = !readOnly && dirty && path && !conflict && !nameClash && saveState !== "paused" ? "saving" : saveState;
  const saveLabel = saveStatusLabel(pillState, readOnly);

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
    const rejected = siteRenameMessage(renameValue);
    if (rejected) {
      setError(rejected);
      return;
    }
    const stem = renameValue.trim().replace(/\.site\.json$/i, "");
    if (!path) {
      if (stem !== doc.name) setDoc({ ...doc, name: stem });
      return;
    }
    if (stem === displayName(path)) return;
    const to = parentPath(path) ? `${parentPath(path)}/${stem}.site.json` : `${stem}.site.json`;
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
      navigate(siteEditHref(result.path), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename that site package.");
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
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that site package."),
    );
  };

  useEffect(() => {
    if (!doc || !openAt) return;
    if (openAt.field) focusRecordField(openAt.field);
    clearOpenAt();
  }, [clearOpenAt, doc, openAt]);

  const [dismissed, setDismissed] = useState<{ path: string; links: ReadonlySet<string> } | null>(null);
  const hidden = useMemo(() => (dismissed?.path === path ? dismissed.links : dismissedLinks(path)), [dismissed, path]);
  const inPackage = (link: string) => doc?.links.some((item) => item.path === link) ?? false;
  const unlinked = readOnly ? [] : (page.overview?.unlinked ?? []).filter((link) => inPackage(link.from) && inPackage(link.to));
  const linkNotice = unlinked.some((link) => !hidden.has(linkKey(link)));

  /** Read the newest copy of the package, so two edits in one step both stay. */
  const edit = (next: SetStateAction<SiteDocument>) => {
    if (readOnly) return;
    setDoc((current) => (current ? (typeof next === "function" ? next(current) : next) : current));
  };

  /** Save, then list what the archive will hold. */
  const openExport = async () => {
    if (!doc) return;
    setError("");
    await flushRef.current();
    if (!readOnlyRef.current && documentIsUnsaved(docRef.current, savedJsonRef.current)) {
      setError("This site package could not be saved, so it was not exported. Save it first.");
      return;
    }
    const saved = normalizeSite(JSON.parse(savedJsonRef.current || "null"));
    if (saved) setDialog({ kind: "export", document: saved });
  };

  const runExport = async (document: SiteDocument, choice: SiteExportChoice) => {
    setDialog(null);
    setNotice("");
    try {
      const outcome = await runProgress(
        "Exporting site package",
        async ({ signal, step }) => {
          const { version } = await api.version();
          return buildSiteExport({ ...document, name: visibleStem }, path, serverSiteFiles, { ...choice, release: version }, { signal, onStep: step });
        },
        { now: true },
      );
      if (outcome.status !== "done") return;
      const { fileName, parts, problems } = outcome.value;
      downloadBlob(new Blob(parts, { type: choice.format === "zip" ? "application/zip" : "application/gzip" }), fileName);
      setNotice(
        problems.length === 0
          ? `Exported ${fileName}.`
          : `Exported ${fileName}. ${problems.length === 1 ? "1 document" : `${problems.length} documents`} could not be included in full. The archive says which.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export that site package.");
    }
  };

  const share = async () => {
    if (!doc) return;
    setError("");
    try {
      const shared = siteShareHtml({ ...doc, name: visibleStem }, await api.siteOverview(path, doc));
      saveShareFile(shared.html, shared.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share that site package.");
    }
  };

  const openHistory = () => {
    setHistoryToken(lockTokenRef.current);
    setHistoryOpen(true);
  };

  useCommandHost({
    route: "sites",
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
      siteEditorCommands({
        saved: Boolean(path),
        readOnly,
        onHistory: openHistory,
        onPresent: () => startPresentation(() => setPresenting(true)),
        onRename: startRename,
        onBookmark: toggleBookmark,
        onAdd: () => setDialog({ kind: "add" }),
        onExport: () => void openExport(),
        onShare: () => void share(),
      }),
    );
  });

  return (
    <div className="editor-layout">
      <div className={`cable-editor-frame cable-editor site-editor${presenting ? " is-presenting" : ""}`}>
        <header className="editor-top">
          <div className="editor-top-title">
            <Link to={exitHref} aria-label={parentPath(shownPath) ? "Back to folder" : "Back to site package"}>
              <Brand compact />
            </Link>
            <EditorBreadcrumb
              filePath={shownPath || `${visibleStem}.site.json`}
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
            <HeaderActions className="header-actions" docs="sites" backHref={SITES_HOME} backLabel="Back to site package" />
            <EditorMoreMenu
              items={[
                { id: "history", label: "History", disabled: !doc, onSelect: openHistory },
                { id: "bookmark", label: bookmarkOn ? "Remove bookmark" : "Bookmark", disabled: !doc, onSelect: toggleBookmark },
              ]}
            />
            <CableExportMenu disabled={!doc} schedule items={SITE_EXPORTS} onSelect={(id) => void (id === "archive" ? openExport() : share())} />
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
            <SiteTags doc={doc} readOnly={readOnly} onChange={setDoc} />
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
                This site package is close to the 8 MB save limit.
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
        {doc ? (
          <div className="cable-views">
            <button type="button" className="btn btn-primary" disabled={readOnly} onClick={() => setDialog({ kind: "add" })}>
              Add documents
            </button>
            <span className="cable-hint">{doc.links.length === 1 ? "1 document" : `${doc.links.length} documents`}</span>
            {unlinked.length > 0 && !linkNotice ? (
              <button type="button" className="btn" onClick={() => setDialog({ kind: "links" })}>
                Review links
              </button>
            ) : null}
            <button type="button" className="btn" aria-keyshortcuts="F5" aria-label="Present" onClick={() => setPresenting(true)}>
              Present
            </button>
          </div>
        ) : readError ? null : (
          <p className="reference-hint">Opening site package…</p>
        )}
        {doc && presenting ? (
          <SitePresent doc={doc} path={path || filePath} title={visibleStem} onExit={() => setPresenting(false)} />
        ) : doc ? (
          <div className="cable-stage site-stage">
            {page.error ? (
              <div className="error-banner" role="alert">
                {page.error}
              </div>
            ) : null}
            {linkNotice ? (
              <div className="site-hint site-links-notice" role="status">
                <span>
                  {unlinkedCount(unlinked)} documents here are not linked, so they do not check each other.
                </span>
                <span className="site-links-notice-actions">
                  <button type="button" className="btn" onClick={() => setDialog({ kind: "links" })}>
                    Review links
                  </button>
                  <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setDismissed({ path, links: dismissLinks(path, unlinked) })}>
                    ×
                  </button>
                </span>
              </div>
            ) : null}
            <SitePageView
              doc={doc}
              overview={page.overview}
              cablePreviews={page.cablePreviews}
              health={health}
              readOnly={readOnly}
              actions={{
                onChange: edit,
                onInclude: (link, rows) => setDialog({ kind: "rows", link, rows: rows === true }),
                onReplace: (link) => setDialog({ kind: "replace", link }),
              }}
            />
          </div>
        ) : null}
        {doc && dialog?.kind === "links" ? (
          <SiteLinksDialog
            doc={doc}
            unlinked={unlinked}
            onLinked={() => {
              // The ones left unchecked were a choice, so the notice does not ask about them again.
              setDismissed({ path, links: dismissLinks(path, unlinked) });
              void page.reload();
              onSaved();
            }}
            onClose={() => setDialog(null)}
          />
        ) : null}
        {doc && dialog?.kind === "add" ? (
          <SiteDocumentPicker
            linked={doc.links.map((link) => link.path)}
            onClose={() => setDialog(null)}
            onChoose={(paths) => {
              edit((current) => addSiteLinks(current, paths));
              setDialog(null);
            }}
          />
        ) : null}
        {doc && dialog?.kind === "replace" ? (
          <SiteDocumentPicker
            linked={doc.links.map((link) => link.path)}
            replacing={{ path: dialog.link.path, name: linkName(dialog.link.path), kind: siteLinkKind(dialog.link.path)! }}
            onClose={() => setDialog(null)}
            onChoose={([to]) => {
              if (to) edit((current) => replaceSiteLink(current, dialog.link.path, to));
              setDialog(null);
            }}
          />
        ) : null}
        {doc && dialog?.kind === "rows" ? (
          <SiteRowsDialog
            link={dialog.link}
            kind={siteLinkKind(dialog.link.path) as "circuits" | "ipplans"}
            name={page.overview?.items.find((item) => item.path === dialog.link.path)?.name ?? linkName(dialog.link.path)}
            siteName={doc.fields.siteName.trim()}
            startWithRows={dialog.rows}
            onClose={() => setDialog(null)}
            onSave={(rows) => {
              edit((current) => withLinkRows(current, dialog.link.path, rows));
              setDialog(null);
            }}
          />
        ) : null}
        {dialog?.kind === "export" ? (
          <SiteExportDialog document={dialog.document} onClose={() => setDialog(null)} onExport={(choice) => void runExport(dialog.document, choice)} />
        ) : null}
        {takeoverOpen ? <TakeoverDialog onClose={() => setTakeoverOpen(false)} onConfirm={() => void confirmTakeover()} /> : null}
        {historyOpen && path ? (
          <Suspense fallback={null}>
            <HistoryDialog
              path={path}
              lockToken={historyToken}
              canRestore={!readOnly}
              subject="site package"
              onClose={() => setHistoryOpen(false)}
              onRestored={(file) => {
                let parsed: SiteDocument | null = null;
                try {
                  parsed = normalizeSite(JSON.parse(file.content));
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
              aria-labelledby="site-name-title"
              onSubmit={(event) => {
                event.preventDefault();
                void save("copy", copyName);
              }}
            >
              <h3 id="site-name-title">Choose another name</h3>
              <p>{nameClash} This site package is not saved over that file.</p>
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
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="site-conflict-title">
              <h3 id="site-conflict-title">Site package changed</h3>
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

function SiteTags({
  doc,
  readOnly,
  onChange,
}: {
  doc: SiteDocument;
  readOnly: boolean;
  onChange: (doc: SiteDocument) => void;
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
