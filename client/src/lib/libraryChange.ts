const EVENT = "nerdgram:library-change";

/** Says that a file or folder was renamed, moved, copied, bookmarked, or deleted outside the page that lists it. */
export function announceLibraryChange(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onLibraryChange(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
