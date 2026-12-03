/**
 * Details-panel width for the topology view, stored in this browser only.
 * The sidebar and the editor split use different keys and are not written here.
 */

export const TOPOLOGY_SIDE_KEY = "nerdgram.topologySideWidth";
export const DEFAULT_TOPOLOGY_SIDE = 280;
export const TOPOLOGY_SIDE_MIN = 220;
export const TOPOLOGY_SIDE_MAX = 640;
export const TOPOLOGY_DIAGRAM_MIN = 320;
export const TOPOLOGY_DIVIDER_PX = 8;
export const TOPOLOGY_STEP = 16;

export type TopologySplit = {
  side: number;
  diagram: number;
  diagramMin: number;
  diagramMax: number;
  viewport: number;
};

export function topologySplit(side: number, viewport: number): TopologySplit {
  const view =
    Number.isFinite(viewport) && viewport > TOPOLOGY_DIVIDER_PX
      ? viewport
      : DEFAULT_TOPOLOGY_SIDE + TOPOLOGY_DIAGRAM_MIN + TOPOLOGY_DIVIDER_PX;
  const available = Math.max(0, view - TOPOLOGY_DIVIDER_PX);
  let minSide = Math.min(TOPOLOGY_SIDE_MIN, available);
  let diagramMin = Math.min(TOPOLOGY_DIAGRAM_MIN, Math.max(0, available - minSide));
  if (TOPOLOGY_SIDE_MIN + TOPOLOGY_DIAGRAM_MIN > available) {
    const share = TOPOLOGY_SIDE_MIN + TOPOLOGY_DIAGRAM_MIN;
    minSide = Math.min(available, Math.max(0, Math.round((available * TOPOLOGY_SIDE_MIN) / share)));
    diagramMin = available - minSide;
  }
  const maxSide = Math.min(TOPOLOGY_SIDE_MAX, Math.max(minSide, available - diagramMin));
  const fallback = Math.min(maxSide, Math.max(minSide, DEFAULT_TOPOLOGY_SIDE));
  const nextSide = Math.min(maxSide, Math.max(minSide, Number.isFinite(side) ? side : fallback));
  return {
    side: nextSide,
    diagram: available - nextSide,
    diagramMin,
    diagramMax: Math.max(diagramMin, available - minSide),
    viewport: view,
  };
}

export function readTopologySide(storage: { getItem(key: string): string | null } | null): number {
  try {
    const raw = storage?.getItem(TOPOLOGY_SIDE_KEY);
    if (raw == null || raw.trim() === "") return DEFAULT_TOPOLOGY_SIDE;
    const value = Number(raw);
    return Number.isFinite(value) ? value : DEFAULT_TOPOLOGY_SIDE;
  } catch {
    return DEFAULT_TOPOLOGY_SIDE;
  }
}

export function writeTopologySide(storage: { setItem(key: string, value: string): void } | null, side: number): void {
  if (!Number.isFinite(side)) return;
  try {
    storage?.setItem(TOPOLOGY_SIDE_KEY, String(Math.round(side)));
  } catch {
    // The width still applies for this view when storage is blocked.
  }
}
