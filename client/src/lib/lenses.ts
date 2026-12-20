import type { LabelShow } from "../../../server/src/diagramLabels.ts";
import type { LayerCatalog, LayerChoice } from "../../../server/src/diagramLayers.ts";
import { isLensId, lensAvailable, lensRule, type LensId } from "../../../server/src/diagramLens.ts";

export { lensAvailable };
export type { LensId };

/**
 * Lenses pick a layer view and the labels to draw together. A lens is a way
 * of looking at the diagram in the editor preview. It never changes the file:
 * the last lens is kept per diagram in this browser, like the layer view.
 */
export type Lens = {
  id: LensId;
  name: string;
  /** The layer view the lens picks. */
  view: LayerChoice;
  /** The label kinds the lens draws, out of those the file turns on. Null keeps every kind. */
  labels: LabelShow | null;
  /** The labels the lens draws, as the hint beside the row names them. */
  labelsName: string;
  /** The file's label setting the lens reads, or null for Everything. */
  labelKind: "ip" | "cable" | "circuit" | null;
  /** Why the lens is off when nothing in the diagram fits it. */
  emptyTitle: string;
  /** What the lens shows, for its button title. */
  title: string;
};

export const LENSES: readonly Lens[] = [
  {
    ...lensRule("physical"),
    labelsName: "Cable labels",
    labelKind: "cable",
    title: "L1 view with cable labels",
  },
  {
    ...lensRule("switching"),
    labelsName: "VLAN labels",
    labelKind: "ip",
    title: "L2 view with VLAN labels",
  },
  {
    ...lensRule("routing"),
    labelsName: "IP labels",
    labelKind: "ip",
    title: "L3 view with IP labels",
  },
  {
    ...lensRule("wan"),
    labelsName: "Circuit labels",
    labelKind: "circuit",
    title: "Links with a circuit, with circuit labels",
  },
  {
    ...lensRule("everything"),
    labelsName: "Labels the file turns on",
    labelKind: null,
    title: "Every node and link, with every label the file turns on",
  },
];

const BY_ID = new Map<LensId, Lens>(LENSES.map((lens) => [lens.id, lens]));

export function lensById(id: LensId): Lens {
  return BY_ID.get(id) ?? LENSES[LENSES.length - 1]!;
}

/** The lens in effect: the stored one when layers are on and it still fits, otherwise Everything. */
export function effectiveLens(stored: LensId, catalog: LayerCatalog, layersOn: boolean): LensId {
  if (!layersOn) return "everything";
  return lensAvailable(stored, catalog) ? stored : "everything";
}

/** Labels the file turns on, per kind. */
export type FileLabelKinds = { ip: boolean; cable: boolean; circuit: boolean };

/** The hint beside the lens row: which labels the preview draws. */
export function lensLabelHint(id: LensId, kinds: FileLabelKinds): string {
  const lens = lensById(id);
  if (lens.labelKind === null) {
    const on = [kinds.ip ? "IP" : null, kinds.cable ? "cable" : null, kinds.circuit ? "circuit" : null].filter((name): name is string => name != null);
    if (on.length === 0) return "No labels";
    const list = on.length === 1 ? on[0]! : on.length === 2 ? `${on[0]} and ${on[1]}` : `${on[0]}, ${on[1]}, and ${on[2]}`;
    return `${list.charAt(0).toUpperCase()}${list.slice(1)} labels`;
  }
  return kinds[lens.labelKind] ? lens.labelsName : `${lens.labelsName} are off`;
}

/** The localStorage key for stored lenses. Another tab listens for it to follow a pick. */
export const LENS_STORAGE = "nerdgram.lens";
const STORAGE = LENS_STORAGE;

function readStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, string>;
  } catch {
    // A broken entry reads as nothing stored.
  }
  return {};
}

/** The lens last used for this diagram in this browser. Everything when none is stored. */
export function readLens(path: string): LensId {
  const value = readStore()[path];
  return isLensId(value) ? value : "everything";
}

export function writeLens(path: string, id: LensId): void {
  const stored = readStore();
  stored[path] = id;
  try {
    localStorage.setItem(STORAGE, JSON.stringify(stored));
  } catch {
    // Storage full or blocked: the lens still applies until the page closes.
  }
}
