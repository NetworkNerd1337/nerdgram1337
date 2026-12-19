import { useMemo } from "react";
import { currentLensOutput, type LensOutput } from "../lib/lensOutput";
import type { LensId } from "../lib/lenses";

/**
 * The lens or finer view the editor preview shows, for Present this lens and Use current lens.
 * Null when layers are off or the preview shows everything. `viewTick` changes after a View pick,
 * which is stored in this browser rather than in state, so the result follows it.
 */
export function useLensOutput(path: string, source: string, storedLens: LensId, layersOn: boolean, viewTick: number): LensOutput | null {
  return useMemo(() => {
    if (!layersOn) return null;
    void viewTick;
    return currentLensOutput(path, source, storedLens);
  }, [layersOn, path, source, storedLens, viewTick]);
}
