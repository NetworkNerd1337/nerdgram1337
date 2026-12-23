import { useEffect, useId, useRef } from "react";

export type ProgressState = {
  title: string;
  /** What is happening now. */
  step: string;
  /** Share of this step that is done, from 0 to 1, or null when it cannot be measured. */
  share: number | null;
};

/**
 * Progress of long work. Escape and Cancel stop it. The bar shows a percentage
 * only when the work can be measured.
 */
export function ProgressDialog({ title, step, share, onCancel }: ProgressState & { onCancel?: () => void }) {
  const titleId = useId();
  const stepId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });

  useEffect(() => {
    const root = dialogRef.current;
    if (!root) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const cancel = root.querySelector<HTMLElement>("button");
    (cancel ?? root).focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        if (root.contains(document.activeElement)) return;
      } else if (event.key === "Escape") cancelRef.current?.();
      // Nothing behind the dialog takes a key while the work runs.
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      previous?.focus();
    };
  }, []);

  const percent = share === null ? null : Math.min(100, Math.max(0, Math.floor(share * 100)));
  return (
    <div className="modal-backdrop confirm-backdrop" role="presentation">
      <div ref={dialogRef} className="modal confirm-dialog progress-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <h3 id={titleId}>{title}</h3>
        <div className="progress-dialog-step">
          <span id={stepId} role="status">
            {step}
          </span>
          {percent === null ? null : <span aria-hidden="true">{percent}%</span>}
        </div>
        <div
          className={percent === null ? "progress-bar is-unmeasured" : "progress-bar"}
          role="progressbar"
          aria-labelledby={stepId}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
        >
          <span className="progress-bar-fill" style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }} />
        </div>
        {onCancel ? (
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => cancelRef.current?.()}>
              Cancel
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
