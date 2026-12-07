import { normalizeDocument, type CableMapDocument } from "../../../server/src/cableMap/model.ts";

const DRAFT_KEY = "nerdgram.cable-draft";

export function readCableDraft(): CableMapDocument | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return normalizeDocument(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeCableDraft(doc: CableMapDocument): void {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(doc));
  } catch {
    // A blocked store still leaves the draft in this tab.
  }
}

export function clearCableDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // The saved file is the copy that matters.
  }
}
