import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { CableEditor } from "../cable/CableEditor";
import { CableFromData } from "../cable/CableFromData";
import { CableStart } from "../cable/CableStart";
import { HeaderActions } from "../components/HeaderActions";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useWorkspace } from "../hooks/useWorkspace";
import { flushCableLeave, setCableLeaveGuard } from "../lib/cableLeave";
import { cableCountsByFolder } from "../lib/cableLibrary";
import { guardDirtyClick } from "../lib/unsavedLeave";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { editorExitHref } from "../lib/editorBreadcrumb";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, writeRecent } from "../lib/recent";
import { normalizeDocument, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { readCableDraft } from "../lib/cableDraft";
import type { TreeNode } from "../types";

function TrashNotice({
  notice,
  onUndo,
}: {
  notice: { id: string; name: string };
  onUndo: () => Promise<void>;
}) {
  return (
    <div className="status-banner" role="status">
      Moved &quot;{notice.name}&quot; to the trash. You can restore it from Trash.{" "}
      <button type="button" className="btn" onClick={() => void onUndo()}>
        Undo
      </button>
    </div>
  );
}

function RestoredNotice({ name }: { name: string }) {
  return (
    <div className="status-banner" role="status">
      Restored &quot;{name}&quot;.
    </div>
  );
}

function draftFromState(state: unknown): { doc: CableMapDocument; templateId: string } | null {
  if (!state || typeof state !== "object") return null;
  const record = state as { cableDraft?: unknown; cableTemplateId?: unknown };
  const doc = normalizeDocument(record.cableDraft);
  if (!doc) return null;
  const templateId = typeof record.cableTemplateId === "string" ? record.cableTemplateId : "";
  return { doc, templateId };
}

function trashNoticeFrom(state: unknown): { id: string; name: string } | null {
  if (!state || typeof state !== "object" || !("trashNotice" in state)) return null;
  const notice = (state as { trashNotice?: unknown }).trashNotice;
  if (!notice || typeof notice !== "object") return null;
  const id = "id" in notice && typeof (notice as { id?: unknown }).id === "string" ? (notice as { id: string }).id : "";
  const name = "name" in notice && typeof (notice as { name?: unknown }).name === "string" ? (notice as { name: string }).name : "";
  if (!id || !name) return null;
  return { id, name };
}

function restoredNoticeFrom(state: unknown): string | null {
  if (!state || typeof state !== "object" || !("restoredNotice" in state)) return null;
  const name = (state as { restoredNotice?: unknown }).restoredNotice;
  return typeof name === "string" && name ? name : null;
}

function filePaths(nodes: TreeNode[]): Set<string> {
  const paths = new Set<string>();
  const walk = (items: TreeNode[]) => {
    for (const node of items) {
      if (node.type === "file") paths.add(node.path);
      if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return paths;
}

export function CableMapPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  const { tree, cableMaps, bookmarks, favorites, saveBookmarks, loading, refreshQuiet } = useWorkspace();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<CableMapDocument | null>(null);
  const [recentCleared, setRecentCleared] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const pendingDraft = useRef<CableMapDocument | null>(null);
  const diagrams = useMemo(() => filePaths(tree), [tree]);
  const knownPaths = useMemo(() => {
    const paths = new Set(diagrams);
    for (const map of cableMaps) paths.add(map.path);
    return paths;
  }, [cableMaps, diagrams]);

  const cableCounts = useMemo(() => cableCountsByFolder(cableMaps), [cableMaps]);
  const recent = useMemo(() => {
    if (recentCleared) return [];
    const stored = readRecent(localStorage);
    if (loading) return stored;
    return pruneRecent(stored, diagrams, new Set(cableMaps.map((map) => map.path)));
  }, [cableMaps, diagrams, loading, recentCleared]);

  useEffect(() => {
    if (loading || recentCleared) return;
    writeRecent(localStorage, recent);
  }, [loading, recent, recentCleared]);

  const templateEditId = location.pathname.startsWith("/tools/cables/template/")
    ? decodeURIComponent(location.pathname.slice("/tools/cables/template/".length)).split("/")[0]
    : "";
  const [templateReady, setTemplateReady] = useState("");
  useEffect(() => {
    if (!templateEditId) return;
    let dead = false;
    void api.readCableTemplate(templateEditId).then(
      (loaded) => {
        const doc = normalizeDocument(loaded.document);
        if (dead) return;
        if (doc) setDraft(doc);
        setTemplateReady(templateEditId);
      },
      () => {
        if (!dead) setTemplateReady(templateEditId);
      },
    );
    return () => {
      dead = true;
    };
  }, [templateEditId]);

  const fromGallery = location.pathname === "/tools/cables/new" ? draftFromState(location.state) : null;
  const remembered = location.pathname === "/tools/cables/new" && !fromGallery && !draft ? readCableDraft() : null;
  const activeDraft = fromGallery?.doc ?? draft ?? remembered;

  const mode = templateEditId
    ? "edit"
    : location.pathname.startsWith("/tools/cables/from-data")
      ? "data"
      : location.pathname.startsWith("/tools/cables/edit/") || location.pathname === "/tools/cables/new"
        ? "edit"
        : "start";
  const filePath = mode === "edit" && location.pathname.startsWith("/tools/cables/edit/")
    ? decodeURIComponent(location.pathname.slice("/tools/cables/edit/".length))
    : "";
  usePageTitle(mode === "edit" ? null : pageTitle(mode === "data" ? "Cable map from data" : "Cable map"));
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  const allowBack = useRef(false);
  const depart = (href: string) => {
    void (async () => {
      if (dirty) {
        const clean = await flushCableLeave();
        if (!clean) {
          setLeaveHref(href);
          return;
        }
      }
      const nextDraft = pendingDraft.current;
      pendingDraft.current = null;
      if (nextDraft) setDraft(nextDraft);
      setDirty(false);
      if (href === "__back__") {
        allowBack.current = true;
        window.setTimeout(() => window.history.go(-2), 0);
        return;
      }
      navigate(href);
    })();
  };

  const go = (href: string) => depart(href);

  const openDraft = (doc: CableMapDocument) => {
    if (dirty) {
      pendingDraft.current = doc;
      depart("/tools/cables/new");
      return;
    }
    setDraft(doc);
    navigate("/tools/cables/new");
  };

  useEffect(() => {
    if (!dirty) {
      setCableLeaveGuard(null);
      return;
    }
    const leave = (href: string) => {
      void (async () => {
        const clean = await flushCableLeave();
        if (!clean) {
          setLeaveHref(href);
          return;
        }
        const nextDraft = pendingDraft.current;
        pendingDraft.current = null;
        if (nextDraft) setDraft(nextDraft);
        setDirty(false);
        if (href === "__back__") {
          allowBack.current = true;
          window.setTimeout(() => window.history.go(-2), 0);
          return;
        }
        navigate(href);
      })();
    };
    setCableLeaveGuard(leave);
    const onClick = (event: MouseEvent) => guardDirtyClick(event, leave);
    window.addEventListener("click", onClick, true);
    window.history.pushState({ cableGuard: true }, "");
    const onPop = () => {
      window.history.pushState({ cableGuard: true }, "");
      leave("__back__");
    };
    window.addEventListener("popstate", onPop);
    return () => {
      setCableLeaveGuard(null);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      if (!allowBack.current && window.history.state?.cableGuard) window.history.back();
    };
  }, [dirty, location.pathname, location.search, navigate]);

  const leaveDialog = leaveHref ? (
    <ConfirmDialog
      title="Leave this cable map?"
      message="This schedule has unsaved edits. Leave without saving them?"
      confirmLabel="Leave"
      danger
      onConfirm={() => {
        const href = leaveHref;
        if (pendingDraft.current) {
          setDraft(pendingDraft.current);
          pendingDraft.current = null;
        }
        setLeaveHref(null);
        setDirty(false);
        if (href === "__back__") {
          allowBack.current = true;
          window.setTimeout(() => window.history.go(-2), 0);
          return;
        }
        navigate(href);
      }}
      onCancel={() => setLeaveHref(null)}
    />
  ) : null;

  if (templateEditId && templateReady !== templateEditId) {
    return <p className="cable-page">Loading template…</p>;
  }
  if (templateEditId && !activeDraft) {
    return <p className="cable-page">Template not found.</p>;
  }

  if (mode === "edit") {
    return (
      <>
          <CableEditor
          key={templateEditId || fromGallery?.templateId || filePath || "draft"}
          filePath={filePath}
          draft={activeDraft}
          templateId={templateEditId}
          bookmarked={(favorites ?? []).includes(filePath)}
          exitHref={templateEditId ? "/templates?category=Cable%20maps" : filePath ? editorExitHref(filePath, tree) : "/tools/cables"}
          onSaved={() => void refreshQuiet()}
          onDirty={setDirty}
        />
        {leaveDialog}
      </>
    );
  }

  return (
    <WorkspaceShell
      docs="cables"
      width={sidebar}
      sidebar={
        <Sidebar
          tree={tree}
          bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
          onBookmarks={(next) => void saveBookmarks(next)}
          knownPaths={knownPaths}
          recent={recent}
          onClearRecent={() => {
            writeRecent(localStorage, []);
            setRecentCleared(true);
          }}
          attentionCount={null}
          currentFolder="__cables__"
          search={query}
          onSearch={setQuery}
          onSelectFolder={(path) => go(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => go("/?trash=1")}
          cableCounts={cableCounts}
        />
      }
    >
      <main className="cable-page">
        <header className="config-head">
          <HeaderActions className="header-actions" docs="cables" backToDashboard />
        </header>
        {mode === "start" && trashNoticeFrom(location.state) ? (
          <TrashNotice
            notice={trashNoticeFrom(location.state)!}
            onUndo={async () => {
              const notice = trashNoticeFrom(location.state);
              if (!notice) return;
              await api.restoreTrash(notice.id);
              await refreshQuiet();
              navigate("/tools/cables", { replace: true, state: { restoredNotice: notice.name } });
            }}
          />
        ) : null}
        {mode === "start" && restoredNoticeFrom(location.state) ? (
          <RestoredNotice name={restoredNoticeFrom(location.state)!} />
        ) : null}
        {mode === "start" ? (
          <CableStart
            maps={cableMaps}
            query={query}
            onQuery={setQuery}
            onDraft={openDraft}
            tree={tree}
            favorites={favorites}
            onChanged={() => void refreshQuiet()}
          />
        ) : null}
        {mode === "data" ? <CableFromData onDraft={openDraft} /> : null}
      </main>
      {leaveDialog}
    </WorkspaceShell>
  );
}
