import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from "react";

export type PageSize = 5 | 10 | 20 | 50 | 100 | "all";

const DIALOG_PAGE_SIZES: readonly PageSize[] = [5, 10, 20, "all"];

type PageView<T> = {
  items: T[];
  pageSize: PageSize;
  safePage: number;
  pageCount: number;
  start: number;
  rangeEnd: number;
  showNav: boolean;
};

function elementScrolls(node: HTMLElement): boolean {
  const overflow = window.getComputedStyle(node).overflowY;
  if (overflow !== "auto" && overflow !== "scroll" && overflow !== "overlay") return false;
  return node.scrollHeight > node.clientHeight + 1;
}

function lengthToPx(value: string): number {
  const raw = value.trim();
  if (!raw) return 0;
  if (raw.endsWith("rem")) {
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return (parseFloat(raw) || 0) * root;
  }
  return parseFloat(raw) || 0;
}

/** Space to leave above a heading when the window scrolls. Includes the sticky narrow bar when it is on screen. */
export function windowScrollClearance(): number {
  const gap = lengthToPx(getComputedStyle(document.documentElement).getPropertyValue("--pager-scroll-gap"));
  const bar = document.querySelector(".narrow-app-bar");
  if (!(bar instanceof HTMLElement)) return gap;
  const style = getComputedStyle(bar);
  if (style.display === "none" || style.visibility === "hidden") return gap;
  return gap + bar.getBoundingClientRect().height;
}

/** Bring the list top into view. A scrolling list resets itself. A scrolling ancestor inside a dialog does the same, and the walk stops at the dialog so the page behind it stays put. Outside a dialog, the nearest scrolling ancestor or the window moves. */
export function scrollListTopIntoView(node: HTMLElement | null) {
  if (!node || typeof window === "undefined") return;
  if (elementScrolls(node)) {
    node.scrollTop = 0;
    return;
  }
  const dialog = node.closest('[role="dialog"]');
  let parent = node.parentElement;
  while (parent) {
    if (elementScrolls(parent)) {
      const delta = node.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      parent.scrollTop += delta;
      return;
    }
    if (dialog && parent === dialog) break;
    if (parent === document.body || parent === document.documentElement) break;
    parent = parent.parentElement;
  }
  if (dialog) {
    node.scrollTop = 0;
    return;
  }
  const top = (window.scrollY || 0) + node.getBoundingClientRect().top - windowScrollClearance();
  window.scrollTo({ top: Math.max(0, top), left: window.scrollX || 0 });
}

/** The page of `items` History and Recent both show. */
export function pageOf<T>(items: readonly T[], pageSize: PageSize, page: number): PageView<T> {
  const count = items.length;
  const perPage = pageSize === "all" ? Math.max(count, 1) : pageSize;
  const pageCount = pageSize === "all" ? 1 : Math.max(1, Math.ceil(count / perPage));
  const safePage = Math.min(page, Math.max(pageCount - 1, 0));
  const start = pageSize === "all" ? 0 : safePage * perPage;
  const rangeEnd = pageSize === "all" ? count : Math.min(start + perPage, count);
  return {
    items: items.slice(start, rangeEnd),
    pageSize,
    safePage,
    pageCount,
    start,
    rangeEnd,
    showNav: pageSize !== "all" && count > pageSize,
  };
}

export function useListPager<T>(
  items: readonly T[],
  options?: { initialPageSize?: PageSize; onPageSize?: (size: PageSize) => void },
) {
  const [pageSize, setPageSize] = useState<PageSize>(options?.initialPageSize ?? 5);
  const [page, setPage] = useState(0);
  const pendingFocus = useRef<string | null>(null);
  const scrollNode = useRef<HTMLElement | null>(null);
  const userPage = useRef(false);
  const onPageSize = options?.onPageSize;
  const scrollRef = useCallback((node: HTMLElement | null) => {
    scrollNode.current = node;
  }, []);
  const view = pageOf(items, pageSize, page);

  const choosePageSize = (next: PageSize) => {
    userPage.current = true;
    const firstIndex = pageSize === "all" ? 0 : view.safePage * pageSize;
    setPageSize(next);
    setPage(next === "all" ? 0 : Math.floor(firstIndex / next));
    onPageSize?.(next);
  };

  const goToPage = (nextPage: number, event: ReactMouseEvent<HTMLButtonElement>) => {
    userPage.current = true;
    setPage(nextPage);
    const label = event.currentTarget.getAttribute("aria-label");
    const atStart = nextPage <= 0;
    const atEnd = nextPage >= view.pageCount - 1;
    const losesFocus =
      (atStart && (label === "First page" || label === "Previous page")) ||
      (atEnd && (label === "Next page" || label === "Last page"));
    if (losesFocus) pendingFocus.current = atStart ? "Next page" : "Previous page";
  };

  const resetPage = useCallback(() => setPage(0), []);

  /** Open the page that holds `index`. A row added, jumped to, or reached by the keyboard uses this. */
  const showIndex = useCallback(
    (index: number) => {
      if (pageSize === "all" || index < 0) return;
      setPage(Math.floor(index / pageSize));
    },
    [pageSize],
  );

  const skipFirstScroll = useRef(true);
  useEffect(() => {
    if (skipFirstScroll.current) {
      skipFirstScroll.current = false;
      return;
    }
    if (!userPage.current) return;
    userPage.current = false;
    scrollListTopIntoView(scrollNode.current);
  }, [view.safePage, pageSize]);

  return {
    ...view,
    pendingFocus,
    attachScroll: scrollRef,
    choosePageSize,
    goToPage,
    resetPage,
    showIndex,
  };
}

type ListPagerProps = {
  count: number;
  pageSize: PageSize;
  safePage: number;
  pageCount: number;
  showNav: boolean;
  start: number;
  rangeEnd: number;
  pendingFocus: RefObject<string | null>;
  onPageSize: (next: PageSize) => void;
  onPage: (nextPage: number, event: ReactMouseEvent<HTMLButtonElement>) => void;
  /** Accessible name for the page-size select. The visible label stays Per page. */
  selectLabel: string;
  navLabel: string;
  /** Page sizes in the select. History, Recent, and Trash use 5, 10, 20, and All. */
  sizes?: readonly PageSize[];
  className?: string;
  /** Hide the status line when the page buttons are hidden. The size select stays. */
  hideIdleStatus?: boolean;
};

/** Shared page controls for History and Recent. */
export function ListPager({
  count,
  pageSize,
  safePage,
  pageCount,
  showNav,
  start,
  rangeEnd,
  pendingFocus,
  onPageSize,
  onPage,
  selectLabel,
  navLabel,
  sizes = DIALOG_PAGE_SIZES,
  className,
  hideIdleStatus = false,
}: ListPagerProps) {
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const label = pendingFocus.current;
    if (!label) return;
    pendingFocus.current = null;
    navRef.current?.querySelector<HTMLButtonElement>(`[aria-label="${label}"]:not([disabled])`)?.focus({ preventScroll: true });
  }, [pendingFocus, safePage, pageSize]);

  const full = `Showing ${start + 1}–${rangeEnd} of ${count}${showNav ? `. Page ${safePage + 1} of ${pageCount}` : ""}`;
  const short = `${start + 1}–${rangeEnd} of ${count}`;

  return (
    <nav ref={navRef} className={className ? `history-pager ${className}` : "history-pager"} aria-label={navLabel}>
      <label>
        <span className="history-pager-caption">Per page</span>
        <select
          aria-label={selectLabel}
          value={String(pageSize)}
          onChange={(event) => {
            const value = event.target.value;
            onPageSize(value === "all" ? "all" : (Number(value) as PageSize));
          }}
        >
          {sizes.map((size) => (
            <option key={String(size)} value={String(size)}>
              {size === "all" ? "All" : size}
            </option>
          ))}
        </select>
      </label>
      {hideIdleStatus && !showNav ? null : (
        <p className="history-page-status">
          <span className="history-page-status-full">{full}</span>
          <span className="history-page-status-short">{short}</span>
        </p>
      )}
      {showNav ? (
        <span className="visually-hidden" aria-live="polite" aria-atomic="true" aria-current="page">
          Page {safePage + 1} of {pageCount}
        </span>
      ) : null}
      {showNav ? (
        <div className="history-page-nav">
          <PagerButton label="First page" word="First" icon="«" disabled={safePage === 0} onClick={(event) => onPage(0, event)} />
          <PagerButton
            label="Previous page"
            word="Previous"
            icon="‹"
            disabled={safePage === 0}
            onClick={(event) => onPage(safePage - 1, event)}
          />
          <PagerButton
            label="Next page"
            word="Next"
            icon="›"
            disabled={safePage >= pageCount - 1}
            onClick={(event) => onPage(safePage + 1, event)}
          />
          <PagerButton
            label="Last page"
            word="Last"
            icon="»"
            disabled={safePage >= pageCount - 1}
            onClick={(event) => onPage(pageCount - 1, event)}
          />
        </div>
      ) : null}
    </nav>
  );
}

function PagerButton({
  label,
  word,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  word: string;
  icon: string;
  disabled: boolean;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button type="button" className="btn btn-ghost" aria-label={label} disabled={disabled} onClick={onClick}>
      <span className="history-nav-word">{word}</span>
      <span className="history-nav-icon" aria-hidden="true">
        {icon}
      </span>
    </button>
  );
}
