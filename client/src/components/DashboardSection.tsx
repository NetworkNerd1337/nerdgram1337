import { useState, type ReactNode } from "react";
import { readFlag, writeFlag } from "../lib/bookmarks";
import type { PageSize } from "./ListPager";

export const DASHBOARD_FOLDERS_OPEN_KEY = "nerdgram.dashboard.foldersOpen";
export const DASHBOARD_DIAGRAMS_OPEN_KEY = "nerdgram.dashboard.diagramsOpen";
export const DASHBOARD_CABLES_OPEN_KEY = "nerdgram.dashboard.cablesOpen";
export const DASHBOARD_CIRCUITS_OPEN_KEY = "nerdgram.dashboard.circuitsOpen";
export const DASHBOARD_RUNBOOKS_OPEN_KEY = "nerdgram.dashboard.runbooksOpen";
export const DASHBOARD_RACKS_OPEN_KEY = "nerdgram.dashboard.racksOpen";
export const DASHBOARD_IPPLANS_OPEN_KEY = "nerdgram.dashboard.ipPlansOpen";
export const DASHBOARD_SITES_OPEN_KEY = "nerdgram.dashboard.sitesOpen";
export const DASHBOARD_VIEW_KEY = "nerdgram.dashboard.view";
export const DASHBOARD_FOLDERS_PAGE_KEY = "nerdgram.dashboard.foldersPageSize";
export const DASHBOARD_DIAGRAMS_PAGE_KEY = "nerdgram.dashboard.diagramsPageSize";
export const DASHBOARD_CABLES_PAGE_KEY = "nerdgram.dashboard.cablesPageSize";
export const DASHBOARD_CIRCUITS_PAGE_KEY = "nerdgram.dashboard.circuitsPageSize";
export const DASHBOARD_RUNBOOKS_PAGE_KEY = "nerdgram.dashboard.runbooksPageSize";
export const DASHBOARD_RACKS_PAGE_KEY = "nerdgram.dashboard.racksPageSize";
export const DASHBOARD_IPPLANS_PAGE_KEY = "nerdgram.dashboard.ipPlansPageSize";
export const DASHBOARD_SITES_PAGE_KEY = "nerdgram.dashboard.sitesPageSize";
export const DASHBOARD_SEARCH_DIAGRAMS_PAGE_KEY = "nerdgram.dashboard.searchDiagramsPageSize";
export const DASHBOARD_SEARCH_CABLES_PAGE_KEY = "nerdgram.dashboard.searchCablesPageSize";
export const DASHBOARD_SEARCH_CIRCUITS_PAGE_KEY = "nerdgram.dashboard.searchCircuitsPageSize";
export const DASHBOARD_SEARCH_RUNBOOKS_PAGE_KEY = "nerdgram.dashboard.searchRunbooksPageSize";
export const DASHBOARD_SEARCH_RACKS_PAGE_KEY = "nerdgram.dashboard.searchRacksPageSize";
export const DASHBOARD_SEARCH_IPPLANS_PAGE_KEY = "nerdgram.dashboard.searchIpPlansPageSize";
export const DASHBOARD_SEARCH_SITES_PAGE_KEY = "nerdgram.dashboard.searchSitesPageSize";

export const DASHBOARD_PAGE_SIZES = [20, 50, 100, "all"] as const satisfies readonly PageSize[];
export const DASHBOARD_DEFAULT_PAGE_SIZE = 20 satisfies PageSize;

/** Missing, invalid, or unreadable storage stays on the fallback, 20 per page unless the caller says otherwise. */
export function readDashboardPageSize(
  storage: Pick<Storage, "getItem"> | null,
  key: string,
  fallback: PageSize = DASHBOARD_DEFAULT_PAGE_SIZE,
): PageSize {
  try {
    const raw = storage?.getItem(key);
    if (raw === "20" || raw === "50" || raw === "100") return Number(raw) as PageSize;
    if (raw === "all") return "all";
    return fallback;
  } catch {
    return fallback;
  }
}

export function writeDashboardPageSize(storage: Pick<Storage, "setItem"> | null, key: string, size: PageSize): void {
  try {
    storage?.setItem(key, String(size));
  } catch {
    // Private mode still works for this visit.
  }
}

export type DashboardView = "grid" | "list";

/** Missing, invalid, or unreadable storage stays on Grid. */
export function readDashboardView(storage: Pick<Storage, "getItem"> | null): DashboardView {
  try {
    const raw = storage?.getItem(DASHBOARD_VIEW_KEY);
    return raw === "list" || raw === "grid" ? raw : "grid";
  } catch {
    return "grid";
  }
}

export function writeDashboardView(storage: Pick<Storage, "setItem"> | null, view: DashboardView): void {
  try {
    storage?.setItem(DASHBOARD_VIEW_KEY, view);
  } catch {
    // Private mode still works for this visit.
  }
}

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
  scrollRef,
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
  /** The section element. A page change scrolls this into view. */
  scrollRef?: (node: HTMLElement | null) => void;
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
    <section ref={scrollRef} className="dashboard-section">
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
