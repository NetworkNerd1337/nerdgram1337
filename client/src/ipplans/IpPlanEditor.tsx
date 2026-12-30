import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { currentFullscreen, requestElementFullscreen } from "../lib/presentationFullscreen";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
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
import { ipPlanRenameMessage } from "../lib/ipPlanLibrary";
import { IPPLAN_HOME, ipPlanEditHref, ipPlanFileName } from "../lib/ipPlanPaths";
import { IPPLAN_EXPORTS, ipPlanEditorCommands } from "../lib/ipPlanCommands";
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
import { canonicalPrefix } from "../../../server/src/ipplans/address.ts";
import {
  addRow,
  approveOverlaps,
  newUnapprovedOverlaps,
  overlapSentence,
  pruneApprovals,
  readVlanId,
  revokeOverlap,
  unapprovedOverlaps,
  updateRow,
  type SubnetOverlap,
} from "../../../server/src/ipplans/grid.ts";
import type { IpPlanRetag, IpPlanUsage } from "../../../server/src/ipplans/links.ts";
import {
  DEFAULT_IPPLAN_NAME,
  normalizeIpPlan,
  type IpPlanDocument,
  type IpPlanTable,
} from "../../../server/src/ipplans/model.ts";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle, presentTitle } from "../lib/pageTitle";
import { withLinkUpdate } from "../lib/linkPrompts";
import { registerCommands } from "../lib/commands";
import { displayName, parentPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import { readFailureMessage } from "../lib/readError";
import { saveStatusLabel } from "../lib/saveStatus";
import { downloadIpPlanShareDocument } from "./shareIpPlan";
import { IpPlanTableGrid } from "./IpPlanTableGrid";
import { IpPlanRackLinksDialog, useLinkedRacks } from "./IpPlanRackLinks";
import { rackHostContext } from "../../../server/src/ipplans/hosts.ts";
import { IpPlanPlanFields } from "./IpPlanPlanFields";
import { IpPlanPresent } from "./IpPlanPresent";
import { IpPlanOverview, IpPlanSummaryLine, type IpPlanJump, type IpPlanOverviewMode } from "./IpPlanOverview";
import { readOverviewMode, writeOverviewMode } from "./overviewMode";
import { IpPlanConfigView } from "./IpPlanConfigView";
import { IpPlanWhereUsed } from "./IpPlanWhereUsed";
import {
  downloadIpPlanCsv,
  downloadIpPlanJson,
  downloadIpPlanPdf,
  ipPlanPrintSections,
  ipPlanSubtitle,
  ipPlanTitle,
} from "./download";
import { PrintSheet } from "../components/PrintSheet";
import { readOpenAt, useOpenAt, type OpenAt } from "../lib/openAt";

type IpPlanView = "overview" | IpPlanTable | "plan" | "config" | "usage";

const IPPLAN_VIEWS: { id: IpPlanView; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "subnets", label: "Subnets" },
  { id: "vlans", label: "VLANs" },
  { id: "hosts", label: "Hosts" },
  { id: "plan", label: "Plan" },
  { id: "config", label: "Config snippets" },
  { id: "usage", label: "Where used" },
];

/** Stable empty list, so a plan with no rack links does not reload. */
const NO_LINKS: string[] = [];

function viewFromParam(value: string | null): IpPlanView {
  return IPPLAN_VIEWS.some((item) => item.id === value) ? (value as IpPlanView) : "overview";
}

/** The row or plan field a link names. Null for a tab that has neither. */
function jumpFromLink(place: OpenAt | null): IpPlanJump | null {
  if (!place) return null;
  if (place.view === "plan") return place.field ? { table: null, rowId: null, column: place.field } : null;
  if (!place.row || (place.view !== "subnets" && place.view !== "vlans" && place.view !== "hosts")) return null;
  return { table: place.view, rowId: place.row, column: place.field };
}

const HistoryDialog = lazy(() => import("../components/HistoryDialog").then((mod) => ({ default: mod.HistoryDialog })));

type PendingCell = { table: IpPlanTable; rowId: string; column: string; value: string };

function documentWithPending(
  current: IpPlanDocument | null,
  pending: PendingCell | null,
): IpPlanDocument | null {
  if (!current || !pending) return current;
  return updateRow(current, pending.table, pending.rowId, pending.column, pending.value);
}

function documentIsUnsaved(current: IpPlanDocument | null, pending: PendingCell | null, saved: string): boolean {
  const effective = documentWithPending(current, pending);
  return effective != null && saved !== "" && JSON.stringify(effective) !== saved;
}

type OverlapPrompt = { before: IpPlanDocument; next: IpPlanDocument; overlaps: SubnetOverlap[] };

/** One used value the edit changes, with the diagrams that use it. */
type UsedChange = { retag: IpPlanRetag; label: string; paths: string[] };
type UsedPrompt = { next: IpPlanDocument; changes: UsedChange[] };

/**
 * VLAN IDs and prefixes that diagrams use and that this edit changes, matched
 * by row. A blank or unreadable new value is not offered as a rewrite.
 */
function usedValueChanges(before: IpPlanDocument, after: IpPlanDocument, usage: IpPlanUsage | null): UsedChange[] {
  if (!usage || usage.diagrams.length === 0) return [];
  const out: UsedChange[] = [];
  const vlansAfter = new Map(after.vlans.map((row) => [row.id, row]));
  for (const row of before.vlans) {
    const from = readVlanId(row.vlanId);
    const next = vlansAfter.get(row.id);
    if (from === null || !next) continue;
    const to = readVlanId(next.vlanId);
    if (to === null || to === from) continue;
    const paths = usage.vlans[String(from)] ?? [];
    if (paths.length === 0) continue;
    out.push({ retag: { kind: "vlan", from, to }, label: `VLAN ${from}`, paths });
  }
  const subnetsAfter = new Map(after.subnets.map((row) => [row.id, row]));
  for (const row of before.subnets) {
    const from = canonicalPrefix(row.prefix);
    const next = subnetsAfter.get(row.id);
    if (!from || !next) continue;
    const to = canonicalPrefix(next.prefix);
    if (!to || to === from) continue;
    const paths = usage.subnets[from] ?? [];
    if (paths.length === 0) continue;
    out.push({ retag: { kind: "subnet", from, to }, label: from, paths });
  }
  return out;
}

function changeTarget(change: UsedChange): string {
  return change.retag.kind === "vlan" ? `VLAN ${change.retag.to}` : change.retag.to;
}

function copyDisplayName(name: string): string {
  const trimmed = name.trim() || DEFAULT_IPPLAN_NAME;
  const match = /^(.*) \(copy(?: (\d+))?\)$/.exec(trimmed);
  if (!match) return `${trimmed} (copy)`;
  const next = match[2] ? Number(match[2]) + 1 : 2;
  return `${match[1]} (copy ${next})`;
}

/**
 * One IP and VLAN plan. It saves the way a cable map does: an edit lock, autosave after a short pause,
 * and a conflict dialog when the file on disk changed.
 */
export function IpPlanEditor({
  filePath,
  bookmarked = false,
  exitHref = IPPLAN_HOME,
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
  const [doc, setDoc] = useState<IpPlanDocument | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [presenting, setPresenting] = useState(() => searchParams.get("present") === "1");
  const [printing, setPrinting] = useState(false);
  const endPrint = useCallback(() => setPrinting(false), []);
  const [view, setView] = useState<IpPlanView>(() => viewFromParam(searchParams.get("view")));
  const onViewKey = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const index = IPPLAN_VIEWS.findIndex((item) => item.id === view);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % IPPLAN_VIEWS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + IPPLAN_VIEWS.length) % IPPLAN_VIEWS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = IPPLAN_VIEWS.length - 1;
    else return;
    event.preventDefault();
    const target = IPPLAN_VIEWS[next]!;
    setView(target.id);
    document.getElementById(`ipplan-tab-${target.id}`)?.focus();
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
  /** Opens Next free subnet on the Subnets tab, from the palette or the usage map. */
  const [nextFreeRequest, setNextFreeRequest] = useState<{ block?: string; vrf: string } | null>(null);
  const [overviewMode, setOverviewMode] = useState<IpPlanOverviewMode>(readOverviewMode);
  const changeOverviewMode = useCallback((mode: IpPlanOverviewMode) => {
    setOverviewMode(mode);
    writeOverviewMode(mode);
  }, []);
  // The Overview leaves this out while the plan is read-only.
  const findFreeFromMap = useCallback((block: string, vrf: string) => {
    setNextFreeRequest({ block, vrf });
    setView("subnets");
  }, []);
  const clearNextFreeRequest = useCallback(() => setNextFreeRequest(null), []);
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
  const [usage, setUsage] = useState<IpPlanUsage | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState("");
  const usageRef = useRef<IpPlanUsage | null>(null);
  const usageTicket = useRef(0);
  const [overlapPrompt, setOverlapPrompt] = useState<OverlapPrompt | null>(null);
  const [overlapNote, setOverlapNote] = useState("");
  const [usedPrompt, setUsedPrompt] = useState<UsedPrompt | null>(null);
  const [retagNotice, setRetagNotice] = useState("");
  const [serverOverlap, setServerOverlap] = useState("");
  const [revokePrompt, setRevokePrompt] = useState<SubnetOverlap | null>(null);
  const [jump, setJump] = useState<IpPlanJump | null>(() => jumpFromLink(readOpenAt(searchParams)));
  const { linkKey } = useOpenAt((place) => {
    setView(viewFromParam(place.view));
    setJump(jumpFromLink(place));
  });
  const [rackLinksOpen, setRackLinksOpen] = useState(false);
  const linked = useLinkedRacks(doc?.rackElevations ?? NO_LINKS);
  const linkedRackContext = useMemo(
    () => ({ ...rackHostContext((linked.racks ?? []).map((rack) => rack.document)), missingRacks: linked.missing }),
    [linked.racks, linked.missing],
  );
  /** Overlaps with no approval stop every save until someone allows them or changes a prefix. */
  const blockingOverlaps = doc ? unapprovedOverlaps(doc) : [];
  const blocked = blockingOverlaps.length > 0;

  const refreshUsage = useCallback((target: string = pathRef.current) => {
    if (!target) return;
    const mine = ++usageTicket.current;
    setUsageLoading(true);
    void api.ipPlanUsage(target).then(
      (result) => {
        if (mine !== usageTicket.current) return;
        usageRef.current = result;
        setUsage(result);
        setUsageError("");
        setUsageLoading(false);
      },
      (err: unknown) => {
        if (mine !== usageTicket.current) return;
        setUsageError(err instanceof Error ? err.message : "Could not read where this plan is used.");
        setUsageLoading(false);
      },
    );
  }, []);

  /**
   * Every edit from the grids, the plan fields, and the commands comes through
   * here. A new overlap asks for approval first. A VLAN ID or prefix that
   * diagrams use asks whether to update those diagrams.
   */
  const applyEdit = useCallback((proposed: IpPlanDocument) => {
    const before = docRef.current;
    if (!before || readOnlyRef.current) return;
    const next = pruneApprovals(proposed);
    const added = newUnapprovedOverlaps(before, next);
    if (added.length > 0) {
      setOverlapNote("");
      setOverlapPrompt({ before, next, overlaps: added });
      return;
    }
    const changes = usedValueChanges(before, next, usageRef.current);
    if (changes.length > 0) {
      setUsedPrompt({ next, changes });
      return;
    }
    docRef.current = next;
    setDoc(next);
  }, []);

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
  const noteCell = useCallback((table: IpPlanTable, rowId: string, column: string, value: string, committed: string) => {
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
      .readIpPlan(filePath)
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
                setPresence({ path, message: lockStatusNote("IP and VLAN plan", err instanceof ApiError ? err : {}) });
              },
            );
          }, every);
        },
        (err: unknown) => {
          if (dead) return;
          lockTokenRef.current = null;
          setLockHeld(false);
          const message = lockStatusNote(
            "IP and VLAN plan",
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
    const target = copyName || ipPlanFileName(`${doc.name} copy`);
    try {
      const saved = await api.writeIpPlan(target, copy, { lockToken: target === path ? lockTokenRef.current : null });
      setNotice(`Saved your edits as ${saved.path}. Reloaded the other copy.`);
      setConflict("");
      setReloadKey((value) => value + 1);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
        setNameClash(err.message);
        setCopyName(err.suggestedPath || ipPlanFileName(`${doc.name} 2`));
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
        name: mode === "copy" ? copyDisplayName(doc.name) : doc.name || DEFAULT_IPPLAN_NAME,
      };
      const target =
        mode === "copy"
          ? copyPath || copyName || ipPlanFileName(`${doc.name} copy`)
          : path || ipPlanFileName(doc.name);
      try {
        const saved = await api.writeIpPlan(target, document, {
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
        setServerOverlap("");
        onSaved();
        refreshUsage(saved.path);
        if (!filePath || filePath !== saved.path) {
          navigate(ipPlanEditHref(saved.path), { replace: true, state: { savedNotice } });
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === "exists") {
          setNameClash(err.message);
          setCopyName(err.suggestedPath || ipPlanFileName(`${doc.name} 2`));
        } else if (err instanceof ApiError && err.status === 409) {
          setConflict(CABLE_AUTOSAVE_PAUSED);
          setCopyName(ipPlanFileName(`${doc.name} copy`));
          setSaveState("paused");
        } else if (err instanceof ApiError && err.status === 423) {
          setReadOnly(true);
          setLockHeld(false);
          lockTokenRef.current = null;
          setConflict("");
          setPresence({ path, message: lockStatusNote("IP and VLAN plan", err) });
          setSaveState("error");
        } else if (err instanceof ApiError && err.status === 400 && err.code === "overlap") {
          setServerOverlap(err.message);
          setSaveState("paused");
        } else setError(err instanceof Error ? err.message : "Could not save that IP and VLAN plan.");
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
        const candidate = updateRow(current, pending.table, pending.rowId, pending.column, pending.value);
        // A typed value that needs a question waits in its cell; the question opens when the cell is left.
        const asks =
          newUnapprovedOverlaps(current, candidate).length > 0 ||
          usedValueChanges(current, candidate, usageRef.current).length > 0;
        if (!asks) {
          current = candidate;
          pendingCell.current = null;
          setPendingEdit(null);
          docRef.current = current;
          setDoc(current);
        }
      }
      if (!currentPath || !current || readOnlyRef.current || !lockHeldRef.current || conflictRef.current) return;
      if (unapprovedOverlaps(current).length > 0) {
        setSaveState("paused");
        return;
      }
      if (!normalizeIpPlan(current)) {
        setSaveState("error");
        return;
      }
      const body = JSON.stringify(current);
      if (body === savedJsonRef.current) return;
      setSaveState("saving");
      try {
        const saved = await api.writeIpPlan(currentPath, current, {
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
        setServerOverlap("");
        onSaved();
        refreshUsage(currentPath);
      } catch (err) {
        if (pathRef.current !== currentPath) return;
        if (err instanceof ApiError && err.status === 409 && err.code !== "exists") {
          const message = CABLE_AUTOSAVE_PAUSED;
          conflictRef.current = message;
          setConflict(message);
          setCopyName(ipPlanFileName(`${current.name} copy`));
          setSaveState("paused");
          return;
        }
        if (err instanceof ApiError && err.status === 423) {
          lockTokenRef.current = null;
          setLockHeld(false);
          setReadOnly(true);
          setPresence({ path: currentPath, message: lockStatusNote("IP and VLAN plan", err) });
          setSaveState("error");
          return;
        }
        if (err instanceof ApiError && err.status === 400 && err.code === "overlap") {
          setServerOverlap(err.message);
          setSaveState("paused");
          return;
        }
        setSaveState("error");
        setNotice("Could not save that IP and VLAN plan. Retrying.");
        const status = err instanceof ApiError ? err.status : null;
        if (cableSaveShouldRetry(status)) {
          retryRef.current += 1;
          window.setTimeout(() => {
            void flushRef.current();
          }, CABLE_AUTOSAVE_MS * Math.min(retryRef.current, 4));
        }
      }
    }
  }, [onSaved, refreshUsage]);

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
    if (!dirty || !hash || conflict || nameClash || busy || readOnly || !lockHeld || blocked) return;
    const timer = window.setTimeout(() => {
      void flushAutosave();
    }, CABLE_AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [blocked, busy, conflict, dirty, flushAutosave, hash, lockHeld, nameClash, path, readOnly]);

  useEffect(() => {
    if (path) refreshUsage(path);
  }, [path, refreshUsage]);

  /** Open the row a warning or a prefix points at, once its grid is on screen. */
  const jumpTo = useCallback((target: IpPlanJump) => {
    setView(target.table ?? "plan");
    setJump(target);
  }, []);

  const loaded = doc !== null;
  useEffect(() => {
    if (!jump || !loaded) return;
    const frame = window.requestAnimationFrame(() => {
      let cell: HTMLElement | null = null;
      if (jump.table && jump.rowId) {
        const base = `${jump.table}:${jump.rowId}:`;
        const cells = [...document.querySelectorAll<HTMLElement>("[data-ipplan-cell]")];
        cell =
          cells.find((item) => item.dataset.ipplanCell === `${base}${jump.column ?? ""}`) ??
          cells.find((item) => item.dataset.ipplanCell?.startsWith(base)) ??
          null;
      } else if (jump.column) {
        cell =
          [...document.querySelectorAll<HTMLElement>("[data-record-field]")].find((item) => item.dataset.recordField === jump.column) ??
          null;
      }
      if (cell) {
        cell.scrollIntoView({ block: "center" });
        cell.focus();
      }
      setJump(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [jump, loaded, view]);

  const allowOverlap = () => {
    if (!overlapPrompt) return;
    const note = overlapNote.trim() || "Allowed in the editor";
    const approved = approveOverlaps(overlapPrompt.next, overlapPrompt.overlaps, note);
    setOverlapPrompt(null);
    setOverlapNote("");
    setServerOverlap("");
    const changes = usedValueChanges(overlapPrompt.before, approved, usageRef.current);
    if (changes.length > 0) {
      setUsedPrompt({ next: approved, changes });
      return;
    }
    docRef.current = approved;
    setDoc(approved);
  };

  const cancelOverlap = () => {
    setOverlapPrompt(null);
    setOverlapNote("");
    pendingCell.current = null;
    setPendingEdit(null);
  };

  /** Allow the overlaps that are already in the plan, such as after a revoke or a restore. */
  const reviewBlockingOverlaps = () => {
    const current = docRef.current;
    if (!current || readOnly) return;
    const overlaps = unapprovedOverlaps(current);
    if (overlaps.length === 0) return;
    setOverlapNote("");
    setOverlapPrompt({ before: current, next: current, overlaps });
  };

  const changePlanOnly = () => {
    if (!usedPrompt) return;
    docRef.current = usedPrompt.next;
    setDoc(usedPrompt.next);
    setUsedPrompt(null);
  };

  const cancelUsed = () => {
    setUsedPrompt(null);
    pendingCell.current = null;
    setPendingEdit(null);
  };

  const updateDiagrams = async () => {
    if (!usedPrompt) return;
    const { next, changes } = usedPrompt;
    setUsedPrompt(null);
    docRef.current = next;
    setDoc(next);
    const target = pathRef.current;
    if (!target) return;
    await flushRef.current();
    if (pathRef.current !== target || savedJsonRef.current !== JSON.stringify(docRef.current)) {
      setError("The plan was not saved, so the diagrams were not changed. Save the plan, then change the value again.");
      return;
    }
    try {
      const result = await api.retagIpPlan(
        target,
        changes.map((change) => change.retag),
      );
      const parts: string[] = [];
      parts.push(
        result.updated.length > 0
          ? `Updated ${result.updated.length === 1 ? "1 diagram" : `${result.updated.length} diagrams`}: ${result.updated.join(", ")}.`
          : "No diagram needed a change.",
      );
      if (result.skippedLocked.length > 0) {
        parts.push(`Skipped because someone is editing: ${result.skippedLocked.join(", ")}.`);
      }
      if (result.skippedChanged.length > 0) {
        parts.push(`Skipped because they changed while this ran: ${result.skippedChanged.join(", ")}.`);
      }
      setRetagNotice(parts.join(" "));
      refreshUsage(target);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the diagrams.");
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
        const loaded = await api.readIpPlan(path);
        const parsed = normalizeIpPlan(loaded.document);
        if (parsed) {
          setDoc(parsed);
          setSavedJson(JSON.stringify(parsed));
          setHash(loaded.hash);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setReadOnly(true);
        setPresence({ path, message: stillHeldNote(err.lock, "IP and VLAN plan") });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not take over editing.");
    }
  };

  const shownPath = path || filePath;
  const visibleStem = shownPath ? displayName(shownPath) : doc?.name || DEFAULT_IPPLAN_NAME;
  usePageTitle(presenting ? presentTitle(visibleStem) : pageTitle(visibleStem));
  const pillState =
    !readOnly && dirty && path && blocked
      ? "paused"
      : !readOnly && dirty && path && !conflict && !nameClash && saveState !== "paused"
        ? "saving"
        : saveState;
  const saveLabel = saveStatusLabel(pillState, readOnly);
  const exportStem = path ? displayName(path) : doc?.name || "ip-plan";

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
    const rejected = ipPlanRenameMessage(renameValue);
    if (rejected) {
      setError(rejected);
      return;
    }
    const stem = renameValue.trim().replace(/\.ipplan\.json$/i, "");
    if (!path) {
      if (stem !== doc.name) setDoc({ ...doc, name: stem });
      return;
    }
    if (stem === displayName(path)) return;
    const to = parentPath(path) ? `${parentPath(path)}/${stem}.ipplan.json` : `${stem}.ipplan.json`;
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
      navigate(ipPlanEditHref(result.path), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename that IP and VLAN plan.");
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
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not bookmark that IP and VLAN plan."),
    );
  };

  const chooseExport = (id: CableExportId) => {
    if (!doc) return;
    if (id === "csv") downloadIpPlanCsv(doc, exportStem);
    else if (id === "json") downloadIpPlanJson(doc, exportStem);
    else if (id === "pdf") {
      void downloadIpPlanPdf(doc, exportStem).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not export the PDF.");
      });
    } else if (id === "print") setPrinting(true);
    else if (id === "html") {
      try {
        downloadIpPlanShareDocument({ ...doc, name: exportStem });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not share that IP and VLAN plan.");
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
      await api.createIpPlanTemplate({
        name: templateName.trim() || visibleStem,
        description: templateDescription,
        tags: templateTags.split(",").map((tag) => tag.trim()).filter(Boolean),
        document: doc,
        replace,
      });
      setTemplateDialog(false);
      setTemplateNotice("Saved as a IP and VLAN plan template.");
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
    route: "ipplans",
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
      ipPlanEditorCommands({
        saved: Boolean(path),
        readOnly,
        onHistory: openHistory,
        onCreateTemplate: openCreateTemplate,
        onPresent: () => startPresentation(() => setPresenting(true)),
        onRename: startRename,
        onBookmark: toggleBookmark,
        onExport: (id) => chooseExport(id),
        onAddSubnet: () => {
          if (!doc || readOnly) return;
          applyEdit(addRow(doc, "subnets"));
          setView("subnets");
        },
        onNextFreeSubnet: () => {
          if (!doc || readOnly) return;
          setNextFreeRequest({ vrf: "" });
          setView("subnets");
        },
        onConfigSnippets: () => setView("config"),
        onAddVlan: () => {
          if (!doc || readOnly) return;
          applyEdit(addRow(doc, "vlans"));
          setView("vlans");
        },
        onAddHost: () => {
          if (!doc || readOnly) return;
          applyEdit(addRow(doc, "hosts"));
          setView("hosts");
        },
      }),
    );
  });

  return (
    <div className="editor-layout">
      <div className={`cable-editor-frame cable-editor ipplan-editor${presenting ? " is-presenting" : ""}`}>
        <header className="editor-top">
          <div className="editor-top-title">
            <Link to={exitHref} aria-label={parentPath(shownPath) ? "Back to folder" : "Back to IP and VLAN plan"}>
              <Brand compact />
            </Link>
            <EditorBreadcrumb
              filePath={shownPath || `${visibleStem}.ipplan.json`}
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
            <HeaderActions className="header-actions" docs="ipplans" backHref={IPPLAN_HOME} backLabel="Back to IP and VLAN plan" />
            <EditorMoreMenu
              items={[
                { id: "template", label: "Create as template", disabled: !doc, onSelect: openCreateTemplate },
                { id: "history", label: "History", disabled: !doc, onSelect: openHistory },
                { id: "bookmark", label: bookmarkOn ? "Remove bookmark" : "Bookmark", disabled: !doc, onSelect: toggleBookmark },
              ]}
            />
            <CableExportMenu disabled={!doc} items={IPPLAN_EXPORTS} onSelect={chooseExport} />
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
            <IpPlanTags doc={doc} readOnly={readOnly} onChange={setDoc} />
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
                This IP and VLAN plan is close to the 8 MB save limit.
              </p>
            ) : null}
          </>
        ) : null}
        {error ? (
          <div className="error-banner" role="alert">
            {error}
          </div>
        ) : null}
        {doc && (blocked || serverOverlap) ? (
          <div className="editor-banner ipplan-overlap-banner" role="alert">
            <strong>Not saved</strong>
            {blocked ? (
              <ul className="ipplan-overlap-list">
                {blockingOverlaps.map((overlap) => (
                  <li key={`${overlap.vrf}|${overlap.prefixes.join("|")}`}>
                    {overlapSentence(overlap)} Allow the overlap or change a prefix.
                  </li>
                ))}
              </ul>
            ) : (
              <div>{serverOverlap}</div>
            )}
            <div className="editor-banner-actions">
              {blocked && !readOnly ? (
                <button type="button" className="btn btn-primary" onClick={reviewBlockingOverlaps}>
                  Allow overlap
                </button>
              ) : null}
              {blocked ? (
                <button type="button" className="btn btn-ghost" onClick={() => jumpTo({ table: "subnets", rowId: blockingOverlaps[0]!.b, column: "prefix" })}>
                  Show the subnet
                </button>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={() => setServerOverlap("")}>
                  Dismiss
                </button>
              )}
            </div>
          </div>
        ) : null}
        {retagNotice ? (
          <div className="status-banner banner-row" role="status">
            <p>{retagNotice}</p>
            <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setRetagNotice("")}>
              ×
            </button>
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
        {overlapPrompt ? (
          <Modal
            title={overlapPrompt.overlaps.length === 1 ? "Allow this overlap?" : "Allow these overlaps?"}
            confirmLabel="Allow overlap"
            className="ipplan-overlap-dialog"
            onClose={cancelOverlap}
            onConfirm={allowOverlap}
          >
            <p className="dialog-note">
              Subnets in the same VRF should not share addresses. Allow an overlap only when it is on purpose, such as a
              summary route or a migration. The rows stay marked, and the approval is kept with the plan until someone
              revokes it or changes a prefix.
            </p>
            <ul className="ipplan-overlap-list">
              {overlapPrompt.overlaps.map((overlap) => (
                <li key={`${overlap.vrf}|${overlap.prefixes.join("|")}`}>{overlapSentence(overlap)}</li>
              ))}
            </ul>
            <label htmlFor="ipplan-overlap-note">Note</label>
            <input
              id="ipplan-overlap-note"
              data-autofocus
              value={overlapNote}
              maxLength={500}
              placeholder="Why the overlap is allowed"
              onChange={(event) => setOverlapNote(event.target.value)}
            />
            <p className="file-name-hint">Cancel keeps the plan as it was.</p>
          </Modal>
        ) : null}
        {usedPrompt ? (
          <Modal
            title={
              usedPrompt.changes.length === 1
                ? `${usedPrompt.changes[0]!.label} is used in ${usedPrompt.changes[0]!.paths.length === 1 ? "1 diagram" : `${usedPrompt.changes[0]!.paths.length} diagrams`}`
                : "These values are used in diagrams"
            }
            confirmLabel="Update diagrams"
            secondaryAction={{ label: "Change plan only", onClick: changePlanOnly }}
            className="ipplan-used-dialog"
            onClose={cancelUsed}
            onConfirm={() => void updateDiagrams()}
          >
            <p className="dialog-note">
              Update diagrams saves the plan, then changes the <code>vlan:</code> and <code>subnet:</code> tags in these
              diagrams. A diagram someone is editing is skipped. Change plan only leaves the diagrams as they are.
            </p>
            {usedPrompt.changes.map((change) => (
              <div key={change.label} className="ipplan-used-change">
                <p className="ipplan-used-title">
                  <span className="ipplan-mono">{change.label}</span> to <span className="ipplan-mono">{changeTarget(change)}</span>,
                  used in {change.paths.length === 1 ? "1 diagram" : `${change.paths.length} diagrams`}
                </p>
                <ul className="ipplan-overlap-list">
                  {change.paths.map((item) => (
                    <li key={item} className="cable-path">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Modal>
        ) : null}
        {revokePrompt ? (
          <Modal
            title="Revoke this overlap?"
            confirmLabel="Revoke"
            onClose={() => setRevokePrompt(null)}
            onConfirm={() => {
              const current = docRef.current;
              if (current) {
                const next = revokeOverlap(current, revokePrompt);
                docRef.current = next;
                setDoc(next);
              }
              setRevokePrompt(null);
            }}
          >
            <p className="dialog-note">{overlapSentence(revokePrompt)}</p>
            <p className="dialog-note">
              The plan does not save again until the overlap is allowed again or a prefix changes.
              {revokePrompt.approval?.note ? ` The note was: ${revokePrompt.approval.note}` : ""}
            </p>
          </Modal>
        ) : null}
        {templateDialog ? (
          <Modal
            title="Create as template"
            confirmLabel={templateSaving ? "Saving…" : "Save template"}
            onClose={() => setTemplateDialog(false)}
            onConfirm={() => void saveAsTemplate(false)}
          >
            <p className="dialog-note">
              This saves a copy of the IP and VLAN plan as it is now. The original file is not changed.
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
            <label htmlFor="ipplan-template-name">Name</label>
            <input id="ipplan-template-name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
            <label htmlFor="ipplan-template-description">Description</label>
            <input
              id="ipplan-template-description"
              value={templateDescription}
              onChange={(event) => setTemplateDescription(event.target.value)}
            />
            <label htmlFor="ipplan-template-tags">Tags</label>
            <input
              id="ipplan-template-tags"
              value={templateTags}
              onChange={(event) => setTemplateTags(event.target.value)}
              placeholder="datacenter, row-a"
            />
            <p className="file-name-hint">Category: User created</p>
          </Modal>
        ) : null}
        {doc ? (
          <div className="cable-views">
            <div className="runbook-view-tabs" role="tablist" aria-label="IP and VLAN plan view">
              {IPPLAN_VIEWS.map((item) => (
                <button
                  key={item.id}
                  id={`ipplan-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={view === item.id}
                  aria-controls={`ipplan-panel-${item.id}`}
                  tabIndex={view === item.id ? 0 : -1}
                  className={view === item.id ? "btn is-selected" : "btn"}
                  onClick={() => setView(item.id)}
                  onKeyDown={onViewKey}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <IpPlanSummaryLine doc={doc} />
            <button type="button" className="btn" aria-keyshortcuts="F5" aria-label="Present" onClick={() => setPresenting(true)}>
              Present
            </button>
          </div>
        ) : readError ? null : (
          <p className="reference-hint">Opening IP and VLAN plan…</p>
        )}
        {doc && presenting ? (
          <IpPlanPresent doc={doc} title={visibleStem} overviewMode={overviewMode} onExit={() => setPresenting(false)} />
        ) : doc ? (
          <div
            className={readOnly ? "cable-stage is-readonly" : "cable-stage"}
            id={`ipplan-panel-${view}`}
            role="tabpanel"
            aria-labelledby={`ipplan-tab-${view}`}
          >
            {view === "overview" ? (
              <IpPlanOverview
                doc={doc}
                mode={overviewMode}
                onModeChange={changeOverviewMode}
                onJump={jumpTo}
                onFindFree={readOnly ? undefined : findFreeFromMap}
                rackContext={linkedRackContext}
                onChange={readOnly ? undefined : setDoc}
              />
            ) : view === "plan" ? (
              <IpPlanPlanFields
                key={linkKey}
                doc={doc}
                readOnly={readOnly}
                openField={jump && !jump.table ? jump.column : ""}
                onChange={readOnly ? () => undefined : applyEdit}
              />
            ) : view === "config" ? (
              <IpPlanConfigView doc={doc} stem={visibleStem} />
            ) : view === "usage" ? (
              <IpPlanWhereUsed path={path} usage={usage} loading={usageLoading} error={usageError} onRefresh={refreshUsage} />
            ) : (
              <IpPlanTableGrid
                key={linkKey}
                doc={doc}
                table={view}
                readOnly={readOnly}
                onChange={readOnly ? () => undefined : applyEdit}
                onRevokeOverlap={readOnly ? undefined : setRevokePrompt}
                onCellDraft={noteCell}
                revealRowId={jump?.table === view ? jump.rowId : null}
                revealColumn={jump?.table === view ? jump.column : ""}
                nextFreeRequest={view === "subnets" ? nextFreeRequest : null}
                onNextFreeHandled={clearNextFreeRequest}
                linkedRacks={linked.racks}
                onLinkRacks={readOnly ? undefined : () => setRackLinksOpen(true)}
              />
            )}
          </div>
        ) : null}
        {doc && printing ? (
          <PrintSheet
            title={ipPlanTitle({ ...doc, name: exportStem })}
            subtitle={ipPlanSubtitle(doc)}
            sections={ipPlanPrintSections(doc, { usageMap: overviewMode === "map" })}
            onDone={endPrint}
          />
        ) : null}
        {doc && rackLinksOpen && !readOnly ? (
          <IpPlanRackLinksDialog
            linked={doc.rackElevations}
            missing={linked.missing}
            onClose={() => setRackLinksOpen(false)}
            onApply={(paths) => {
              setRackLinksOpen(false);
              if (paths.join("\n") !== doc.rackElevations.join("\n")) applyEdit({ ...doc, rackElevations: paths });
            }}
          />
        ) : null}
        {takeoverOpen ? <TakeoverDialog onClose={() => setTakeoverOpen(false)} onConfirm={() => void confirmTakeover()} /> : null}
        {historyOpen && path ? (
          <Suspense fallback={null}>
            <HistoryDialog
              path={path}
              lockToken={historyToken}
              canRestore={!readOnly}
              subject="IP and VLAN plan"
              onEscalate={escalateToRunbook}
              onClose={() => setHistoryOpen(false)}
              onRestored={(file) => {
                let parsed: IpPlanDocument | null = null;
                try {
                  parsed = normalizeIpPlan(JSON.parse(file.content));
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
              aria-labelledby="ipplan-name-title"
              onSubmit={(event) => {
                event.preventDefault();
                void save("copy", copyName);
              }}
            >
              <h3 id="ipplan-name-title">Choose another name</h3>
              <p>{nameClash} This IP and VLAN plan is not saved over that file.</p>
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
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ipplan-conflict-title">
              <h3 id="ipplan-conflict-title">IP and VLAN plan changed</h3>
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

function IpPlanTags({
  doc,
  readOnly,
  onChange,
}: {
  doc: IpPlanDocument;
  readOnly: boolean;
  onChange: (doc: IpPlanDocument) => void;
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
