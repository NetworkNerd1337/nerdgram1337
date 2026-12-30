import type { LibraryActions } from "./libraryActionsContext";
import { siteLinkPath } from "../../../server/src/sites/model.ts";
import type { LibraryMenuItem } from "./libraryMenu";
import { libraryEditHref } from "./circuitPaths";

type CommonActions = { onRename: () => void; onMove: () => void; onDuplicate: () => void; onDelete: () => void };

function openTab(href: string) {
  window.open(href, "_blank", "noopener");
}

function changeItems(actions: CommonActions): LibraryMenuItem[] {
  return [
    { label: "Rename", onSelect: actions.onRename, separated: true },
    { label: "Move to folder", onSelect: actions.onMove },
    { label: "Duplicate", onSelect: actions.onDuplicate },
    { label: "Delete", onSelect: actions.onDelete, danger: true, separated: true },
  ];
}

/** Add to site package for a document. A package cannot hold another package. */
export function addToSiteAction(actions: LibraryActions | null, path: string): (() => void) | undefined {
  return actions && siteLinkPath(path) ? () => actions.addToSite([path]) : undefined;
}

/** One order for every file menu. An action the caller leaves out is not listed. */
export function fileMenuItems(
  actions: CommonActions & {
    href: string;
    onOpen: () => void;
    favorited: boolean;
    onPresent?: () => void;
    onFavorite?: () => void;
    onShare?: () => void;
    onAddToSite?: () => void;
  },
): LibraryMenuItem[] {
  return [
    { label: "Open", onSelect: actions.onOpen },
    { label: "Open in new tab", onSelect: () => openTab(actions.href) },
    ...(actions.onPresent ? [{ label: "Present", onSelect: actions.onPresent, separated: true }] : []),
    ...(actions.onFavorite
      ? [{ label: actions.favorited ? "Remove bookmark" : "Bookmark", onSelect: actions.onFavorite, separated: !actions.onPresent }]
      : []),
    ...(actions.onShare ? [{ label: "Share", onSelect: actions.onShare }] : []),
    ...(actions.onAddToSite ? [{ label: "Add to site package", onSelect: actions.onAddToSite }] : []),
    ...changeItems(actions),
  ];
}

export function folderMenuItems(
  path: string,
  actions: Partial<CommonActions> & { onOpen: () => void; onNewDiagram?: () => void },
): LibraryMenuItem[] {
  const { onRename, onMove, onDuplicate, onDelete } = actions;
  return [
    { label: "Open", onSelect: actions.onOpen },
    { label: "Open in new tab", onSelect: () => openTab(path ? `/?folder=${encodeURIComponent(path)}` : "/") },
    ...(actions.onNewDiagram ? [{ label: "New diagram here", onSelect: actions.onNewDiagram, separated: true }] : []),
    // The library's top level cannot be renamed, moved, copied, or deleted.
    ...(path && onRename && onMove && onDuplicate && onDelete ? changeItems({ onRename, onMove, onDuplicate, onDelete }) : []),
  ];
}

/** A file listed outside a card, such as in the sidebar tree or Recent. */
export function listedFileItems(actions: LibraryActions, path: string, favorited: boolean, onOpen: () => void): LibraryMenuItem[] {
  return fileMenuItems({
    href: libraryEditHref(path),
    onOpen,
    favorited,
    onPresent: () => actions.present(path),
    onFavorite: () => actions.toggleBookmark(path),
    onShare: () => actions.share(path),
    onAddToSite: addToSiteAction(actions, path),
    onRename: () => actions.rename(path, false),
    onMove: () => actions.move(path, false),
    onDuplicate: () => actions.duplicate(path),
    onDelete: () => actions.trash(path),
  });
}

export function listedFolderItems(actions: LibraryActions, path: string, onOpen: () => void): LibraryMenuItem[] {
  return folderMenuItems(path, {
    onOpen,
    onNewDiagram: () => actions.newDiagram(path),
    onRename: () => actions.rename(path, true),
    onMove: () => actions.move(path, true),
    onDuplicate: () => actions.duplicate(path),
    onDelete: () => actions.trash(path),
  });
}
