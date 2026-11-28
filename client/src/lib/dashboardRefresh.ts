/** Dashboard list polling. Off until this browser picks an interval. */

export const DASHBOARD_REFRESH_KEY = "nerdgram.dashboardRefresh";

export const REFRESH_CHOICES = [
  { id: "off", label: "Off", ms: 0 },
  { id: "30s", label: "30 s", ms: 30_000 },
  { id: "60s", label: "60 s", ms: 60_000 },
  { id: "5m", label: "5 min", ms: 5 * 60_000 },
] as const;

export type RefreshChoice = (typeof REFRESH_CHOICES)[number]["id"];

const CHOICE_IDS = new Set<string>(REFRESH_CHOICES.map((item) => item.id));

export function readRefreshChoice(raw: string | null | undefined): RefreshChoice {
  if (raw && CHOICE_IDS.has(raw)) return raw as RefreshChoice;
  return "off";
}

export function refreshIntervalMs(choice: RefreshChoice): number {
  return REFRESH_CHOICES.find((item) => item.id === choice)?.ms ?? 0;
}

export type RefreshBlock = {
  /** False once the user leaves the dashboard. */
  mounted: boolean;
  hidden: boolean;
  dialogOpen: boolean;
  renameOpen: boolean;
  dragActive: boolean;
  bulkBusy: boolean;
  inFlight: boolean;
};

export type RefreshDecision = "run" | "skip" | "pause" | "off";

/** A tick runs only on a visible, idle dashboard. Hidden pauses. Busy skips this tick. */
export function refreshDecision(choice: RefreshChoice, block: RefreshBlock): RefreshDecision {
  if (!block.mounted || refreshIntervalMs(choice) === 0) return "off";
  if (block.hidden) return "pause";
  if (block.dialogOpen || block.renameOpen || block.dragActive || block.bulkBusy || block.inFlight) return "skip";
  return "run";
}

/** Failures wait longer, capped at five minutes, and a success returns to the chosen interval. */
export function backoffMs(intervalMs: number, failures: number): number {
  if (intervalMs <= 0) return 0;
  if (failures <= 0) return intervalMs;
  const factor = 2 ** Math.min(failures, 4);
  return Math.min(intervalMs * factor, 5 * 60_000);
}

export type DashboardView = {
  folder: string;
  search: string;
  namesOnly: boolean;
  tagFilter: string[];
  view: "grid" | "list";
  selected: string[];
  scrollTop: number;
  scrollLeft: number;
};

/** Keep the open view. A path that is gone leaves the selection. Scroll stays. */
export function viewAfterRefresh(view: DashboardView, presentPaths: ReadonlySet<string>): DashboardView {
  return {
    ...view,
    selected: view.selected.filter((path) => presentPaths.has(path)),
  };
}

export function updatedAgoLabel(now: number, at: number | null): string | null {
  if (at == null) return null;
  const sec = Math.max(0, Math.round((now - at) / 1000));
  if (sec < 5) return "Updated just now";
  if (sec < 60) return `Updated ${sec} s ago`;
  const min = Math.max(1, Math.round(sec / 60));
  return `Updated ${min} min ago`;
}

/** A thumbnail is fetched again only when the file's modified time changed. */
export function thumbnailNeedsFetch(previousMtime: number | null, nextMtime: number): boolean {
  return previousMtime == null || previousMtime !== nextMtime;
}

export function readStoredChoice(storage: Pick<Storage, "getItem"> | null): RefreshChoice {
  try {
    return readRefreshChoice(storage?.getItem(DASHBOARD_REFRESH_KEY) ?? null);
  } catch {
    return "off";
  }
}

export function writeStoredChoice(storage: Pick<Storage, "setItem"> | null, choice: RefreshChoice): void {
  try {
    storage?.setItem(DASHBOARD_REFRESH_KEY, choice);
  } catch {
    // Ignore a full or blocked store. The control still works for this visit.
  }
}
