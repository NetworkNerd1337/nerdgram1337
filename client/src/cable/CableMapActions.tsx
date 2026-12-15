import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DashboardBanner } from "../components/DashboardBanner";
import { MoveDialog } from "../components/MoveDialog";
import { Modal } from "../components/Modal";
import { ToastStack, type ToastItem } from "../components/ToastStack";
import { cableMapPresentHref } from "../lib/cablePaths";
import { downloadCableShareHtml } from "../lib/shareCable";
import { cableRenameMessage, cableRenameTarget } from "../lib/cableLibrary";
import {
  isTextField,
  moveToast,
  newestTrashId,
  pushToastList,
  renameToast,
  runUndo,
  trashToast,
  undoSummary,
  type UndoStep,
} from "../lib/dashboardUndo";
import { displayName, parentPath, joinPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import type { TreeNode } from "../types";

export function useCableMapActions(tree: TreeNode[], favorites: readonly string[], onChanged: () => void) {
  const navigate = useNavigate();
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [movePath, setMovePath] = useState<string | null>(null);
  const [deletePath, setDeletePath] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);

  const replaceToasts = (recipe: (current: ToastItem[]) => ToastItem[]) => {
    setToasts((current) => {
      const next = recipe(current);
      toastsRef.current = next;
      return next;
    });
  };
  const dismissToast = (id: string) => {
    replaceToasts((current) => current.filter((item) => item.id !== id));
  };
  const clearActionError = () => {
    setActionError("");
    setRenameError("");
  };
  const showActionError = (message: string, inRename = false) => {
    setActionError(message);
    setRenameError(inRename ? message : "");
  };
  const performUndo = async (id: string, steps: UndoStep[]) => {
    replaceToasts((current) => current.filter((item) => item.id !== id));
    const results = await runUndo(steps, {
      restoreTrash: (trashId) => api.restoreTrash(trashId),
      move: (path, folder, updateLinks) => api.move(path, folder, updateLinks),
      rename: (from, to, updateLinks) => api.rename(from, to, updateLinks),
      readFile: (path) => api.readFile(path),
      writeFile: (path, content, options) => api.writeFile(path, content, options),
      readCableMap: async (path) => {
        const file = await api.readCableMap(path);
        return { hash: file.hash, document: file.document };
      },
      writeCableMap: (path, document, options) =>
        api.writeCableMap(path, { ...document } as Parameters<typeof api.writeCableMap>[1], options),
    });
    const summary = undoSummary(results);
    if (summary) setActionError(summary);
    onChanged();
  };
  const offerUndo = (message: string, steps: readonly UndoStep[]) => {
    if (steps.length === 0) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const copy = [...steps];
    replaceToasts((current) =>
      pushToastList(current, {
        id,
        message,
        onUndo: () => {
          void performUndo(id, copy);
        },
      }),
    );
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.shiftKey || event.defaultPrevented) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      if (isTextField(event.target)) return;
      const latest = toastsRef.current[0];
      if (!latest?.onUndo) return;
      event.preventDefault();
      latest.onUndo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const closeRename = () => {
    setRenamePath(null);
    clearActionError();
  };

  const banner: ReactNode = actionError ? (
    <DashboardBanner tone="error" text={actionError} onDismiss={clearActionError} />
  ) : null;

  const dialogs: ReactNode = (
    <>
      {renamePath ? (
        <Modal
          title={`Rename ${displayName(renamePath)}`}
          confirmLabel="Rename"
          onClose={closeRename}
          onConfirm={() => {
            const from = renamePath;
            const rejected = cableRenameMessage(renameValue);
            if (rejected) {
              showActionError(rejected, true);
              return;
            }
            const nextName = cableRenameTarget(renameValue);
            if (!nextName) {
              showActionError("Name is required", true);
              return;
            }
            const to = joinPath(parentPath(from), nextName);
            void api.rename(from, to).then(
              (result) => {
                setRenamePath(null);
                clearActionError();
                offerUndo(renameToast(displayName(result.path)), [
                  { op: "rename", path: result.path, to: from, name: displayName(from) },
                ]);
                onChanged();
              },
              (err: unknown) =>
                showActionError(err instanceof ApiError ? err.message : "Could not rename that cable map.", true),
            );
          }}
        >
          {renameError ? (
            <div className="error-banner" role="alert">
              {renameError}
            </div>
          ) : null}
          <label className="cable-field">
            Name
            <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
          </label>
        </Modal>
      ) : null}
      {movePath ? (
        <MoveDialog
          itemPath={movePath}
          isFolder={false}
          tree={tree}
          initialFolder={parentPath(movePath)}
          onClose={() => {
            setMovePath(null);
            clearActionError();
          }}
          onMoved={(from, to) => {
            setMovePath(null);
            clearActionError();
            offerUndo(moveToast(displayName(from), parentPath(to)), [
              { op: "move", path: to, folder: parentPath(from), name: displayName(from) },
            ]);
            onChanged();
          }}
        />
      ) : null}
      {deletePath ? (
        <ConfirmDialog
          title="Move to trash"
          message={`Move "${displayName(deletePath)}" to the trash? You can restore it later.`}
          confirmLabel="Move to trash"
          danger
          onCancel={() => {
            setDeletePath(null);
            clearActionError();
          }}
          onConfirm={() => {
            const path = deletePath;
            setDeletePath(null);
            void api.delete(path, true).then(
              async () => {
                const listed = await api.trash();
                const id = newestTrashId(listed.items, path);
                if (id) {
                  offerUndo(trashToast(displayName(path)), [{ op: "restore", trashId: id, name: displayName(path) }]);
                }
                onChanged();
              },
              (err: unknown) =>
                showActionError(err instanceof ApiError ? err.message : "Could not move that cable map to the trash."),
            );
          }}
        />
      ) : null}
    </>
  );

  const notices: ReactNode = (
    <>
      {banner}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );

  return {
    banner,
    notices,
    dialogs,
    dialogOpen: renamePath !== null || movePath !== null || deletePath !== null,
    favorited: (path: string) => favorites.includes(path),
    dragPath: null as string | null,
    onDragStart: () => undefined,
    onDragEnd: () => undefined,
    onDragOver: () => undefined,
    onDrop: () => undefined,
    onFavorite: (path: string) => {
      clearActionError();
      void api.toggleFavorite(path).then(
        () => onChanged(),
        () => showActionError("Could not bookmark that cable map."),
      );
    },
    onPresent: (path: string) => startPresentation(() => navigate(cableMapPresentHref(path))),
    onRename: (path: string) => {
      clearActionError();
      setRenameValue(displayName(path));
      setRenamePath(path);
    },
    onMove: (path: string) => {
      clearActionError();
      setMovePath(path);
    },
    onDuplicate: (path: string) => {
      clearActionError();
      void api.duplicate(path).then(
        () => onChanged(),
        (err: unknown) => showActionError(err instanceof ApiError ? err.message : "Could not duplicate that cable map."),
      );
    },
    onDelete: (path: string) => {
      clearActionError();
      setDeletePath(path);
    },
    onShare: (path: string) => {
      clearActionError();
      void downloadCableShareHtml(path).catch((err: unknown) => {
        showActionError(err instanceof Error ? err.message : "Could not share that cable map.");
      });
    },
  };
}
