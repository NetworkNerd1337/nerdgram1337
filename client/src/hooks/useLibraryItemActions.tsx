import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ApiError, api } from "../api";
import { AffectedLinksDialog } from "../components/AffectedLinksDialog";
import { DataFileDialog } from "../components/DataFileDialog";
import { Modal } from "../components/Modal";
import { MoveDialog } from "../components/MoveDialog";
import { confirmChoice } from "../lib/confirmChoice";
import { moveToast, newestTrashId, renameToast, trashToast, type UndoStep } from "../lib/dashboardUndo";
import { dataMoveSentence, deleteDataPrompt, duplicateDataPrompt, duplicateStatus } from "../lib/dataFiles";
import { libraryFileKind } from "../lib/libraryFile";
import { explainOrganizeError, moveBlockReason } from "../lib/organize";
import { brokenLinksText, skippedLinksSentence, updateLinksText } from "../lib/linkPrompts";
import { basename, displayName, joinPath, parentPath } from "../lib/paths";
import { noteRecentMove } from "../lib/recent";
import { AddToSiteDialog, addedToSiteMessage } from "../sites/AddToSiteDialog";
import type { TrashItem, TreeNode } from "../types";

type LinkPrompt = { title: string; intro: string; files: string[]; confirmLabel: string; run: () => Promise<void> };
type DataPrompt = {
  title: string;
  intro: string;
  files: string[];
  primaryLabel: string;
  secondaryLabel: string;
  primary: () => Promise<void>;
  secondary: () => Promise<void>;
};

export type LibraryItemActionOptions = {
  tree: TreeNode[];
  /** The folder the move dialog opens on. Leave it out to open on the item's own folder. */
  moveFolder?: string;
  /** A diagram's title, for the name of a shared page. */
  titleOf?: (path: string) => string | null | undefined;
  offerUndo: (message: string, steps: readonly UndoStep[]) => void;
  /** `text` is the full sentence. `detail` is only the part an Undo notice does not already say. */
  onStatus: (text: string | null, detail?: string) => void;
  onWarning: (text: string) => void;
  /** `shown` is true when the open dialog already shows the message. */
  onError: (text: string, shown?: boolean) => void;
  clearError: () => void;
  refresh: () => Promise<void>;
  /** Before the list reloads, so a page that shows a moved folder can follow it. */
  onMoved?: (from: string, to: string, isFolder: boolean) => void;
  /** Before the list reloads. */
  onDeleted?: (path: string) => void;
  onTrash?: (items: TrashItem[]) => void;
};

function organizeDetail(result: {
  updated?: string[];
  skippedLocked?: string[];
  dataFiles?: { from: string; to: string }[];
}): string {
  const parts: string[] = [];
  if (result.updated?.length) parts.push(`Updated links in ${result.updated.join(", ")}.`);
  const skipped = skippedLinksSentence(result.skippedLocked);
  if (skipped) parts.push(skipped);
  const data = dataMoveSentence(result.dataFiles ?? []);
  if (data) parts.push(data);
  return parts.join(" ");
}

/**
 * Rename, move, duplicate, delete, and share for a file or folder in the library, with their dialogs.
 * The dashboard and the app-wide host both use it, so every menu asks the same questions.
 */
export function useLibraryItemActions(options: LibraryItemActionOptions) {
  const { tree, offerUndo, onStatus, onWarning, onError, clearError, refresh } = options;
  const [renameTarget, setRenameTarget] = useState<{ path: string; isFolder: boolean } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [moveTarget, setMoveTarget] = useState<{ path: string; isFolder: boolean } | null>(null);
  const [linkPrompt, setLinkPrompt] = useState<LinkPrompt | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [dataPrompt, setDataPrompt] = useState<DataPrompt | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const [siteDocuments, setSiteDocuments] = useState<readonly string[] | null>(null);

  const rename = (path: string, isFolder: boolean) => {
    setRenameValue(displayName(path));
    setRenameError("");
    setRenameTarget({ path, isFolder });
  };

  const applyRename = async (from: string, to: string, isFolder: boolean, updateLinks?: boolean) => {
    const result = updateLinks ? await api.rename(from, to, true) : await api.rename(from, to);
    noteRecentMove(from, result.path, isFolder);
    options.onMoved?.(from, result.path, isFolder);
    await refresh();
    const detail = organizeDetail(result);
    onStatus(detail ? `Renamed. ${detail}` : "Renamed.", detail);
    offerUndo(renameToast(displayName(result.path)), [
      { op: "rename", path: result.path, to: from, name: displayName(from) },
    ]);
  };

  const confirmRename = async () => {
    if (!renameTarget) return;
    const { path: from, isFolder } = renameTarget;
    clearError();
    setRenameError("");
    try {
      const kind = libraryFileKind(from);
      const rejected = isFolder ? null : kind.renameMessage(renameValue);
      if (rejected) throw new Error(rejected);
      const nextName = isFolder ? renameValue.trim() : kind.renameTarget(renameValue);
      if (!nextName) throw new Error("Name is required");
      const to = joinPath(parentPath(from), nextName);
      try {
        await applyRename(from, to, isFolder);
      } catch (err) {
        if (!(err instanceof ApiError && err.code === "links")) throw err;
        setLinkPrompt({
          ...updateLinksText(err.files ?? [], "Renaming"),
          files: err.files ?? [],
          confirmLabel: "Rename and update links",
          run: () => applyRename(from, to, isFolder, true),
        });
      }
      setRenameTarget(null);
    } catch (err) {
      const text = err instanceof Error ? err.message : "Action failed";
      setRenameError(text);
      onError(text, true);
    }
  };

  const finishTrash = async (path: string, confirmLinks: boolean, deleteData?: boolean) => {
    try {
      const deleted = await api.delete(path, confirmLinks, deleteData);
      if (deleted?.message) onStatus(deleted.message, deleted.message);
    } catch (err) {
      if (err instanceof ApiError && err.code === "data") {
        setDataPrompt({
          ...deleteDataPrompt(),
          files: err.files ?? [],
          primary: () => finishTrash(path, confirmLinks, true),
          secondary: () => finishTrash(path, confirmLinks, false),
        });
        return;
      }
      throw err;
    }
    options.onDeleted?.(path);
    await refresh();
    const listed = await api.trash();
    options.onTrash?.(listed.items);
    const id = newestTrashId(listed.items, path);
    if (id) offerUndo(trashToast(displayName(path)), [{ op: "restore", trashId: id, name: displayName(path) }]);
  };

  const trash = async (path: string) => {
    const ok = await confirmChoice({
      title: "Move to trash",
      message: `Move "${displayName(path)}" to the trash? You can restore it later.`,
      confirmLabel: "Move to trash",
      danger: true,
    });
    if (!ok) return;
    clearError();
    try {
      await finishTrash(path, false);
    } catch (err) {
      if (err instanceof ApiError && err.code === "linked") {
        setLinkPrompt({
          ...brokenLinksText(err.files ?? []),
          files: err.files ?? [],
          confirmLabel: "Move to trash anyway",
          run: () => finishTrash(path, true),
        });
        return;
      }
      onError(explainOrganizeError(err));
    }
  };

  const afterMove = async (from: string, to: string, isFolder: boolean, detail?: string) => {
    noteRecentMove(from, to, isFolder);
    setMoveTarget(null);
    clearError();
    const base = `Moved ${basename(from)} to ${to || "the workspace root"}.`;
    onStatus(detail ? `${base} ${detail}` : base, detail);
    offerUndo(moveToast(displayName(from), parentPath(to)), [
      { op: "move", path: to, folder: parentPath(from), name: displayName(from) },
    ]);
    options.onMoved?.(from, to, isFolder);
    await refresh();
  };

  /** Move without the dialog, for a drop on a folder. */
  const moveTo = async (from: string, toFolder: string, isFolder: boolean) => {
    const reason = moveBlockReason(from, isFolder, toFolder);
    if (reason) {
      onWarning(reason);
      return;
    }
    try {
      const result = await api.move(from, toFolder);
      await afterMove(from, result.path, isFolder, organizeDetail(result));
    } catch (err) {
      onStatus(null);
      if (err instanceof ApiError && err.code === "links") {
        setLinkPrompt({
          ...updateLinksText(err.files ?? [], "Moving"),
          files: err.files ?? [],
          confirmLabel: "Move and update links",
          run: async () => {
            const result = await api.move(from, toFolder, true);
            await afterMove(from, result.path, isFolder, organizeDetail(result));
          },
        });
        return;
      }
      if (err instanceof ApiError && err.code === "collision") {
        onWarning("That folder already has an item with this name. Use Move to folder to keep both.");
        return;
      }
      onError(explainOrganizeError(err));
    }
  };

  const duplicate = async (path: string, copyData?: boolean) => {
    clearError();
    try {
      const result = await api.duplicate(path, copyData);
      const text = duplicateStatus(result.path, result.dataFiles ?? [], copyData === false);
      onStatus(text, text);
      await refresh();
    } catch (err) {
      onStatus(null);
      if (err instanceof ApiError && err.code === "data") {
        setDataPrompt({
          ...duplicateDataPrompt(),
          files: err.files ?? [],
          primary: () => duplicate(path, true),
          secondary: () => duplicate(path, false),
        });
        return;
      }
      onError(explainOrganizeError(err));
    }
  };

  const share = (path: string) => {
    const kind = libraryFileKind(path);
    clearError();
    void kind.share(path, options.titleOf?.(path)?.trim() ?? "").catch((err: unknown) => {
      onError(err instanceof Error ? err.message : `Could not share that ${kind.noun}.`);
    });
  };

  const answerData = (pick: "primary" | "secondary") => {
    const prompt = dataPrompt;
    if (!prompt) return;
    setDataBusy(true);
    clearError();
    void prompt[pick]()
      .then(() => setDataPrompt(null))
      .catch((err: unknown) => onError(explainOrganizeError(err)))
      .finally(() => setDataBusy(false));
  };

  const open = renameTarget !== null || moveTarget !== null || linkPrompt !== null || dataPrompt !== null || siteDocuments !== null;
  // Drawn on the body, so a dialog opened from Recent or Bookmarks sits over that dialog.
  const dialogs: ReactNode = open
    ? createPortal(
        <>
          {renameTarget ? (
            <Modal
              title="Rename"
              confirmLabel="Rename"
              onClose={() => setRenameTarget(null)}
              onConfirm={() => void confirmRename()}
            >
              {renameError ? (
                <div className="error-banner" role="alert">
                  {renameError}
                </div>
              ) : null}
              <label htmlFor="name-input">{renameTarget.isFolder ? "Folder name" : "File name"}</label>
              <input
                id="name-input"
                autoFocus
                value={renameValue}
                onChange={(event) => {
                  setRenameValue(event.target.value);
                  setRenameError("");
                }}
              />
            </Modal>
          ) : null}
          {moveTarget ? (
            <MoveDialog
              itemPath={moveTarget.path}
              isFolder={moveTarget.isFolder}
              tree={tree}
              initialFolder={options.moveFolder ?? parentPath(moveTarget.path)}
              onClose={() => setMoveTarget(null)}
              onMoved={(from, to, detail) => void afterMove(from, to, moveTarget.isFolder, detail)}
            />
          ) : null}
          {siteDocuments ? (
            <AddToSiteDialog
              documents={siteDocuments}
              onClose={() => setSiteDocuments(null)}
              onAdded={(result) => {
                setSiteDocuments(null);
                const text = addedToSiteMessage(result);
                onStatus(text, text);
                void refresh();
              }}
            />
          ) : null}
          {dataPrompt ? (
            <DataFileDialog
              title={dataPrompt.title}
              intro={dataPrompt.intro}
              files={dataPrompt.files}
              primaryLabel={dataPrompt.primaryLabel}
              secondaryLabel={dataPrompt.secondaryLabel}
              busy={dataBusy}
              onClose={() => {
                if (!dataBusy) setDataPrompt(null);
              }}
              onPrimary={() => answerData("primary")}
              onSecondary={() => answerData("secondary")}
            />
          ) : null}
          {linkPrompt ? (
            <AffectedLinksDialog
              title={linkPrompt.title}
              intro={linkPrompt.intro}
              files={linkPrompt.files}
              confirmLabel={linkPrompt.confirmLabel}
              busy={linkBusy}
              onClose={() => {
                if (!linkBusy) setLinkPrompt(null);
              }}
              onConfirm={() => {
                const prompt = linkPrompt;
                setLinkBusy(true);
                clearError();
                void prompt
                  .run()
                  .then(() => setLinkPrompt(null))
                  .catch((err: unknown) => onError(explainOrganizeError(err)))
                  .finally(() => setLinkBusy(false));
              }}
            />
          ) : null}
        </>,
        document.body,
      )
    : null;

  return {
    rename,
    move: (path: string, isFolder: boolean) => setMoveTarget({ path, isFolder }),
    moveTo,
    duplicate: (path: string) => duplicate(path),
    trash,
    share,
    /** Choose a site package for these documents. */
    addToSite: (paths: readonly string[]) => setSiteDocuments(paths),
    dialogs,
    open,
    renaming: renameTarget !== null,
    busy: linkBusy || dataBusy,
  };
}
