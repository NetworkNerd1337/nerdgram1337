import { useMemo, useState } from "react";
import { libraryContextMenu } from "../lib/libraryMenu";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { confirmChoice } from "../lib/confirmChoice";
import { formatDateTime } from "../lib/formatTime";
import { formatRelativeTime, parentPath } from "../lib/paths";
import type { RestoreSelectionResult } from "../lib/restoreSelection";
import type { TrashItem, TreeNode } from "../types";
import { ListPager, useListPager } from "./ListPager";

type TrashSort = "newest" | "oldest" | "name" | "type";
type TrashTypeFilter = "all" | "diagram" | "cable" | "circuits" | "runbook" | "racks" | "ipplan" | "site" | "folder";

function typeLabel(item: TrashItem): string {
  if (item.type === "folder") return "Folder";
  if (item.kind === "cablemap") return "Cable map";
  if (item.kind === "circuits") return "Circuit inventory";
  if (item.kind === "runbook") return "Change runbook";
  if (item.kind === "racks") return "Rack elevation";
  if (item.kind === "ipplan") return "IP and VLAN plan";
  if (item.kind === "site") return "Site package";
  return "Diagram";
}

function typeKey(item: TrashItem): TrashTypeFilter {
  if (item.type === "folder") return "folder";
  if (item.kind === "cablemap") return "cable";
  if (item.kind === "circuits") return "circuits";
  if (item.kind === "runbook") return "runbook";
  if (item.kind === "racks") return "racks";
  if (item.kind === "ipplan") return "ipplan";
  if (item.kind === "site") return "site";
  return "diagram";
}

function folderInTree(nodes: readonly TreeNode[], folder: string): boolean {
  const walk = (list: readonly TreeNode[]): boolean => {
    for (const node of list) {
      if (node.type === "folder" && node.path === folder) return true;
      if (node.children && walk(node.children)) return true;
    }
    return false;
  };
  return walk(nodes);
}

/** Where restore lands when the original folder is gone. Null when the folder is still there. */
function missingFolderNote(item: TrashItem, tree: readonly TreeNode[]): string | null {
  const parent = parentPath(item.originalPath);
  if (!parent || folderInTree(tree, parent)) return null;
  return `The folder ${parent} is gone. Restore puts this back at ${item.originalPath}.`;
}

function metaText(item: TrashItem, kind: string, ago: string | null): string {
  const count = item.type === "folder" && item.itemCount != null ? ` · ${folderCountLabel(item.itemCount)}` : "";
  return `${kind}${count} · ${item.originalPath} · ${formatDateTime(item.deletedAt)}${ago ? ` · ${ago}` : ""}`;
}

function folderCountLabel(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

function deletedAgo(iso: string): string | null {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  return `deleted ${formatRelativeTime(ms)}`;
}

export function TrashList({
  items,
  tree = [],
  onRestore,
  onPurge,
  onRestoreMany,
  onPurgeMany,
}: {
  items: TrashItem[];
  tree?: readonly TreeNode[];
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
  onRestoreMany: (ids: string[]) => Promise<RestoreSelectionResult>;
  onPurgeMany: (ids: string[]) => void | Promise<void>;
}) {
  useDateTimeFormat();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TrashTypeFilter>("all");
  const [sort, setSort] = useState<TrashSort>("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matched = items.filter((item) => {
      if (typeFilter !== "all" && typeKey(item) !== typeFilter) return false;
      if (!term) return true;
      return item.name.toLowerCase().includes(term) || item.originalPath.toLowerCase().includes(term);
    });
    const byName = (a: TrashItem, b: TrashItem) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    const copy = [...matched];
    if (sort === "oldest") copy.sort((a, b) => a.deletedAt.localeCompare(b.deletedAt) || byName(a, b));
    else if (sort === "name") copy.sort(byName);
    else if (sort === "type") copy.sort((a, b) => typeLabel(a).localeCompare(typeLabel(b)) || byName(a, b));
    else copy.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt) || byName(b, a));
    return copy;
  }, [items, query, sort, typeFilter]);

  const pager = useListPager(filtered);
  const filteredIds = filtered.map((item) => item.id);
  const selectedIds = filteredIds.filter((id) => selected.has(id));
  const allSelected = filteredIds.length > 0 && selectedIds.length === filteredIds.length;

  const changeQuery = (value: string) => {
    setQuery(value);
    pager.resetPage();
  };
  const changeType = (value: TrashTypeFilter) => {
    setTypeFilter(value);
    pager.resetPage();
  };
  const changeSort = (value: TrashSort) => {
    setSort(value);
    pager.resetPage();
  };

  const toggleAll = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (allSelected) {
        for (const id of filteredIds) next.delete(id);
      } else {
        for (const id of filteredIds) next.add(id);
      }
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const restoreSelected = async () => {
    const ids = selectedIds;
    if (ids.length === 0) return;
    const result = await onRestoreMany(ids);
    setSelected(new Set([...result.skipped, ...result.failed]));
  };

  const deleteSelected = async () => {
    const ids = selectedIds;
    if (ids.length === 0) return;
    const noun = ids.length === 1 ? "item" : "items";
    const ok = await confirmChoice({
      title: "Delete permanently",
      message: `Delete ${ids.length} ${noun} permanently? This cannot be undone.`,
      confirmLabel: "Delete permanently",
      danger: true,
    });
    if (!ok) return;
    setSelected(new Set());
    await onPurgeMany(ids);
  };

  if (items.length === 0) {
    return <div className="empty-state">Trash is empty.</div>;
  }

  return (
    <div className="trash-screen">
      <div className="trash-toolbar">
        <input
          className="trash-filter"
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          placeholder="Filter by name or path"
          aria-label="Filter trash"
        />
        <div className="trash-type" role="group" aria-label="Item type">
          {(
            [
              ["all", "All"],
              ["diagram", "Diagrams"],
              ["cable", "Cable maps"],
              ["circuits", "Circuit inventories"],
              ["runbook", "Change runbooks"],
              ["racks", "Rack elevations"],
              ["ipplan", "IP and VLAN plans"],
              ["site", "Site packages"],
              ["folder", "Folders"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`btn btn-ghost${typeFilter === value ? " is-active" : ""}`}
              aria-pressed={typeFilter === value}
              onClick={() => changeType(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="trash-sort">
          Sort
          <select aria-label="Sort trash" value={sort} onChange={(event) => changeSort(event.target.value as TrashSort)}>
            <option value="newest">Newest deleted</option>
            <option value="oldest">Oldest deleted</option>
            <option value="name">Name</option>
            <option value="type">Type</option>
          </select>
        </label>
        <label className="trash-select-all">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(node) => {
              if (node) node.indeterminate = selectedIds.length > 0 && !allSelected;
            }}
            aria-label={`Select all ${filteredIds.length} filtered items`}
            disabled={filteredIds.length === 0}
            onChange={toggleAll}
          />
          {selectedIds.length} selected
        </label>
        <button type="button" className="btn btn-primary" disabled={selectedIds.length === 0} onClick={restoreSelected}>
          Restore selected
        </button>
        <button type="button" className="btn btn-danger" disabled={selectedIds.length === 0} onClick={() => void deleteSelected()}>
          Delete selected permanently
        </button>
      </div>
      {filtered.length === 0 ? (
        <div className="empty-state">
          <p>No items match this filter.</p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setQuery("");
              setTypeFilter("all");
              pager.resetPage();
            }}
          >
            Clear filter
          </button>
        </div>
      ) : (
        <div className="trash-list" ref={pager.attachScroll}>
          {pager.items.map((item) => {
            const ago = deletedAgo(item.deletedAt);
            const note = missingFolderNote(item, tree);
            const kind = typeLabel(item);
            return (
              <div
                key={item.id}
                className="list-row trash-row"
                onContextMenu={libraryContextMenu(item.name, () => [
                  { label: "Restore", onSelect: () => onRestore(item.id) },
                  { label: "Delete permanently", onSelect: () => onPurge(item.id), danger: true, separated: true },
                ])}
              >
                <label className="trash-check">
                  <input
                    type="checkbox"
                    checked={selected.has(item.id)}
                    aria-label={`Select ${item.name}`}
                    onChange={() => toggleOne(item.id)}
                  />
                </label>
                <div className="list-row-main">
                  <strong className="list-meta">{item.name}</strong>
                  <div className="list-meta" title={metaText(item, kind, ago)}>
                    {kind}
                    {item.type === "folder" && item.itemCount != null ? ` · ${folderCountLabel(item.itemCount)}` : ""} ·{" "}
                    {item.originalPath} · {formatDateTime(item.deletedAt)}
                    {ago ? ` · ${ago}` : ""}
                  </div>
                  {note ? <p className="trash-restore-note">{note}</p> : null}
                </div>
                <button type="button" className="btn btn-primary" aria-label={`Restore ${item.name}`} onClick={() => onRestore(item.id)}>
                  Restore
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  aria-label={`Delete ${item.name} permanently`}
                  onClick={() => onPurge(item.id)}
                >
                  Delete permanently
                </button>
              </div>
            );
          })}
        </div>
      )}
      {filtered.length > 0 ? (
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
          selectLabel="Trash items per page"
          navLabel="Trash pages"
        />
      ) : null}
    </div>
  );
}
