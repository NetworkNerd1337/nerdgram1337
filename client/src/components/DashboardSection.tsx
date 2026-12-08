import { useState, type ReactNode } from "react";
import { readFlag, writeFlag } from "../lib/bookmarks";

export const DASHBOARD_FOLDERS_OPEN_KEY = "nerdgram.dashboard.foldersOpen";
export const DASHBOARD_DIAGRAMS_OPEN_KEY = "nerdgram.dashboard.diagramsOpen";
export const DASHBOARD_CABLES_OPEN_KEY = "nerdgram.dashboard.cablesOpen";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Folders or Diagrams on the dashboard root. The heading stays, with a count. */
export function DashboardSection({
  id,
  title,
  count,
  storageKey,
  children,
}: {
  id: string;
  title: string;
  count: number;
  storageKey: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => readFlag(browserStorage(), storageKey, true));
  const toggle = () => {
    setOpen((current) => {
      const next = !current;
      writeFlag(browserStorage(), storageKey, next);
      return next;
    });
  };
  return (
    <section className="dashboard-section">
      <h2 className="section-title">
        <button type="button" className="section-toggle" aria-expanded={open} aria-controls={id} onClick={toggle}>
          <span className="tree-chevron" aria-hidden="true" />
          <span>
            {title} ({count})
          </span>
        </button>
      </h2>
      {open ? <div id={id}>{children}</div> : null}
    </section>
  );
}
