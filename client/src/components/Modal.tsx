import { useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import { useCloseOnEscape } from "./useCloseOnEscape";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

type ModalProps = {
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  className?: string;
  onClose: () => void;
  onConfirm: () => void;
};

export function Modal({
  title,
  children,
  confirmLabel = "Save",
  className,
  onClose,
  onConfirm,
}: ModalProps) {
  const titleId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useCloseOnEscape(onClose);
  useEffect(() => {
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = formRef.current;
    root?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !root) return;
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
      previous.current?.focus();
    };
  }, []);
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm();
  };

  return (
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
        <h3 id={titleId}>{title}</h3>
        <div className="modal-scroll">{children}</div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
