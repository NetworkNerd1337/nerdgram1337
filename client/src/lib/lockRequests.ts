/**
 * Lock requests this page has sent and not heard back on. A page that closes
 * first has no token to release, so it cancels the request by its id. The
 * server then drops the lock, or refuses the request if the cancel arrives first.
 */
const pending = new Map<string, string>();

const RELEASE_URL = "/api/lock/release";

function newRequestId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Send a lock request with an id, and keep the id until the answer arrives. */
export async function trackLockRequest<T>(path: string, send: (requestId: string) => Promise<T>): Promise<T> {
  const requestId = newRequestId();
  pending.set(requestId, path);
  try {
    return await send(requestId);
  } finally {
    pending.delete(requestId);
  }
}

export function cancelPendingLockRequests(): void {
  for (const [requestId, path] of pending) {
    const body = JSON.stringify({ path, requestId });
    // The mutation guard requires application/json.
    if (navigator.sendBeacon?.(RELEASE_URL, new Blob([body], { type: "application/json" }))) continue;
    void fetch(RELEASE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(
      () => undefined,
    );
  }
}

if (typeof window !== "undefined") window.addEventListener("pagehide", cancelPendingLockRequests);
