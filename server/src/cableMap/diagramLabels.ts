/**
 * Cable map labels on a flowchart's links.
 *
 * A link carries `cable:<Cable ID>` tags. When a diagram sets
 * `nerdgram.cableLabels: true`, each tagged cable becomes one label line on
 * the link: the Cable ID, its media, and its length, from the linked cable
 * maps. An ID no linked map has is still shown, with a warning.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { cableTagId, parseElementTags } from "../diagramLayers.js";
import { emptyLabelPlan, type LabelPlan } from "../labelEdits.js";
import type { CableMapDocument, CableRun, FiberTrunk } from "./model.js";

export const CABLE_NOT_FOUND = "⚠ not in cable map";

/** One taggable cable: a run with a Cable ID, or a fiber trunk with a label. */
export type CableInfo = {
  /** The Cable ID as the map writes it. */
  id: string;
  kind: "run" | "trunk";
  media: string;
  length: string;
  /** The run or trunk itself, for hover text. */
  run?: CableRun;
  trunk?: FiberTrunk;
};

/** Cable IDs the maps define, keyed by lower-case ID. The first map that names an ID wins. */
export function cableIndex(maps: readonly CableMapDocument[]): Map<string, CableInfo> {
  const index = new Map<string, CableInfo>();
  const add = (info: CableInfo) => {
    const key = info.id.trim().toLowerCase();
    if (key && !index.has(key)) index.set(key, info);
  };
  for (const map of maps) {
    for (const run of map.runs) add({ id: run.label.trim(), kind: "run", media: run.media.trim(), length: run.length.trim(), run });
    for (const trunk of map.trunks) add({ id: trunk.label.trim(), kind: "trunk", media: trunk.media.trim(), length: (trunk.length ?? "").trim(), trunk });
  }
  return index;
}

/** `B1-02-R3-P1-12 · OS2 · 30 m`. Blank fields are left out. */
export function cableLabelLine(info: CableInfo): string {
  return [info.id, info.media, info.length].filter(Boolean).join(" · ");
}

/** Label lines for every link that carries a `cable:` tag. Node tags are ignored. */
/** `maps` is null while linked maps are still loading: tagged IDs then show alone, with no "not found" mark. */
export function planCableLabels(source: string, maps: readonly CableMapDocument[] | null): LabelPlan {
  const plan = emptyLabelPlan();
  const index = cableIndex(maps ?? []);
  for (const [ref, tags] of parseElementTags(source).links) {
    const lines: string[] = [];
    for (const tag of tags) {
      const id = cableTagId(tag);
      if (id == null) continue;
      const info = index.get(id.toLowerCase());
      const line = info ? cableLabelLine(info) : maps == null ? id : `${id} ${CABLE_NOT_FOUND}`;
      if (!lines.includes(line)) lines.push(line);
    }
    if (lines.length > 0) plan.links.set(ref, lines);
  }
  return plan;
}
