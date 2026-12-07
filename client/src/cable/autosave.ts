/** Same delay the diagram editor waits after the last change. */
export const CABLE_AUTOSAVE_MS = 500;

export const CABLE_LOCK_LOST = "Another window took over this cable map. Autosave has stopped.";

export const CABLE_AUTOSAVE_PAUSED = "Autosave is paused because the file on disk is different.";

/** Network drops and server overload are worth one more try. Conflicts and bad documents are not. */
export function cableSaveShouldRetry(status: number | null): boolean {
  if (status == null) return true;
  return status === 408 || status === 429 || status >= 500;
}
