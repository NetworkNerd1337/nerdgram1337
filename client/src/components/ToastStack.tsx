import { useEffect, useRef, useState } from "react";
import { TOAST_LIMIT, TOAST_MS } from "../lib/dashboardUndo";

export type ToastItem = {
  id: string;
  message: string;
  onUndo?: () => void;
};

/**
 * Bottom-of-viewport notices. Newest is first. Hover or focus pauses the
 * timer. Other pages can render this; the dashboard is the first caller.
 */
export function ToastStack({
  toasts,
  onDismiss,
  raised = false,
}: {
  toasts: readonly ToastItem[];
  onDismiss: (id: string) => void;
  raised?: boolean;
}) {
  const visible = toasts.slice(0, TOAST_LIMIT);
  if (visible.length === 0) return null;
  return (
    <div className={`toast-stack${raised ? " is-raised" : ""}`} aria-live="polite" aria-relevant="additions">
      {visible.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: string) => void }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const paused = hover || focus;
  const left = useRef(TOAST_MS);
  const started = useRef(0);
  useEffect(() => {
    if (paused) return;
    started.current = Date.now();
    const handle = window.setTimeout(() => onDismiss(toast.id), left.current);
    return () => {
      left.current = Math.max(0, left.current - (Date.now() - started.current));
      window.clearTimeout(handle);
    };
  }, [paused, toast.id, onDismiss]);
  return (
    <div
      className="toast"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
      }}
    >
      <p>{toast.message}</p>
      {toast.onUndo ? (
        <button type="button" className="btn btn-primary" onClick={toast.onUndo}>
          Undo
        </button>
      ) : null}
      <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => onDismiss(toast.id)}>
        ×
      </button>
    </div>
  );
}
