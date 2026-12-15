import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MoveDialog } from "../components/MoveDialog";
import { Modal } from "../components/Modal";
import { cableMapPresentHref } from "../lib/cablePaths";
import { downloadCableShareHtml } from "../lib/shareCable";
import { cableRenameMessage, cableRenameTarget } from "../lib/cableLibrary";
import { displayName, parentPath, joinPath } from "../lib/paths";
import { startPresentation } from "../lib/presentationFullscreen";
import type { TreeNode } from "../types";

export function useCableMapActions(tree: TreeNode[], favorites: readonly string[], onChanged: () => void) {
  const navigate = useNavigate();
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [movePath, setMovePath] = useState<string | null>(null);
  const [deletePath, setDeletePath] = useState<string | null>(null);
  const [error, setError] = useState("");

  const dialogs: ReactNode = (
    <>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {renamePath ? (
        <Modal
          title={`Rename ${displayName(renamePath)}`}
          confirmLabel="Rename"
          onClose={() => setRenamePath(null)}
          onConfirm={() => {
            const from = renamePath;
            const rejected = cableRenameMessage(renameValue);
            if (rejected) {
              setError(rejected);
              return;
            }
            const nextName = cableRenameTarget(renameValue);
            if (!nextName) {
              setError("Name is required");
              return;
            }
            const to = joinPath(parentPath(from), nextName);
            void api.rename(from, to).then(
              () => {
                setRenamePath(null);
                setError("");
                onChanged();
              },
              (err: unknown) => setError(err instanceof ApiError ? err.message : "Could not rename that cable map."),
            );
          }}
        >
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
          onClose={() => setMovePath(null)}
          onMoved={() => {
            setMovePath(null);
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
          onCancel={() => setDeletePath(null)}
          onConfirm={() => {
            const path = deletePath;
            setDeletePath(null);
            void api.delete(path, true).then(
              () => onChanged(),
              (err: unknown) => setError(err instanceof ApiError ? err.message : "Could not move that cable map to the trash."),
            );
          }}
        />
      ) : null}
    </>
  );

  return {
    dialogs,
    dialogOpen: renamePath !== null || movePath !== null || deletePath !== null,
    favorited: (path: string) => favorites.includes(path),
    dragPath: null as string | null,
    onDragStart: () => undefined,
    onDragEnd: () => undefined,
    onDragOver: () => undefined,
    onDrop: () => undefined,
    onFavorite: (path: string) => {
      void api.toggleFavorite(path).then(() => onChanged(), () => setError("Could not bookmark that cable map."));
    },
    onPresent: (path: string) => startPresentation(() => navigate(cableMapPresentHref(path))),
    onRename: (path: string) => {
      setRenameValue(displayName(path));
      setRenamePath(path);
    },
    onMove: (path: string) => setMovePath(path),
    onDuplicate: (path: string) => {
      void api.duplicate(path).then(
        () => onChanged(),
        (err: unknown) => setError(err instanceof ApiError ? err.message : "Could not duplicate that cable map."),
      );
    },
    onDelete: (path: string) => setDeletePath(path),
    onShare: (path: string) => {
      setError("");
      void downloadCableShareHtml(path).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not share that cable map.");
      });
    },
  };
}
