import { useState } from "react";
import { closeLibraryMenu, libraryMenuOpenFor, openLibraryMenu, type LibraryMenuItem } from "../lib/libraryMenu";

/** The ⋮ button on a file, a folder, or a table row. It opens the same menu as right-click. */
export function MoreButton({
  label,
  title,
  items,
  className = "",
}: {
  label: string;
  /** The menu's heading when it is not the label, such as the number of ticked rows. */
  title?: () => string;
  items: () => readonly LibraryMenuItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      className={`library-more${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
      aria-label={`More actions for ${label}`}
      title="More actions"
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={(event) => {
        event.stopPropagation();
        const button = event.currentTarget;
        if (libraryMenuOpenFor(button)) {
          closeLibraryMenu();
          return;
        }
        openLibraryMenu({ title: title?.() ?? label, items: items(), at: button, returnFocus: button, onClose: () => setOpen(false) });
        setOpen(true);
      }}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="3" r="1.4" fill="currentColor" />
        <circle cx="8" cy="8" r="1.4" fill="currentColor" />
        <circle cx="8" cy="13" r="1.4" fill="currentColor" />
      </svg>
    </button>
  );
}
