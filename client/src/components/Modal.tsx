import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DialogHeader } from "./DialogHeader";
import { useCloseOnEscape } from "./useCloseOnEscape";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

type ModalProps = {
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  /** When false, the footer is only the confirm button. Bookmarks uses this for a single Close. */
  showCancel?: boolean;
  /** A button to the left of Cancel and the confirm button. It is not the form submit. */
  secondaryAction?: { label: string; onClick: () => void };
  className?: string;
  /** Pinned between the scrolling body and the action row. */
  footer?: ReactNode;
  /** Disables the confirm button, and Enter does not confirm, until the dialog is ready. */
  confirmDisabled?: boolean;
  /** Id of the text that says why the confirm button is disabled. */
  confirmDescribedBy?: string;
  onClose: () => void;
  onConfirm: () => void;
};

export function Modal({
  title,
  children,
  confirmLabel = "Save",
  showCancel = true,
  secondaryAction,
  className,
  footer,
  confirmDisabled = false,
  confirmDescribedBy,
  onClose,
  onConfirm,
}: ModalProps) {
  const titleId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [returnFocus] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const isTop = useCloseOnEscape(onClose);
  useEffect(() => {
    const root = formRef.current;
    (
      root?.querySelector<HTMLElement>("[data-autofocus]") ??
      root?.querySelector<HTMLElement>("input, select, textarea, button:not(.banner-dismiss)")
    )?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !root || !isTop()) return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => !item.hasAttribute("disabled"));
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const index = items.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      const next =
        index < 0
          ? event.shiftKey
            ? items[items.length - 1]
            : items[0]
          : items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      next?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      returnFocus?.focus();
    };
  }, [isTop, returnFocus]);
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (confirmDisabled) return;
    onConfirm();
  };

  const dialog = (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        ref={formRef}
        className={className ? `modal ${className}` : "modal"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <DialogHeader title={title} titleId={titleId} onClose={onClose} />
        <div className="modal-scroll">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
        <div className="modal-actions">
          {secondaryAction ? (
            <button type="button" className="btn btn-ghost" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </button>
          ) : null}
          {showCancel ? (
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
          ) : null}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={confirmDisabled}
            aria-describedby={confirmDisabled ? confirmDescribedBy : undefined}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );

  if (typeof document === "undefined") return dialog;
  return createPortal(dialog, document.body);
}
