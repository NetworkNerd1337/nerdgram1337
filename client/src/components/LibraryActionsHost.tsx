import { useMemo, useRef, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useLibraryItemActions } from "../hooks/useLibraryItemActions";
import { useUndoToasts } from "../hooks/useUndoToasts";
import { LibraryActionsContext, type LibraryActions } from "../lib/libraryActionsContext";
import { announceLibraryChange } from "../lib/libraryChange";
import { presentHref } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import type { TreeNode } from "../types";
import { ToastStack } from "./ToastStack";

/** File and folder actions for every page outside the dashboard, such as the sidebar tree in Settings. */
export function LibraryActionsHost({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [tree, setTree] = useState<TreeNode[]>([]);
  const { toasts, dismissToast, offerUndo, notify } = useUndoToasts({
    onSummary: (summary) => notify(summary),
    onUndone: announceLibraryChange,
  });
  const actions = useLibraryItemActions({
    tree,
    offerUndo,
    onStatus: (_text, detail) => {
      if (detail) notify(detail);
    },
    onWarning: notify,
    onError: (text, shown) => {
      if (!shown) notify(text);
    },
    clearError: () => undefined,
    refresh: async () => announceLibraryChange(),
  });
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  const value = useMemo<LibraryActions>(
    () => ({
      openFolder: (path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/"),
      newDiagram: (folder) => navigate(folder ? `/?folder=${encodeURIComponent(folder)}&new=diagram` : "/?new=diagram"),
      present: (path) => startPresentation(() => navigate(presentHref(path))),
      toggleBookmark: (path) => {
        void api.toggleFavorite(path).then(announceLibraryChange, () => notify("Could not change that bookmark."));
      },
      share: (path) => latest.current.share(path),
      rename: (path, isFolder) => latest.current.rename(path, isFolder),
      move: (path, isFolder) => {
        void api.tree().then(
          (result) => {
            setTree(result.tree);
            latest.current.move(path, isFolder);
          },
          (err: unknown) => notify(err instanceof Error ? err.message : "Could not read the folders."),
        );
      },
      duplicate: (path) => void latest.current.duplicate(path),
      trash: (path) => void latest.current.trash(path),
      addToSite: (paths) => latest.current.addToSite(paths),
      offerUndo,
    }),
    [navigate, notify, offerUndo],
  );

  return (
    <LibraryActionsContext.Provider value={value}>
      {children}
      {actions.dialogs}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </LibraryActionsContext.Provider>
  );
}
