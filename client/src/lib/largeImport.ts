import { countDiagramNodes } from "./renderWait";
import { formatCount } from "./formatTime";
import { hubLayoutApplies, hubLeafCount } from "../../../server/src/hubLayout.ts";

/** Show the From data warning at this many nodes, or this many leaf neighbors. */
export const LARGE_IMPORT_NODES = 200;
export const LARGE_IMPORT_LEAVES = 50;

export type LargeImportAdvice = {
  nodes: number;
  message: string;
  /** Compact and Radial would move this diagram, so the choice is offered. */
  hubLayout: boolean;
};

export function largeImportAdvice(source: string, nodeCount: number): LargeImportAdvice | null {
  const nodes = Math.max(0, nodeCount, countDiagramNodes(source));
  const leaves = hubLeafCount(source);
  if (nodes < LARGE_IMPORT_NODES && leaves < LARGE_IMPORT_LEAVES) return null;
  const count = formatCount(nodes);
  const slow = `This diagram has ${count} nodes. Rendering a diagram this large can take a while.`;
  const hubLayout = hubLayoutApplies(source);
  if (leaves >= LARGE_IMPORT_LEAVES) {
    const choice = hubLayout
      ? "Compact or Radial keeps it readable."
      : "Compact and Radial apply only to a diagram that is the hub and its leaves, so this one keeps the rank layout.";
    return {
      nodes,
      message: `${slow} Default rank draws this hub as one long column, so the preview can shrink it until it is hard to read. ${choice}`,
      hubLayout,
    };
  }
  return { nodes, message: slow, hubLayout };
}
