import { useState, type ReactNode } from "react";
import { readFlag, writeFlag } from "../lib/bookmarks";

export const DASHBOARD_FOLDERS_OPEN_KEY = "nerdgram.dashboard.foldersOpen";
export const DASHBOARD_DIAGRAMS_OPEN_KEY = "nerdgram.dashboard.diagramsOpen";
export const DASHBOARD_CABLES_OPEN_KEY = "nerdgram.dashboard.cablesOpen";

export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Folders, Diagrams, or Cable maps at any dashboard depth.
 * The open or closed choice is one setting for that section, shared by every folder.
 */
export function DashboardSection({
  id,
  title,
  count,
  storageKey,
  children,
  open: openProp,
  onToggle,
}: {
  id: string;
  title: string;
  count: number;
  storageKey: string;
  children: ReactNode;
  /** When provided, the section is controlled by this value. */
  open?: boolean;
  /** Fired when the section toggle is clicked. */
  onToggle?: (next: boolean) => void;
}) {
  const [open, setOpen] = useState(() => readFlag(browserStorage(), storageKey, true));
  const isOpen = openProp ?? open;
  const toggle = () => {
    const next = !isOpen;
    setOpen(next);
    writeFlag(browserStorage(), storageKey, next);
    onToggle?.(next);
  };
  return (
    <section className="dashboard-section">
      <h2 className="section-title">
        <button type="button" className="section-toggle" aria-expanded={isOpen} aria-controls={id} onClick={toggle}>
          <span className="tree-chevron" aria-hidden="true" />
          <span>
            {title} ({count})
          </span>
        </button>
      </h2>
      {isOpen ? <div id={id}>{children}</div> : null}
    </section>
  );
}
