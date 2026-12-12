import type { Ref } from "react";

type DialogHeaderProps = {
  title: string;
  titleId: string;
  onClose: () => void;
  /** Commands uses a level-2 heading. The other dialogs use a level-3 heading. */
  heading?: "h2" | "h3";
  closeRef?: Ref<HTMLButtonElement>;
};

/**
 * Title on the left, close on the right, centered on the heading.
 * Recent, Bookmarks, About, and Commands all use this row.
 */
export function DialogHeader({ title, titleId, onClose, heading = "h3", closeRef }: DialogHeaderProps) {
  const Title = heading;
  return (
    <div className="dialog-head">
      <Title id={titleId}>{title}</Title>
      <button ref={closeRef} type="button" className="banner-dismiss" aria-label="Close" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
