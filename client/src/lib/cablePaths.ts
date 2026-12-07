export { isCableMapPath, cableMapFileName } from "../../../server/src/cableMap/model.ts";

/** Stable empty list so a missing index does not change every render. */
export const NO_CABLE_MAPS: { path: string; name: string; mtimeMs: number; runs: number; labels: string[] }[] = [];

export function cableMapEditHref(filePath: string): string {
  return `/tools/cables/edit/${filePath}`;
}

export function cableMapPresentHref(filePath: string): string {
  return `/tools/cables/edit/${filePath}?present=1`;
}
