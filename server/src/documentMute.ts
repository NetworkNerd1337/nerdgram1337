/**
 * Muted check warnings for a tool document. The mute is a field in the file,
 * as the `%% nerdgram: warnings=muted` line is for a diagram, so it follows
 * the document through a rename, history, and sync. It hides warnings only.
 * A file that cannot be read as its document type is always reported.
 */
export type MutableWarnings = { warningsMuted?: true };

export function documentWarningsMuted(document: MutableWarnings): boolean {
  return document.warningsMuted === true;
}

/** The document with its warnings muted or not. The field is left out when they are not. */
export function withWarningsMuted<T extends MutableWarnings>(document: T, muted: boolean): T {
  const { warningsMuted: _previous, ...rest } = document;
  return (muted ? { ...rest, warningsMuted: true } : rest) as T;
}

/** The field to spread into a normalized document. */
export function readWarningsMuted(record: Record<string, unknown>): MutableWarnings {
  return record.warningsMuted === true ? { warningsMuted: true } : {};
}
