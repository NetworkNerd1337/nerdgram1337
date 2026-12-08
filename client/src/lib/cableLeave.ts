/** When a cable map has unsaved edits, in-app navigation asks before leaving. */
let ask: ((href: string) => void) | null = null;
let flush: (() => Promise<boolean>) | null = null;

export function setCableLeaveGuard(next: ((href: string) => void) | null): void {
  ask = next;
}

/** The open cable editor registers this. It saves, then reports whether anything is still unsaved. */
export function setCableLeaveFlush(next: (() => Promise<boolean>) | null): void {
  flush = next;
}

/** True when a flush left the cable map saved. No editor means there is nothing to flush. */
export async function flushCableLeave(): Promise<boolean> {
  if (!flush) return true;
  return flush();
}

/** Returns false when navigation should wait for the themed confirm. */
export function requestCableLeave(href: string): boolean {
  if (!ask) return true;
  ask(href);
  return false;
}
