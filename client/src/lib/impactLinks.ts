import type { ImpactKind, ImpactPlace } from "../../../server/src/impact.ts";
import { libraryEditHref } from "./circuitPaths";
import { editorHref } from "./diagramSearch";
import { impactQuery, type ImpactItem } from "./impactItems";
import { targetSearch } from "./valueFindMatches";

export const IMPACT_HREF = "/impact";

/** The Impact view for one row of a document. */
export function impactHref(kind: ImpactKind, path: string, id: string): string {
  return impactItemsHref([{ kind, path, id }]);
}

/** The Impact view for several things out of service together. */
export function impactItemsHref(items: readonly ImpactItem[]): string {
  return items.length > 0 ? `${IMPACT_HREF}?${impactQuery(items)}` : IMPACT_HREF;
}

/** The link that opens a document on a row or line. */
export function placeHref(place: ImpactPlace): string {
  return place.kind === "diagram" ? editorHref(place.path, place.target?.line, "") : libraryEditHref(place.path) + targetSearch(place.target);
}

export const IMPACT_KIND_LABELS: Record<ImpactKind, string> = { device: "Device", cable: "Cable", fiber: "Fiber cable", circuit: "Circuit", pdu: "PDU" };
