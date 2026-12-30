import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { isCableMapPath } from "../lib/cablePaths";
import { isCircuitInventoryPath, libraryEditHref } from "../lib/circuitPaths";
import { isRunbookPath } from "../lib/runbookPaths";
import { isRacksPath } from "../lib/rackPaths";
import { isIpPlanPath } from "../lib/ipPlanPaths";
import { isSitePath } from "../lib/sitePaths";
import { displayName } from "../lib/paths";
import { formatDateTime } from "../lib/formatTime";
import type { RecentEntry } from "../lib/recent";
import { ListPager, useListPager } from "./ListPager";
import { MermaidThumbnail } from "./MermaidThumbnail";
import { Modal } from "./Modal";
import { MoreButton } from "./MoreButton";
import { useLibraryActions } from "../lib/libraryActionsContext";
import { libraryContextMenu } from "../lib/libraryMenu";
import { listedFileItems } from "../lib/libraryMenuItems";
import { sanitizeSvg } from "../cable/sanitizeSvg";

type RecentDialogProps = {
  recent: RecentEntry[];
  /** Cable map, circuit inventory, change runbook, rack elevation, or IP and VLAN plan path to the same preview SVG the dashboard card draws. */
  cablePreviews?: ReadonlyMap<string, string>;
  /** Paths of bookmarked files, so a menu says Bookmark or Remove bookmark. */
  bookmarked?: ReadonlySet<string>;
  onClear: () => void;
  onRemove: (path: string) => void;
  onClose: () => void;
};

/** Small icon showing whether the entry is a diagram or a cable map. */
function typeIcon(isCableMap: boolean) {
  return (
    <svg className="recent-type-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {isCableMap ? (
        <>
          <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path
            d="M4 5h8M4 9h5M7 12h2"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path d="M2 2h12v12H2z" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M6 2l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** Same fallback the dashboard card uses when a cable map has no preview. */
const CABLE_MAP_PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Cable map</text></svg>';
const CIRCUIT_PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Circuit inventory</text></svg>';
const RUNBOOK_PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Change runbook</text></svg>';
const RACKS_PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Rack elevation</text></svg>';
const IPPLAN_PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">IP and VLAN plan</text></svg>';
const SITE_PREVIEW =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Site package</text></svg>';

type ThumbMeta = { mtimeMs: number; cacheKey: string | null };

/** Room dialog for the Recent workspace entry. Replaces the collapsed inline list. */
export function RecentDialog({ recent, cablePreviews, bookmarked, onClear, onRemove, onClose }: RecentDialogProps) {
  const navigate = useNavigate();
  const library = useLibraryActions();
  const [filter, setFilter] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const term = filter.toLowerCase();
    return recent.filter(
      (item) =>
        item.path.toLowerCase().includes(term) || displayName(item.path).toLowerCase().includes(term),
    );
  }, [recent, filter]);
  const pager = useListPager(filtered);

  /**
   * Probe each entry once for its real modified time so thumbnails key the
   * cache the same way dashboard cards do. A miss still returns mtimeMs.
   */
  const [thumbs, setThumbs] = useState<Map<string, ThumbMeta>>(new Map());
  useEffect(() => {
    let cancelled = false;
    const next = new Map(thumbs);
    void Promise.all(
      filtered.map((item) =>
        api
          .thumbnail(item.path)
          .then((hit) => {
            if (!cancelled) next.set(item.path, { mtimeMs: hit.mtimeMs, cacheKey: hit.cacheKey ?? null });
          })
          .catch(() => {
            if (!cancelled) next.set(item.path, { mtimeMs: 0, cacheKey: null });
          }),
      ),
    ).then(() => {
      if (!cancelled) setThumbs(next);
    });
    return () => {
      cancelled = true;
    };
  }, [filtered]);

  const openItem = useCallback(
    (item: RecentEntry) => {
      navigate(libraryEditHref(item.path));
    },
    [navigate],
  );

  return (
    <Modal
      title="Recent"
      onClose={onClose}
      className="recent-dialog"
      confirmLabel="Close"
      showCancel={false}
      onConfirm={onClose}
      secondaryAction={{ label: "Clear all", onClick: onClear }}
      footer={
        filtered.length === 0 ? null : (
          <ListPager
            count={filtered.length}
            pageSize={pager.pageSize}
            safePage={pager.safePage}
            pageCount={pager.pageCount}
            showNav={pager.showNav}
            start={pager.start}
            rangeEnd={pager.rangeEnd}
            pendingFocus={pager.pendingFocus}
            onPageSize={pager.choosePageSize}
            onPage={pager.goToPage}
            selectLabel="Recent items per page"
            navLabel="Recent pages"
          />
        )
      }
    >
      <div className="recent-dialog-filter">
        <label htmlFor="recent-filter" className="visually-hidden">
          Filter recent items
        </label>
        <input
          ref={inputRef}
          autoFocus
          id="recent-filter"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            pager.resetPage();
          }}
          placeholder="Filter recent"
          aria-label="Filter recent items"
        />
      </div>
      <div className="recent-dialog-scroll" ref={pager.attachScroll}>
        {filtered.length === 0 ? (
          <div className="empty-state dialog-empty-state">{filter.trim() ? "No recent items match." : "No recent items yet."}</div>
        ) : (
          <ul className="recent-grid" role="grid" aria-label="Recent items">
            {pager.items.map((item, index) => {
              const name = displayName(item.path);
              const tip = name === item.path ? item.path : `${name} (${item.path})`;
              const isCircuits = isCircuitInventoryPath(item.path);
              const isRunbook = isRunbookPath(item.path);
              const isRacks = isRacksPath(item.path);
              const isIpPlan = isIpPlanPath(item.path);
              const isSite = isSitePath(item.path);
              // Circuit inventories, change runbooks, rack elevations, IP plans, and site packages draw their own preview, the same way a cable map does.
              const isCable = isCableMapPath(item.path) || isCircuits || isRunbook || isRacks || isIpPlan || isSite;
              const meta = thumbs.get(item.path);
              const cablePreview = isCable
                ? cablePreviews?.get(item.path) || (isSite ? SITE_PREVIEW : isIpPlan ? IPPLAN_PREVIEW : isRacks ? RACKS_PREVIEW : isRunbook ? RUNBOOK_PREVIEW : isCircuits ? CIRCUIT_PREVIEW : CABLE_MAP_PREVIEW)
                : "";
              const removeItem = () => {
                const staying = filtered.length > 1;
                onRemove(item.path);
                if (!staying) return;
                const nextIndex = Math.min(index, pager.items.length - 2);
                requestAnimationFrame(() => {
                  const buttons = document.querySelectorAll<HTMLButtonElement>(".recent-row-button");
                  (buttons[nextIndex] ?? document.getElementById("recent-filter"))?.focus();
                });
              };
              const menuItems = () =>
                library
                  ? [
                      ...listedFileItems(library, item.path, bookmarked?.has(item.path) ?? false, () => openItem(item)),
                      { label: "Remove from Recent", onSelect: removeItem },
                    ]
                  : [];
              return (
                <li key={item.path} className="recent-row" role="gridcell" onContextMenu={libraryContextMenu(name, menuItems)}>
                  <button
                    type="button"
                    className="recent-row-button"
                    aria-label={tip}
                    title={tip}
                    onClick={() => openItem(item)}
                  >
                    <div className="recent-thumb">
                      {isCable ? (
                        <div
                          className="card-thumb cable-card-preview"
                          dangerouslySetInnerHTML={{ __html: sanitizeSvg(cablePreview) }}
                        />
                      ) : (
                        <MermaidThumbnail
                          path={item.path}
                          mtimeMs={meta?.mtimeMs ?? 0}
                          cacheKey={meta?.cacheKey ?? undefined}
                        />
                      )}
                      <span className="recent-type-badge" aria-hidden="true">
                        {typeIcon(isCable)}
                      </span>
                    </div>
                    <div className="recent-body">
                      <div className="recent-name" title={name}>
                        {name}
                      </div>
                      <div className="recent-path" title={item.path}>
                        {item.path}
                      </div>
                      <div className="recent-time">{formatDateTime(item.at)}</div>
                    </div>
                  </button>
                  {library ? <MoreButton label={name} items={menuItems} className="recent-more" /> : null}
                  <button
                    type="button"
                    className="recent-remove"
                    aria-label={`Remove ${name} from Recent`}
                    title={`Remove ${name} from Recent`}
                    onClick={removeItem}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
