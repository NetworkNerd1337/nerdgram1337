import type { NetworkAccess } from "../types";

const DISMISS_KEY = "nerdgram.syncNetwork.dismissed";
/** Used when the browser refuses storage. */
let dismissedHere: string | null = null;

/** The addresses that were dismissed. A restart on another address shows the notice again. */
function accessId(access: NetworkAccess): string {
  return `${access.source} ${[...access.addresses].sort().join(" ")}`;
}

export function isSyncNetworkDismissed(access: NetworkAccess): boolean {
  const id = accessId(access);
  if (dismissedHere === id) return true;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === id;
  } catch {
    return false;
  }
}

export function dismissSyncNetwork(access: NetworkAccess): void {
  dismissedHere = accessId(access);
  try {
    window.localStorage.setItem(DISMISS_KEY, dismissedHere);
  } catch {
    // A private window can refuse storage. It stays hidden until this page is loaded again.
  }
}

/** Forget it once only this computer can open NerdGram, so opening the same address later warns again. */
export function clearSyncNetworkDismissal(): void {
  dismissedHere = null;
  try {
    window.localStorage.removeItem(DISMISS_KEY);
  } catch {
    // Nothing was stored.
  }
}
