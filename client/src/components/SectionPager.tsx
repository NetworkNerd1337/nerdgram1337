import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { ListPager, useListPager, type PageSize } from "./ListPager";
import {
  DASHBOARD_DEFAULT_PAGE_SIZE,
  DASHBOARD_PAGE_SIZES,
  DashboardSection,
  browserStorage,
  readDashboardPageSize,
  writeDashboardPageSize,
} from "./DashboardSection";

/** Tool tables start at 50 rows a page. Card sections start at 20, like the dashboard. */
export const TABLE_DEFAULT_PAGE_SIZE = 50 satisfies PageSize;

export const CABLE_START_PAGE_KEY = "nerdgram.cableStart.pageSize";
export const CIRCUIT_START_PAGE_KEY = "nerdgram.circuitStart.pageSize";
export const RUNBOOK_START_PAGE_KEY = "nerdgram.runbookStart.pageSize";
export const RACK_START_PAGE_KEY = "nerdgram.rackStart.pageSize";
export const IPPLAN_START_PAGE_KEY = "nerdgram.ipPlanStart.pageSize";
export const SITE_START_PAGE_KEY = "nerdgram.siteStart.pageSize";
export const CABLE_ROWS_PAGE_KEY = "nerdgram.cableGrid.pageSize";
export const CIRCUIT_ROWS_PAGE_KEY = "nerdgram.circuitGrid.pageSize";
export const RUNBOOK_ROWS_PAGE_KEY = "nerdgram.runbookGrid.pageSize";
export const RACK_ROWS_PAGE_KEY = "nerdgram.rackGrid.pageSize";
export const IPPLAN_ROWS_PAGE_KEY = "nerdgram.ipPlanGrid.pageSize";
export const FIBER_STRANDS_PAGE_KEY = "nerdgram.fiberStrands.pageSize";
export const FIBER_SPLICES_PAGE_KEY = "nerdgram.fiberSplices.pageSize";

type Pager = Pick<
  ReturnType<typeof useListPager<unknown>>,
  "pageSize" | "safePage" | "pageCount" | "showNav" | "start" | "rangeEnd" | "pendingFocus" | "choosePageSize" | "goToPage"
>;

/**
 * The page controls under a dashboard section, a tool section, or a tool table.
 * They stay hidden while everything fits on one page at the default size.
 */
export function PagerBar({
  pager,
  count,
  selectLabel,
  navLabel,
  defaultSize = DASHBOARD_DEFAULT_PAGE_SIZE,
  className = "dashboard-pager",
}: {
  pager: Pager;
  count: number;
  selectLabel: string;
  navLabel: string;
  defaultSize?: PageSize;
  className?: string;
}) {
  if (count === 0 || (!pager.showNav && pager.pageSize === defaultSize)) return null;
  return (
    <ListPager
      className={className}
      sizes={DASHBOARD_PAGE_SIZES}
      hideIdleStatus
      count={count}
      pageSize={pager.pageSize}
      safePage={pager.safePage}
      pageCount={pager.pageCount}
      showNav={pager.showNav}
      start={pager.start}
      rangeEnd={pager.rangeEnd}
      pendingFocus={pager.pendingFocus}
      onPageSize={pager.choosePageSize}
      onPage={pager.goToPage}
      selectLabel={selectLabel}
      navLabel={navLabel}
    />
  );
}

/** A pager whose page size is kept in browser storage under `storageKey`. */
export function useStoredPager<T>(items: readonly T[], storageKey: string, defaultSize: PageSize = DASHBOARD_DEFAULT_PAGE_SIZE) {
  return useListPager(items, {
    initialPageSize: readDashboardPageSize(browserStorage(), storageKey, defaultSize),
    onPageSize: (size) => writeDashboardPageSize(browserStorage(), storageKey, size),
  });
}

/** Go back to the first page when `resetKey` changes, such as a new search, tag filter, or folder. */
function useResetOn(resetKey: string, resetPage: () => void) {
  const last = useRef(resetKey);
  useEffect(() => {
    if (last.current === resetKey) return;
    last.current = resetKey;
    resetPage();
  }, [resetKey, resetPage]);
}

/**
 * A tool start screen section with the dashboard's page controls.
 * Every section of one tool shares one page size.
 */
export function PagedDashboardSection<T>({
  id,
  title,
  items,
  storageKey,
  pageSizeKey,
  resetKey,
  selectLabel,
  navLabel,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  items: readonly T[];
  storageKey: string;
  pageSizeKey: string;
  resetKey: string;
  selectLabel: string;
  navLabel: string;
  open?: boolean;
  onToggle?: (next: boolean) => void;
  children: (pageItems: T[]) => ReactNode;
}) {
  const pager = useStoredPager(items, pageSizeKey);
  useResetOn(resetKey, pager.resetPage);
  return (
    <DashboardSection
      id={id}
      title={title}
      count={items.length}
      storageKey={storageKey}
      open={open}
      onToggle={onToggle}
      scrollRef={pager.attachScroll}
    >
      {children(pager.items)}
      <PagerBar pager={pager} count={items.length} selectLabel={selectLabel} navLabel={navLabel} />
    </DashboardSection>
  );
}

type Reveal<T> = { key: string; selector?: string; rows: readonly T[]; waiting: boolean };

/**
 * Pages the rows of a tool table. `rows` is every row the filter keeps, in screen order.
 * Paste, Fill down, Copy, and selection still work on all of them.
 * `reveal` opens the page that holds a row, then focuses `selector` once that page is on screen.
 * With `afterChange`, it waits for the rows to change first, for a row just added or moved.
 */
export function useRowPager<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  options: { storageKey: string; resetKey: string; defaultSize?: PageSize },
) {
  const pager = useStoredPager(rows, options.storageKey, options.defaultSize ?? TABLE_DEFAULT_PAGE_SIZE);
  useResetOn(options.resetKey, pager.resetPage);
  const pageKeys = useMemo(() => new Set(pager.items.map(keyOf)), [pager.items, keyOf]);
  const pending = useRef<Reveal<T> | null>(null);
  const { showIndex } = pager;

  const settle = useCallback(
    (target: Reveal<T>, onPage: ReadonlySet<string>): boolean => {
      const index = rows.findIndex((row) => keyOf(row) === target.key);
      if (index < 0) return target.rows !== rows;
      if (!onPage.has(target.key)) {
        showIndex(index);
        return false;
      }
      if (target.selector) document.querySelector<HTMLElement>(target.selector)?.focus();
      return true;
    },
    [keyOf, rows, showIndex],
  );

  useEffect(() => {
    const target = pending.current;
    if (!target) return;
    if (target.waiting) {
      if (target.rows === rows) return;
      // The change landed. A row the filter hides is dropped on this pass.
      target.waiting = false;
    }
    if (settle(target, pageKeys)) pending.current = null;
  });

  const latest = useRef({ settle, pageKeys, rows });
  useEffect(() => {
    latest.current = { settle, pageKeys, rows };
  });
  const reveal = useCallback((key: string, selector?: string, options?: { afterChange?: boolean }) => {
    const now = latest.current;
    const target = { key, selector, rows: now.rows, waiting: options?.afterChange === true };
    if (target.waiting) {
      pending.current = target;
      return;
    }
    pending.current = now.settle(target, now.pageKeys) ? null : target;
  }, []);

  return { ...pager, pageKeys, reveal };
}

/** The id a change added, comparing the rows before and after. */
export function addedId(before: readonly { id: string }[], after: readonly { id: string }[]): string | undefined {
  const known = new Set(before.map((row) => row.id));
  return after.find((row) => !known.has(row.id))?.id;
}

/** The key of a table row. */
export const rowIdOf = (row: { id: string }) => row.id;
