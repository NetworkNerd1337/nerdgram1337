import { CheckWarnings } from "../components/CheckWarnings";
import { useId, useMemo, type MouseEvent } from "react";
import { ELEVATION_FACE_CHOICES, elevationRows, rackElevationSvg, type ElevationFace, type ElevationOptions } from "../../../server/src/racks/elevation.ts";
import { rackElevationSummary, validateRackElevation } from "../../../server/src/racks/grid.ts";
import { formatWatts, formatWeight, rackRows, rackTotals, weightUnit } from "../../../server/src/racks/layout.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import type { ElevationView } from "./download";
import { openMenuAt } from "../lib/itemMenu";
import type { LibraryMenuItem } from "../lib/libraryMenu";

/** What a right-click in the picture landed on. */
export type RackDrawingItem = { table: "racks" | "devices" | "pdus"; id: string };

/** A device or PDU is drawn inside its rack, so the nearest one wins. */
function drawnItem(target: EventTarget): RackDrawingItem | null {
  const found = target instanceof Element ? target.closest<SVGElement>("[data-device-id], [data-pdu-id], [data-rack-id]") : null;
  if (!found) return null;
  const { deviceId, pduId, rackId } = found.dataset;
  if (deviceId) return { table: "devices", id: deviceId };
  return pduId ? { table: "pdus", id: pduId } : { table: "racks", id: rackId ?? "" };
}

/** One line with totals for the whole document. Filters do not change it. */
export function RackSummaryLine({ doc }: { doc: RackElevationDocument }) {
  const summary = rackElevationSummary(doc);
  const parts = [
    `${summary.racks} ${summary.racks === 1 ? "rack" : "racks"}`,
    `${summary.devices} ${summary.devices === 1 ? "device" : "devices"}`,
  ];
  if (summary.ports > 0) parts.push(`${summary.ports} ${summary.ports === 1 ? "port" : "ports"}`);
  if (summary.pdus > 0) parts.push(`${summary.pdus} ${summary.pdus === 1 ? "PDU" : "PDUs"}`);
  if (summary.units > 0) parts.push(`${summary.usedUnits} of ${summary.units}U used`);
  if (summary.power > 0) parts.push(`${formatWatts(summary.power)} typical`);
  return <p className="cable-hint runbook-summary">{parts.join(", ")}</p>;
}

/**
 * The racks as they stand: a row of cabinets seen from the cold aisle, the hot
 * aisle, or both. The face, row, and rack choices also set what the picture
 * exports draw.
 */
export function RackElevationView({
  doc,
  view,
  onView,
  presenting = false,
  menuFor,
  onChange,
  highlight = null,
  onFindSpace,
}: {
  doc: RackElevationDocument;
  view: ElevationView;
  onView: (next: ElevationView) => void;
  presenting?: boolean;
  /** Saves a mute of the check warnings. Left out when the document is read-only. */
  onChange?: (next: RackElevationDocument) => void;
  /** A gap Find rack space chose. It is not in exports. */
  highlight?: ElevationOptions["highlight"] | null;
  onFindSpace?: () => void;
  /** The right-click menu of a rack, device, or PDU in the picture. Left out in Present. */
  menuFor?: (item: RackDrawingItem) => { title: string; items: LibraryMenuItem[] };
}) {
  const baseId = useId();
  const rows = elevationRows(doc);
  const racksInRow = view.row ? (rackRows(doc).find((row) => row.name === view.row)?.racks ?? []) : doc.racks;
  const svg = useMemo(
    () =>
      rackElevationSvg(doc, {
        face: view.face,
        row: view.row || undefined,
        rackId: view.rackId || undefined,
        background: null,
        ink: "var(--ink)",
        inkSoft: "var(--ink-soft)",
        highlight: highlight ?? undefined,
      }),
    [doc, highlight, view.face, view.rackId, view.row],
  );
  const warnings = useMemo(() => validateRackElevation(doc), [doc]);
  const empty = doc.racks.length === 0;
  const onContextMenu = (event: MouseEvent<HTMLElement>) => {
    if (!menuFor || (event.shiftKey && event.button === 2)) return;
    const item = drawnItem(event.target);
    if (!item) return;
    const { title, items } = menuFor(item);
    openMenuAt(event, title, items);
  };
  return (
    <div className="rack-elevation-wrap">
      {presenting ? null : (
        <div className="cable-toolbar" role="toolbar" aria-label="Elevation view">
          <label className="cable-inline" htmlFor={`${baseId}-face`}>
            Face
            <select
              id={`${baseId}-face`}
              value={view.face}
              onChange={(event) => onView({ ...view, face: event.target.value as ElevationFace })}
            >
              {ELEVATION_FACE_CHOICES.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <label className="cable-inline" htmlFor={`${baseId}-row`}>
            Row
            <select
              id={`${baseId}-row`}
              value={view.row}
              onChange={(event) => onView({ ...view, row: event.target.value, rackId: "" })}
            >
              <option value="">Every row</option>
              {rows.map((row) => (
                <option key={row} value={row}>
                  {row}
                </option>
              ))}
            </select>
          </label>
          <label className="cable-inline" htmlFor={`${baseId}-rack`}>
            Rack
            <select id={`${baseId}-rack`} value={view.rackId} onChange={(event) => onView({ ...view, rackId: event.target.value })}>
              <option value="">Every rack</option>
              {racksInRow.map((rack) => (
                <option key={rack.id} value={rack.id}>
                  {rack.name.trim() || "Unnamed rack"}
                </option>
              ))}
            </select>
          </label>
          {onFindSpace ? (
            <button type="button" className="btn" onClick={onFindSpace}>
              Find rack space
            </button>
          ) : null}
        </div>
      )}
      {empty ? (
        <p className="empty-state">No racks yet. Add a rack on the Racks tab, then place devices on the Devices tab.</p>
      ) : (
        <div className="rack-elevation-scroll" tabIndex={0} aria-label="Rack elevation picture">
          {/* NerdGram draws this SVG from escaped text. It is not read from a file. */}
          <div className="rack-elevation" onContextMenu={onContextMenu} dangerouslySetInnerHTML={{ __html: svg }} />
        </div>
      )}
      {presenting ? null : (
        <CheckWarnings doc={doc} count={warnings.length} onChange={onChange}>
          {warnings.slice(0, 40).map((warning, index) => (
            <p key={`${warning.table}-${warning.rowId}-${index}`}>{warning.message}</p>
          ))}
          {warnings.length > 40 ? <p>{warnings.length - 40} more warnings are on the Racks, Devices, Ports, and Power tabs.</p> : null}
        </CheckWarnings>
      )}
    </div>
  );
}

function used(part: number, whole: number | null, format: (value: number) => string): string {
  if (whole === null) return format(part);
  return `${format(part)} of ${format(whole)}`;
}

/**
 * Space, power, and weight for each rack, with the load on each feed in
 * normal use and when the other feed is lost.
 */
export function RackTotalsTable({ doc }: { doc: RackElevationDocument }) {
  const unit = weightUnit(doc);
  if (doc.racks.length === 0) return null;
  const totals = doc.racks.map((rack) => rackTotals(doc, rack));
  return (
    <section className="rack-totals" aria-label="Rack space and power">
      <h3 className="runbook-group-title">Space and power by rack</h3>
      <div className="cable-table-scroll">
        <table className="cable-table rack-totals-table">
          <thead>
            <tr>
              <th scope="col">Rack</th>
              <th scope="col">Row</th>
              <th scope="col">Units used</th>
              <th scope="col">Free</th>
              <th scope="col">Power (typical)</th>
              <th scope="col">Feed A</th>
              <th scope="col">Feed B</th>
              <th scope="col">Not connected</th>
              <th scope="col">Weight</th>
            </tr>
          </thead>
          <tbody>
            {totals.map((total) => {
              const feed = (id: "A" | "B") => {
                const load = total.feeds.find((item) => item.feed === id);
                if (!load) return "";
                const over = load.usable !== null && load.failover > load.usable;
                const text = `${formatWatts(load.normal)} · ${formatWatts(load.failover)} on failover${
                  load.usable !== null ? ` of ${formatWatts(load.usable)}` : ""
                }`;
                return over ? `${text} (over)` : text;
              };
              const overPower = total.budget !== null && total.power > total.budget;
              const overWeight = total.maxWeight !== null && total.weight > total.maxWeight;
              return (
                <tr key={total.rack.id}>
                  <th scope="row">{total.rack.name.trim() || "Unnamed rack"}</th>
                  <td>{total.rack.row}</td>
                  <td>
                    {total.usedUnits} of {total.units}U
                  </td>
                  <td>{total.freeUnits}U</td>
                  <td data-over={overPower || undefined}>
                    {used(total.power, total.budget, formatWatts)}
                    {overPower ? " (over)" : ""}
                  </td>
                  <td data-over={feed("A").endsWith("(over)") || undefined}>{feed("A")}</td>
                  <td data-over={feed("B").endsWith("(over)") || undefined}>{feed("B")}</td>
                  <td>{total.unconnected > 0 ? formatWatts(total.unconnected) : ""}</td>
                  <td data-over={overWeight || undefined}>
                    {used(total.weight, total.maxWeight, (value) => formatWeight(value, unit))}
                    {overWeight ? " (over)" : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="cable-hint">
        A PDU is planned to 80% of its rating. Failover shows the load on each feed when the other feed is lost.
      </p>
    </section>
  );
}
