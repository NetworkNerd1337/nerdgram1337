import { api, type LockConflict } from "../api";
import { formatDateTime } from "./formatTime";

const RELEASE_URL = "/api/lock/release";

export type LockDocumentKind = "diagram" | "cable map" | "circuit inventory" | "change runbook" | "rack elevation" | "IP and VLAN plan" | "site package";

/** One sentence. The same computer, another window, and no second clause. */
export function openElsewhereNote(kind: LockDocumentKind): string {
  return `This ${kind} is open in another window.`;
}

export const OTHER_WINDOW_NOTE = openElsewhereNote("diagram");

/** One sentence. A named holder is that instance. A missing name stays generic. */
export function lockStatusNote(
  kind: LockDocumentKind,
  err: { message?: string; lock?: LockConflict | null },
): string {
  const name = holderName(err.lock);
  if (name && err.lock?.sameInstance === false) return `${name} has this ${kind} open.`;
  const message = err.message?.trim() ?? "";
  if (message && !message.startsWith("The editor lock is no longer held")) return message;
  return `Another window took over this ${kind}.`;
}

function holderName(lock: LockConflict | null | undefined): string | null {
  const name = lock?.instanceName?.trim() || "";
  if (name && !genericHolder(name)) return name;
  const host = lock?.hostname?.trim() || "";
  if (host && !genericHolder(host)) return host;
  return null;
}

function genericHolder(value: string): boolean {
  return /^(this computer|another instance|you|this tab)$/i.test(value) || /^[0-9a-f]{8}-[0-9a-f-]{13,}$/i.test(value);
}

export type RemoteLockAlert = {
  diagramName: string;
  instanceName: string;
  hostname: string | null;
  since: string;
  /** ISO time the lock was taken. The banner formats this with Date and time format. */
  acquiredAt: string | null;
};

export function formatOpenSince(iso: string | null | undefined): string {
  if (!iso) return "an unknown time";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDateTime(date);
}

/**
 * Same-computer locks keep the existing banner sentence. Another instance
 * gets the holder, the hostname when it differs from the instance name, and
 * the time the diagram was opened.
 */
export function remoteLockAlert(
  diagramName: string,
  lock: LockConflict | null | undefined,
): RemoteLockAlert | null {
  if (!lock || lock.sameInstance !== false) return null;
  const instanceName = lock.instanceName?.trim() || lock.hostname?.trim() || "another instance";
  const hostname = lock.hostname?.trim() || null;
  return {
    diagramName,
    instanceName,
    hostname: hostname && hostname !== instanceName ? hostname : null,
    since: formatOpenSince(lock.acquiredAt),
    acquiredAt: lock.acquiredAt,
  };
}

/**
 * The other-instance alert stays only while this window does not hold the lock.
 * Acquiring the lock, including after a retry, clears it.
 */
export function remoteLockAlertWhileHeld(
  alert: RemoteLockAlert | null,
  heldHere: boolean,
): RemoteLockAlert | null {
  return heldHere ? null : alert;
}

export function remoteLockSentence(alert: RemoteLockAlert): string {
  const host = alert.hostname ? ` (${alert.hostname})` : "";
  return `${alert.diagramName} is open on ${alert.instanceName}${host} since ${alert.since}. Try again when it's closed.`;
}

export function stillHeldNote(lock: LockConflict | null | undefined, kind: LockDocumentKind = "diagram"): string {
  const name = holderName(lock);
  if (!name || lock?.sameInstance !== false) {
    return `The other window is still editing this ${kind}. Take over works once that lock stops refreshing.`;
  }
  return `${name} is still editing this ${kind}. Take over works once that lock stops refreshing.`;
}

/** JSON body queued with sendBeacon. The mutation guard requires application/json. */
export function lockReleaseBeaconBody(path: string, token: string): Blob {
  return new Blob([JSON.stringify({ path, token })], { type: "application/json" });
}

type ReleaseTransport = {
  sendBeacon?: (url: string, data: Blob) => boolean;
  keepaliveRelease?: (path: string, token: string) => void;
};

/**
 * Release an editor lock without depending on a fetch the browser can abort
 * during navigation (`net::ERR_ABORTED`). sendBeacon is queued for delivery.
 * A keepalive fetch is the fallback when beacon is unavailable or refuses.
 */
export function releaseEditorLock(path: string, token: string, transport?: ReleaseTransport): boolean {
  const body = lockReleaseBeaconBody(path, token);
  const send =
    transport?.sendBeacon ??
    (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
      ? (url: string, data: Blob) => navigator.sendBeacon(url, data)
      : undefined);
  if (send?.(RELEASE_URL, body)) return true;
  if (transport?.keepaliveRelease) {
    transport.keepaliveRelease(path, token);
    return false;
  }
  void api.releaseLock(path, token, { keepalive: true }).catch(() => undefined);
  return false;
}
