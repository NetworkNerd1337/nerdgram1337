import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { closureById, spliceDiagramSvg, strandsSvg, trunkById } from "../../../server/src/cableMap/fiber.ts";

/** The fiber cable the strands tab shows: the chosen one, or the first on the map. */
export function activeFiberCable(doc: CableMapDocument, id: string): string {
  return trunkById(doc, id)?.id ?? doc.trunks[0]?.id ?? "";
}

/** The splice point the splices tab shows: the chosen one, or the first on the map. */
export function activeSplicePoint(doc: CableMapDocument, id: string): string {
  return closureById(doc, id)?.id ?? doc.closures?.[0]?.id ?? "";
}

/** The strand picture on screen: transparent, in the open theme's ink. */
export function strandsScreenSvg(doc: CableMapDocument, cableId: string): string {
  return strandsSvg(doc, cableId, { background: null, ink: "var(--ink)", inkSoft: "var(--ink-soft)" });
}

/** The splice diagram on screen: transparent, in the open theme's ink. */
export function spliceScreenSvg(doc: CableMapDocument, closureId: string): string {
  return spliceDiagramSvg(doc, closureId, { background: null, ink: "var(--ink)", inkSoft: "var(--ink-soft)" });
}
