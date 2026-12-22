import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DashboardBanner } from "../components/DashboardBanner";
import { FileNameField } from "../components/FileNameField";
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
import { classifyDrag, writeDragItem, type DragItem, type DragPayload } from "../lib/drag";
import { collectPaths, dropMoveState } from "../lib/organize";
import { displayName, parentPath, joinPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import type { TreeNode } from "../types";

export type CableFolderDrag = {
  dropHighlight: { path: string; valid: boolean } | null;
  onFolderDragOver: (path: string, event: DragPayload) => void;
  onFolderDragLeave: () => void;
  onFolderDrop: (path: string, event: DragPayload) => void;
  /** True while a card is over Trash in the sidebar. */
  trashHighlight: boolean;
  onTrashDragOver: (event: DragPayload) => void;
  onTrashDragLeave: () => void;
  onTrashDrop: (event: DragPayload) => void;
};

/** What differs between cable map cards and circuit inventory cards. Cable maps are the default. */
export type LibraryCardKind = {
  /** Lower-case noun used in error messages, such as "cable map". */
  noun: string;
  renameMessage: (name: string) => string | null;
  renameTarget: (name: string) => string;
  presentHref: (path: string) => string;
  /** Omitted when the kind has no Share (HTML) download. */
  share?: (path: string) => Promise<void>;
  renameFieldId: string;
};

export const CABLE_CARD_KIND: LibraryCardKind = {
  noun: "cable map",
  renameMessage: cableRenameMessage,
  renameTarget: cableRenameTarget,
  presentHref: cableMapPresentHref,
  share: downloadCableShareHtml,
  renameFieldId: "cable-rename-name",
};

export function useCableMapActions(
  tree: TreeNode[],
  favorites: readonly string[],
  onChanged: () => void,
  cablePaths: readonly string[] = [],
  cardKind: LibraryCardKind = CABLE_CARD_KIND,
) {
  const navigate = useNavigate();
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [movePath, setMovePath] = useState<string | null>(null);
  const [deletePath, setDeletePath] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropHighlight, setDropHighlight] = useState<{ path: string; valid: boolean } | null>(null);
  const [trashHighlight, setTrashHighlight] = useState(false);
  const dragItemRef = useRef<DragItem | null>(null);
  const rejectRef = useRef<string | null>(null);
  const landedRef = useRef(false);
  const finishMoveRef = useRef<(from: string, to: string) => void>(() => undefined);
  const showErrorRef = useRef<(message: string) => void>(() => undefined);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const taken = useMemo(() => {
    const paths = collectPaths(tree);
    for (const path of cablePaths) paths.add(path);
    return paths;
  }, [cablePaths, tree]);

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
  const finishMove = (from: string, to: string) => {
    clearActionError();
    offerUndo(moveToast(displayName(from), parentPath(to)), [
      { op: "move", path: to, folder: parentPath(from), name: displayName(from) },
    ]);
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
          title="Rename"
          confirmLabel="Rename"
          onClose={closeRename}
          onConfirm={() => {
            const from = renamePath;
            const rejected = cardKind.renameMessage(renameValue);
            if (rejected) {
              showActionError(rejected, true);
              return;
            }
            const nextName = cardKind.renameTarget(renameValue);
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
                showActionError(err instanceof ApiError ? err.message : `Could not rename that ${cardKind.noun}.`, true),
            );
          }}
        >
          {renameError ? (
            <div className="error-banner" role="alert">
              {renameError}
            </div>
          ) : null}
          <FileNameField id={cardKind.renameFieldId} value={renameValue} suffix="" autoFocus onChange={setRenameValue} />
        </Modal>
      ) : null}
      {movePath ? (
        <MoveDialog
          itemPath={movePath}
          isFolder={false}
          tree={tree}
          initialFolder={parentPath(movePath)}
          dragHint={false}
          onClose={() => {
            setMovePath(null);
            clearActionError();
          }}
          onMoved={(from, to) => {
            setMovePath(null);
            finishMove(from, to);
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
                showActionError(err instanceof ApiError ? err.message : `Could not move that ${cardKind.noun} to the trash.`),
            );
          }}
        />
      ) : null}
    </>
  );

  const cancelLeave = () => {
    if (leaveTimerRef.current != null) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };
  useEffect(() => () => cancelLeave(), []);

  const onFolderDragOver = useCallback((path: string, event: DragPayload) => {
    const item = dragItemRef.current;
    const kind = item ? "item" : event.dataTransfer ? classifyDrag(event.dataTransfer) : "unknown";
    if (kind !== "item" || !item) return;
    cancelLeave();
    event.preventDefault();
    const decision = dropMoveState(item, path, taken);
    const alreadyHere = parentPath(item.path) === path;
    // A refused folder sets dropEffect to none, so the browser never fires drop.
    // The reason is kept until dragend, and cleared when the pointer reaches a valid folder.
    rejectRef.current = alreadyHere || decision.ok ? null : decision.reason;
    if (event.dataTransfer) event.dataTransfer.dropEffect = decision.ok ? "move" : "none";
    setDropHighlight((current) =>
      current?.path === path && current.valid === decision.ok ? current : { path, valid: decision.ok },
    );
  }, [taken]);

  const onFolderDragLeave = useCallback(() => {
    cancelLeave();
    // Releasing on a refused folder fires dragleave, then dragend, in the same turn.
    // Wait a tick so dragend can still read the reason. A pointer that actually left
    // the folder clears it before the card is released in empty space.
    leaveTimerRef.current = setTimeout(() => {
      leaveTimerRef.current = null;
      rejectRef.current = null;
      setDropHighlight(null);
    }, 0);
  }, []);

  useEffect(() => {
    finishMoveRef.current = finishMove;
    showErrorRef.current = showActionError;
  });

  const onFolderDrop = useCallback((path: string, event: DragPayload) => {
    cancelLeave();
    const item = dragItemRef.current;
    dragItemRef.current = null;
    rejectRef.current = null;
    landedRef.current = true;
    setDragPath(null);
    setDropHighlight(null);
    const kind = item ? "item" : event.dataTransfer ? classifyDrag(event.dataTransfer) : "unknown";
    if (kind !== "item" || !item) return;
    event.preventDefault();
    const decision = dropMoveState(item, path, taken);
    if (parentPath(item.path) === path) return;
    if (!decision.ok) {
      showErrorRef.current(decision.reason);
      return;
    }
    void api.move(item.path, path).then(
      (moved) => finishMoveRef.current(item.path, moved.path),
      (err: unknown) =>
        showErrorRef.current(err instanceof ApiError ? err.message : `Could not move that ${cardKind.noun}.`),
    );
  }, [taken]);

  const onTrashDragOver = useCallback((event: DragPayload) => {
    if (!dragItemRef.current) return;
    cancelLeave();
    event.preventDefault();
    rejectRef.current = null;
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    setDropHighlight(null);
    setTrashHighlight(true);
  }, []);

  const onTrashDragLeave = useCallback(() => setTrashHighlight(false), []);

  // The drop opens the same question as Delete on the card.
  const onTrashDrop = useCallback((event: DragPayload) => {
    const item = dragItemRef.current;
    setTrashHighlight(false);
    if (!item) return;
    event.preventDefault();
    dragItemRef.current = null;
    rejectRef.current = null;
    landedRef.current = true;
    setDragPath(null);
    setActionError("");
    setDeletePath(item.path);
  }, []);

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
    dragPath,
    dropHighlight,
    onFolderDragOver,
    onFolderDragLeave,
    onFolderDrop,
    trashHighlight,
    onTrashDragOver,
    onTrashDragLeave,
    onTrashDrop,
    onDragStart: (event: DragEvent<HTMLElement>, path: string) => {
      const item: DragItem = { path, type: "file" };
      dragItemRef.current = item;
      landedRef.current = false;
      rejectRef.current = null;
      if (event.dataTransfer) writeDragItem(event.dataTransfer, item);
      setDragPath(path);
    },
    onDragEnd: () => {
      cancelLeave();
      const reason = rejectRef.current;
      const landed = landedRef.current;
      dragItemRef.current = null;
      rejectRef.current = null;
      landedRef.current = false;
      setDragPath(null);
      setDropHighlight(null);
      setTrashHighlight(false);
      if (!landed && reason) showActionError(reason);
    },
    onDragOver: () => undefined,
    onDrop: () => undefined,
    onFavorite: (path: string) => {
      clearActionError();
      void api.toggleFavorite(path).then(
        () => onChanged(),
        () => showActionError(`Could not bookmark that ${cardKind.noun}.`),
      );
    },
    onPresent: (path: string) => startPresentation(() => navigate(cardKind.presentHref(path))),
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
        (err: unknown) => showActionError(err instanceof ApiError ? err.message : `Could not duplicate that ${cardKind.noun}.`),
      );
    },
    onDelete: (path: string) => {
      clearActionError();
      setDeletePath(path);
    },
    onShare: cardKind.share
      ? (path: string) => {
          clearActionError();
          void cardKind.share?.(path).catch((err: unknown) => {
            showActionError(err instanceof Error ? err.message : `Could not share that ${cardKind.noun}.`);
          });
        }
      : undefined,
  };
}
