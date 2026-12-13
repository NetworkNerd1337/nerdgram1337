import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from "react";

export type PageSize = 5 | 10 | 20 | "all";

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

/** Bring the list top into view. A scrolling list resets itself. Otherwise the nearest scrolling ancestor, or the window, moves. */
export function scrollListTopIntoView(node: HTMLElement | null) {
  if (!node || typeof window === "undefined") return;
  if (elementScrolls(node)) {
    node.scrollTop = 0;
    return;
  }
  let parent = node.parentElement;
  while (parent) {
    if (elementScrolls(parent)) {
      const delta = node.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      parent.scrollTop += delta;
      return;
    }
    if (parent === document.body || parent === document.documentElement) break;
    parent = parent.parentElement;
  }
  const top = (window.scrollY || 0) + node.getBoundingClientRect().top;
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

export function useListPager<T>(items: readonly T[]) {
  const [pageSize, setPageSize] = useState<PageSize>(5);
  const [page, setPage] = useState(0);
  const pendingFocus = useRef<string | null>(null);
  const scrollNode = useRef<HTMLElement | null>(null);
  const scrollRef = useCallback((node: HTMLElement | null) => {
    scrollNode.current = node;
  }, []);
  const view = pageOf(items, pageSize, page);

  const choosePageSize = (next: PageSize) => {
    const firstIndex = pageSize === "all" ? 0 : view.safePage * pageSize;
    setPageSize(next);
    setPage(next === "all" ? 0 : Math.floor(firstIndex / next));
  };

  const goToPage = (nextPage: number, event: ReactMouseEvent<HTMLButtonElement>) => {
    setPage(nextPage);
    const label = event.currentTarget.getAttribute("aria-label");
    const atStart = nextPage <= 0;
    const atEnd = nextPage >= view.pageCount - 1;
    const losesFocus =
      (atStart && (label === "First page" || label === "Previous page")) ||
      (atEnd && (label === "Next page" || label === "Last page"));
    if (losesFocus) pendingFocus.current = atStart ? "Next page" : "Previous page";
  };

  const skipFirstScroll = useRef(true);
  useEffect(() => {
    if (skipFirstScroll.current) {
      skipFirstScroll.current = false;
      return;
    }
    scrollListTopIntoView(scrollNode.current);
  }, [view.safePage, pageSize]);

  return {
    ...view,
    pendingFocus,
    attachScroll: scrollRef,
    choosePageSize,
    goToPage,
    resetPage: () => setPage(0),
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
}: ListPagerProps) {
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const label = pendingFocus.current;
    if (!label) return;
    pendingFocus.current = null;
    navRef.current?.querySelector<HTMLButtonElement>(`[aria-label="${label}"]:not([disabled])`)?.focus();
  }, [pendingFocus, safePage, pageSize]);

  const full = `Showing ${start + 1}–${rangeEnd} of ${count}${showNav ? `. Page ${safePage + 1} of ${pageCount}` : ""}`;
  const short = `${start + 1}–${rangeEnd} of ${count}`;

  return (
    <nav ref={navRef} className="history-pager" aria-label={navLabel}>
      <label>
        <span className="history-pager-caption">Per page</span>
        <select
          aria-label={selectLabel}
          value={String(pageSize)}
          onChange={(event) => {
            const value = event.target.value;
            onPageSize(value === "all" ? "all" : (Number(value) as 5 | 10 | 20));
          }}
        >
          <option value="5">5</option>
          <option value="10">10</option>
          <option value="20">20</option>
          <option value="all">All</option>
        </select>
      </label>
      <p className="history-page-status" aria-live="polite">
        <span className="history-page-status-full">{full}</span>
        <span className="history-page-status-short">{short}</span>
      </p>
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
