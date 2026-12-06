import { createContext, useContext } from "react";
import type { UnreadableDiagram } from "../../../server/src/readError.ts";
import type { DiagramCheckFinding } from "../lib/diagramChecks";

export type DiagramLintSnapshot = {
  findings: DiagramCheckFinding[] | null;
  unreadable: UnreadableDiagram[];
  /** Paths with muted warnings. No warning text. */
  muted: string[];
  error: string | null;
  reload: () => void;
};

export const DiagramLintContext = createContext<DiagramLintSnapshot | null>(null);

export function useSharedDiagramLint(): DiagramLintSnapshot | null {
  return useContext(DiagramLintContext);
}
