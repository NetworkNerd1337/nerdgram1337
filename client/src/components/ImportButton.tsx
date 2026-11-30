import { useEffect, useRef, useState } from "react";
import { SUPPORTED_IMPORT_LINE } from "../lib/importRecognize";

const TIP_ID = "import-supports-tip";

type TipBox = { top: number; left: number; width: number };

function tipBox(button: HTMLButtonElement): TipBox {
  const rect = button.getBoundingClientRect();
  const width = Math.min(416, Math.max(160, window.innerWidth - 16));
  let left = rect.left;
  if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
  return { top: rect.bottom + 6, left, width };
}

/** The Import note is not a native title. Safari leaves those up after the pointer moves. */
export function ImportButton({ onClick }: { onClick: () => void }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<TipBox | null>(null);

  const show = () => {
    const button = buttonRef.current;
    if (button) setBox(tipBox(button));
    setOpen(true);
  };
  const hide = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [open]);

  return (
    <span className="import-anchor">
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-ghost"
        aria-describedby={open ? TIP_ID : undefined}
        onMouseEnter={show}
        onMouseLeave={hide}
        onPointerEnter={show}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={() => {
          hide();
          onClick();
        }}
      >
        Import
      </button>
      {open && box ? (
        <span
          id={TIP_ID}
          role="tooltip"
          className="import-tip"
          style={{ top: box.top, left: box.left, width: box.width }}
        >
          {SUPPORTED_IMPORT_LINE}
        </span>
      ) : null}
    </span>
  );
}
