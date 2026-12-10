import { useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { cableMapEditHref, isCableMapPath } from "../lib/cablePaths";
import { displayName } from "../lib/paths";
import { formatDateTime } from "../lib/formatTime";
import type { RecentEntry } from "../lib/recent";
import { Modal } from "./Modal";

type RecentDialogProps = {
  recent: RecentEntry[];
  onClear: () => void;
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

/** Room dialog for the Recent workspace entry. Replaces the collapsed inline list. */
export function RecentDialog({ recent, onClear, onClose }: RecentDialogProps) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const term = filter.toLowerCase();
    return recent.filter(
      (item) =>
        item.path.toLowerCase().includes(term) || displayName(item.path).toLowerCase().includes(term),
    );
  }, [recent, filter]);

  const openItem = useCallback(
    (item: RecentEntry) => {
      const href = isCableMapPath(item.path) ? cableMapEditHref(item.path) : `/edit/${item.path}`;
      navigate(href);
    },
    [navigate],
  );

  return (
    <Modal
      title="Recent"
      onClose={onClose}
      className="recent-dialog"
      confirmLabel="Clear all"
      onConfirm={onClear}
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
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter recent"
          aria-label="Filter recent items"
        />
      </div>
      <div className="recent-dialog-scroll">
        {filtered.length === 0 ? (
          <p className="sidebar-hint">No recent items match.</p>
        ) : (
          <ul className="sidebar-rows">
            {filtered.map((item) => {
              const name = displayName(item.path);
              const tip = name === item.path ? item.path : `${name} (${item.path})`;
              const isCable = isCableMapPath(item.path);
              return (
                <li key={item.path} className="recent-row">
                  <button
                    type="button"
                    className="recent-row-button"
                    aria-label={tip}
                    title={tip}
                    onClick={() => openItem(item)}
                  >
                    <span className="recent-type">{typeIcon(isCable)}</span>
                    <div className="recent-text">
                      <div className="recent-name">{name}</div>
                      <div className="recent-path">{item.path}</div>
                    </div>
                    <div className="recent-time">{formatDateTime(item.at)}</div>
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
