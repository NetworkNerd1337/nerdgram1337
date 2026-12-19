import { useRef, useState, type KeyboardEvent } from "react";
import {
  USAGE_MAP_FREE_SHOWN,
  usageCellText,
  usageCellTone,
  usageSummaryText,
  type BlockUsageMap,
  type UsageCell,
} from "../../../server/src/ipplans/usageMap.ts";
import type { IpPlanJump } from "./IpPlanOverview";

/** The legend entries a map needs, in a steady order, with free last. */
function legendFor(map: BlockUsageMap, purposes: readonly string[]): { tone: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const cell of map.cells) {
    const tone = usageCellTone(cell, purposes);
    if (seen.has(tone)) continue;
    const label =
      tone === "free"
        ? "Free"
        : tone === "partial"
          ? "Partly used"
          : tone === "several"
            ? "Several subnets"
            : tone === "none"
              ? "No purpose"
              : cell.row?.purpose.trim() || "Used";
    seen.set(tone, label);
  }
  const order = (tone: string) => (tone === "free" ? 3 : tone === "partial" ? 2 : tone === "several" || tone === "none" ? 1 : 0);
  return [...seen.entries()]
    .map(([tone, label]) => ({ tone, label }))
    .sort((a, b) => order(a.tone) - order(b.tone) || a.label.localeCompare(b.label));
}

/** The row a click on a used or partly used cell opens. */
function cellTarget(cell: UsageCell): string | null {
  return cell.row?.id ?? cell.inside[0]?.id ?? null;
}

/**
 * One block's usage map. Each cell is used, partly used, or free. Hovering or
 * focusing a cell names it. The cells are one tab stop: arrow keys, Home, and
 * End move between them. A used cell opens its subnet, and a free cell opens
 * Next free subnet for the block.
 */
export function IpPlanUsageMap({
  map,
  purposes,
  onJump,
  onFindFree,
}: {
  map: BlockUsageMap;
  purposes: readonly string[];
  /** Leave out, with onFindFree, for a read-only picture such as Present. */
  onJump?: (target: IpPlanJump) => void;
  onFindFree?: (block: string, vrf: string) => void;
}) {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState<number | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const interactive = Boolean(onJump || onFindFree);
  const columns = Math.min(16, map.cells.length);
  const legend = legendFor(map, purposes);
  const extra = map.freePrefixes.length - USAGE_MAP_FREE_SHOWN;
  const where = map.vrf ? `VRF ${map.vrf}` : "the global table";

  function focusCell(index: number) {
    const next = Math.max(0, Math.min(map.cells.length - 1, index));
    setActive(next);
    setShown(next);
    gridRef.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = {
      ArrowRight: active + 1,
      ArrowLeft: active - 1,
      ArrowDown: active + columns,
      ArrowUp: active - columns,
      Home: 0,
      End: map.cells.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    focusCell(moves[event.key]!);
  }

  function choose(cell: UsageCell) {
    if (cell.state === "free") {
      onFindFree?.(map.block.text, map.vrf);
      return;
    }
    const rowId = cellTarget(cell);
    if (rowId) onJump?.({ table: "subnets", rowId, column: "prefix" });
  }

  const caption = shown != null && map.cells[shown] ? usageCellText(map.cells[shown]!) : `Each cell is a /${map.cellLength}.${interactive ? " Hover or focus a cell to name it." : ""}`;

  return (
    <div className="ipplan-map">
      <div
        ref={gridRef}
        className="ipplan-map-grid"
        role="group"
        aria-label={`${map.block.text} usage map in ${where}, each cell a /${map.cellLength}`}
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        onKeyDown={interactive ? onKeyDown : undefined}
        onMouseLeave={() => setShown(null)}
      >
        {map.cells.map((cell, index) => {
          const text = usageCellText(cell);
          const tone = usageCellTone(cell, purposes);
          return interactive ? (
            <button
              key={cell.prefix}
              type="button"
              className="ipplan-map-cell"
              data-tone={tone}
              tabIndex={index === active ? 0 : -1}
              aria-label={text}
              title={text}
              onFocus={() => {
                setActive(index);
                setShown(index);
              }}
              onMouseEnter={() => setShown(index)}
              onClick={() => choose(cell)}
            />
          ) : (
            <span key={cell.prefix} className="ipplan-map-cell" data-tone={tone} role="img" aria-label={text} title={text} />
          );
        })}
      </div>
      <p className="cable-hint ipplan-map-caption" aria-live="polite">
        {caption}
      </p>
      <ul className="ipplan-map-legend" aria-label="Legend">
        {legend.map((item) => (
          <li key={item.tone}>
            <span className="ipplan-map-cell" data-tone={item.tone} aria-hidden="true" />
            {item.label}
          </li>
        ))}
      </ul>
      <p className="ipplan-map-summary">
        {usageSummaryText(map)}
        {map.fragmented ? (
          <span className="ipplan-overlap-badge" title="The largest free prefix is less than half the free space.">
            Fragmented
          </span>
        ) : null}
      </p>
      {map.freePrefixes.length > 0 ? (
        <div className="ipplan-map-free">
          <span className="ipplan-map-free-title">Free ranges</span>
          <ul aria-label={`Free ranges in ${map.block.text}`}>
            {map.freePrefixes.slice(0, USAGE_MAP_FREE_SHOWN).map((prefix) => (
              <li key={prefix.text} className="ipplan-mono">
                {prefix.text}
              </li>
            ))}
            {extra > 0 ? <li className="ipplan-map-more">+{extra} more</li> : null}
          </ul>
        </div>
      ) : (
        <p className="cable-hint">No free space left in this block.</p>
      )}
    </div>
  );
}
