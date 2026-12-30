import { createContext, useContext } from "react";
import type { UndoStep } from "./dashboardUndo";

/** What a menu on a file or folder can do. The dashboard supplies its own. Every other page uses the app-wide host. */
export type LibraryActions = {
  openFolder: (path: string) => void;
  newDiagram: (folder: string) => void;
  present: (path: string) => void;
  toggleBookmark: (path: string) => void;
  share: (path: string) => void;
  rename: (path: string, isFolder: boolean) => void;
  move: (path: string, isFolder: boolean) => void;
  duplicate: (path: string) => void;
  trash: (path: string) => void;
  /** Choose a site package that links these documents. */
  addToSite: (paths: readonly string[]) => void;
  offerUndo: (message: string, steps: readonly UndoStep[]) => void;
};

export const LibraryActionsContext = createContext<LibraryActions | null>(null);

/** Null where nothing supplies actions. No menu is shown there. */
export function useLibraryActions(): LibraryActions | null {
  return useContext(LibraryActionsContext);
}
