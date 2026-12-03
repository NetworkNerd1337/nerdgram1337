import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useWorkspace } from "../hooks/useWorkspace";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { formatDateTime } from "../lib/formatTime";
import { pageTitle } from "../lib/pageTitle";
import { readRecent, writeRecent, type RecentEntry } from "../lib/recent";

type EditorRow = {
  path: string;
  instanceName: string;
  hostname: string;
  instanceId: string;
  acquiredAt: string;
  stale: boolean;
};

export function EditorsPage() {
  useDateTimeFormat();
  usePageTitle(pageTitle("Who's editing"));
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  const { tree, bookmarks, saveBookmarks } = useWorkspace();
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent(window.localStorage));
  const [rows, setRows] = useState<EditorRow[] | null>(null);
  const [error, setError] = useState("");
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: true,
    conflictOpen: false,
  });

  useEffect(() => {
    let timer = 0;
    let cancelled = false;
    const load = () => {
      void api
        .editors()
        .then((result) => {
          if (!cancelled) {
            setRows(result.editors);
            setError("");
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not read editor locks.");
        });
    };
    load();
    timer = window.setInterval(load, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <WorkspaceShell
      sidebar={
        <Sidebar
          tree={tree}
          bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
          onBookmarks={(next) => void saveBookmarks(next)}
          knownPaths={new Set<string>()}
          recent={recent}
          onClearRecent={() => {
            writeRecent(window.localStorage, []);
            setRecent([]);
          }}
          attentionCount={null}
          currentFolder="__editing__"
          search=""
          onSearch={() => navigate("/")}
          onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => navigate("/")}
        />
      }
      width={sidebar}
      docs="editing"
    >
      <main className="main editors-page">
        <header className="page-header">
          <h1>Who's editing</h1>
        </header>
        <p className="sidebar-hint">
          Open diagrams in this library. The list is read from the editor locks and does not take or break a lock.
        </p>
        {error ? <p className="error-banner">{error}</p> : null}
        {rows && rows.length === 0 ? <p>No diagrams are open.</p> : null}
        {rows && rows.length > 0 ? (
          <table className="editors-table">
            <thead>
              <tr>
                <th>Diagram</th>
                <th>Instance</th>
                <th>Opened</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.path}:${row.instanceId}:${row.acquiredAt}`}>
                  <td>
                    <Link to={`/edit/${row.path}`}>{row.path.replace(/\.mmd$/i, "")}</Link>
                  </td>
                  <td>
                    {row.instanceName}
                    {row.hostname && row.hostname !== row.instanceName ? ` (${row.hostname})` : ""}
                  </td>
                  <td>{formatDateTime(row.acquiredAt)}</td>
                  <td>{row.stale ? "Stale" : "Editing"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
