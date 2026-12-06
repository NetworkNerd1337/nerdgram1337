/** When a cable map has unsaved edits, in-app navigation asks before leaving. */
let ask: ((href: string) => void) | null = null;

export function setCableLeaveGuard(next: ((href: string) => void) | null): void {
  ask = next;
}

/** Returns false when navigation should wait for the themed confirm. */
export function requestCableLeave(href: string): boolean {
  if (!ask) return true;
  ask(href);
  return false;
}
