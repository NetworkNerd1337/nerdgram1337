import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import { useRowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import { FIBER_SPLICES_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, rowIdOf, useRowPager } from "../components/SectionPager";
import { confirmChoice } from "../lib/confirmChoice";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import {
  CLOSURE_KIND_CHOICES,
  CLOSURE_STATUS_CHOICES,
  SPLICE_TYPE_CHOICES,
  addClosure,
  addSplice,
  cablesAtClosure,
  closureById,
  deleteClosure,
  deleteSplices,
  setClosureCables,
  splicesInClosure,
  spliceStraightThrough,
  strandPosition,
  traceStrand,
  trunkById,
  updateClosureField,
  updateSpliceField,
  validateFiber,
  type ClosureField,
  type FiberSplice,
  type SpliceField,
} from "../../../server/src/cableMap/fiber.ts";
import { FiberSelect, FiberSwatch, FiberText } from "./FiberField";
import { FiberWarnings, StrandTraceList } from "./FiberStrandsView";
import { activeSplicePoint, spliceScreenSvg } from "./fiberScreen";

/** The splices in a splice point, in tray and slot order. None when the splice point is gone. */
function sortedSplices(doc: CableMapDocument, closureId: string): FiberSplice[] {
  return closureById(doc, closureId) ? splicesInClosure(doc, closureId).toSorted(compareSplices) : [];
}

function compareSplices(left: FiberSplice, right: FiberSplice): number {
  return (
    left.tray.localeCompare(right.tray, undefined, { numeric: true }) || left.slot.localeCompare(right.slot, undefined, { numeric: true })
  );
}

type Straight = { fromTrunk: string; fromStart: string; toTrunk: string; toStart: string; count: string; tray: string; type: string };

/**
 * Splices: splice closures and patch or termination panels on the map. Open
 * one to see the strand-to-strand splices for the fiber cables that enter it.
 */
export function FiberSplicesView({
  doc,
  readOnly,
  onChange,
  closureId,
  onClosure,
}: {
  doc: CableMapDocument;
  readOnly: boolean;
  onChange: (next: CableMapDocument) => void;
  closureId: string;
  onClosure: (id: string) => void;
}) {
  const id = activeSplicePoint(doc, closureId);
  const closure = closureById(doc, id);
  const [selected, setSelected] = useState<string[]>([]);
  const [straightOpen, setStraightOpen] = useState(false);
  const [straight, setStraight] = useState<Straight | null>(null);
  const [notice, setNotice] = useState("");
  const [tracing, setTracing] = useState<{ trunkId: string; strand: number } | null>(null);
  const traceRef = useRef<HTMLDivElement>(null);

  // A different splice point starts with nothing selected, no trace, and no notice.
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setSelected([]);
    setTracing(null);
    setNotice("");
  }

  useEffect(() => {
    if (tracing) traceRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [tracing]);

  const spliceList = sortedSplices(doc, id);
  const splicePager = useRowPager(spliceList, rowIdOf, { storageKey: FIBER_SPLICES_PAGE_KEY, resetKey: id });

  const strandOf = (splice: FiberSplice) => (splice.fromStrand && trunkById(doc, splice.fromTrunk) ? { trunkId: splice.fromTrunk, strand: splice.fromStrand } : null);
  const rowMenu = useRowMenu({
    rows: spliceList,
    selected,
    plural: "splices",
    build: (ids, spliceId) => {
      const splice = spliceList.find((item) => item.id === spliceId);
      if (!splice) return [];
      const strand = ids.length === 1 ? strandOf(splice) : null;
      return rowActionItems({
        count: ids.length,
        open: [strand && { label: "Trace", onSelect: () => setTracing(strand) }],
        remove: readOnly
          ? undefined
          : () => {
              onChange(deleteSplices(doc, ids));
              setSelected((current) => current.filter((item) => !ids.includes(item)));
            },
      });
    },
  });

  const add = () => {
    const result = addClosure(doc, { label: `SC-${(doc.closures?.length ?? 0) + 1}` });
    onChange(result.doc);
    onClosure(result.id);
  };

  const remove = async () => {
    if (!closure) return;
    const count = splicesInClosure(doc, closure.id).length;
    const ok = await confirmChoice({
      title: "Delete splice point",
      message:
        count > 0
          ? `Delete ${closure.label} and its ${count === 1 ? "splice" : `${count} splices`}? The fiber cables stay.`
          : `Delete ${closure.label}? The fiber cables stay.`,
      confirmLabel: "Delete splice point",
      danger: true,
    });
    if (!ok) return;
    const next = deleteClosure(doc, closure.id);
    onChange(next);
    onClosure(next.closures?.[0]?.id ?? "");
  };

  const warnings = validateFiber(doc).map((warning) => warning.message);

  if (!closure) {
    return (
      <div className="fiber-view">
        <p className="empty-state">
          No splice points yet. Add a splice closure, a patch panel, or a termination panel, then splice the fiber cables that enter it.
        </p>
        <div className="cable-toolbar">
          <button type="button" className="btn btn-primary" disabled={readOnly} onClick={add}>
            Add splice point
          </button>
        </div>
        <FiberWarnings doc={doc} warnings={warnings} onChange={readOnly ? undefined : onChange} />
      </div>
    );
  }

  const cables = cablesAtClosure(doc, closure.id);
  const byEnd = new Set(
    doc.trunks
      .filter((trunk) =>
        [trunk.sourcePanel, trunk.destinationPanel].some(
          (end) => end.trim() && [closure.label, closure.id].some((name) => name.trim().toLowerCase() === end.trim().toLowerCase()),
        ),
      )
      .map((trunk) => trunk.id),
  );
  const splices = spliceList;
  const choices = cables.length > 0 ? cables : doc.trunks;
  const setClosure = (field: ClosureField) => (value: string) => onChange(updateClosureField(doc, closure.id, field, value));
  const setSplice = (spliceId: string, field: SpliceField) => (value: string) => onChange(updateSpliceField(doc, spliceId, field, value));
  const allSelected = splices.length > 0 && selected.length === splices.length;
  const trace = tracing ? traceStrand(doc, tracing.trunkId, tracing.strand) : null;

  const openStraight = () => {
    const from = choices[0]?.id ?? "";
    const to = choices[1]?.id ?? from;
    setStraight({ fromTrunk: from, fromStart: "1", toTrunk: to, toStart: "1", count: "12", tray: "", type: "fusion" });
    setStraightOpen(true);
  };

  return (
    <div className="fiber-view">
      <div className="cable-toolbar">
        <label className="cable-inline">
          Splice point
          <select value={closure.id} onChange={(event) => onClosure(event.target.value)}>
            {(doc.closures ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.label || item.id}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" disabled={readOnly} onClick={add}>
          Add splice point
        </button>
        <button type="button" className="btn" disabled={readOnly} onClick={() => void remove()}>
          Delete splice point
        </button>
      </div>
      <section className="fiber-section" aria-label="Splice point">
        <div className="cable-form fiber-form">
          <FiberText label="Label" value={closure.label} readOnly={readOnly} onCommit={setClosure("label")} />
          <FiberSelect label="Kind" value={closure.kind} choices={CLOSURE_KIND_CHOICES} readOnly={readOnly} onCommit={setClosure("kind")} />
          <FiberText label="Building" value={closure.building} readOnly={readOnly} onCommit={setClosure("building")} />
          <FiberText label="Room" value={closure.room} readOnly={readOnly} onCommit={setClosure("room")} />
          <FiberText
            label="Location"
            value={closure.location}
            placeholder="Pole, manhole, or address"
            readOnly={readOnly}
            onCommit={setClosure("location")}
          />
          <FiberText label="Make and model" value={closure.model} readOnly={readOnly} onCommit={setClosure("model")} />
          <FiberText label="Trays" value={closure.trays} inputMode="numeric" readOnly={readOnly} onCommit={setClosure("trays")} />
          <FiberSelect label="Status" value={closure.status} choices={CLOSURE_STATUS_CHOICES} readOnly={readOnly} onCommit={setClosure("status")} />
          <FiberText label="Notes" value={closure.notes} multiline readOnly={readOnly} onCommit={setClosure("notes")} className="fiber-form-wide" />
        </div>
        <fieldset className="fiber-cables">
          <legend>Fiber cables in this splice point</legend>
          {doc.trunks.length === 0 ? (
            <p className="cable-hint">Add a fiber cable on the Fiber strands tab first.</p>
          ) : (
            <div className="cable-checks fiber-cable-checks">
              {doc.trunks.map((trunk) => {
                const viaEnd = byEnd.has(trunk.id);
                const checked = viaEnd || closure.cables.includes(trunk.id);
                return (
                  <label key={trunk.id} title={viaEnd ? "Its A or Z end names this splice point." : undefined}>
                    <input
                      type="checkbox"
                      disabled={readOnly || viaEnd}
                      checked={checked}
                      onChange={(event) =>
                        onChange(
                          setClosureCables(
                            doc,
                            closure.id,
                            event.target.checked ? [...closure.cables, trunk.id] : closure.cables.filter((item) => item !== trunk.id),
                          ),
                        )
                      }
                    />
                    {trunk.label || trunk.id}
                    <span className="cable-hint">
                      {trunk.strands} strands{viaEnd ? " · by its A or Z end" : ""}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>
      </section>
      <div className="cable-toolbar">
        <button
          type="button"
          className="btn"
          disabled={readOnly || doc.trunks.length === 0}
          onClick={() => {
            const result = addSplice(doc, closure.id);
            onChange(result.doc);
            splicePager.reveal(result.id, undefined, { afterChange: true });
          }}
        >
          Add splice
        </button>
        <button type="button" className="btn" disabled={readOnly || doc.trunks.length === 0} onClick={openStraight}>
          Splice straight through
        </button>
        <button
          type="button"
          className="btn"
          disabled={readOnly || selected.length === 0}
          onClick={() => {
            onChange(deleteSplices(doc, selected));
            setSelected([]);
          }}
        >
          Delete
        </button>
        <span className="cable-hint" role="status">
          {selected.length > 0 ? `${selected.length} of ${splices.length} splices selected` : `${splices.length} ${splices.length === 1 ? "splice" : "splices"}`}
        </span>
      </div>
      {notice ? (
        <p className="cable-note" role="status">
          {notice}
        </p>
      ) : null}
      {splices.length === 0 ? (
        <p className="empty-state">No splices yet. Add a splice, or splice a block of strands straight through.</p>
      ) : (
        <div className="cable-table-scroll" ref={splicePager.attachScroll}>
          <table className="cable-table fiber-table">
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="Select every splice"
                    disabled={readOnly}
                    checked={allSelected}
                    onChange={(event) => setSelected(event.target.checked ? splices.map((splice) => splice.id) : [])}
                  />
                </th>
                <th scope="col">Tray</th>
                <th scope="col">Slot</th>
                <th scope="col">From cable</th>
                <th scope="col">From strand</th>
                <th scope="col">From color</th>
                <th scope="col">To cable</th>
                <th scope="col">To strand</th>
                <th scope="col">To color</th>
                <th scope="col">Type</th>
                <th scope="col">Loss (dB)</th>
                <th scope="col">Date</th>
                <th scope="col">Notes</th>
                <th scope="col">
                  <span className="visually-hidden">Trace</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {splicePager.items.map((splice, index) => {
                const name = `splice ${splicePager.start + index + 1}`;
                const from = trunkById(doc, splice.fromTrunk);
                const to = trunkById(doc, splice.toTrunk);
                const fromColor = from && splice.fromStrand && splice.fromStrand <= from.strands ? strandPosition(from, splice.fromStrand) : null;
                const toColor = to && splice.toStrand && splice.toStrand <= to.strands ? strandPosition(to, splice.toStrand) : null;
                const strand = strandOf(splice);
                return (
                  <tr key={splice.id} {...rowMenu.row(splice.id, `Splice ${splicePager.start + index + 1}`)}>
                    <td>
                      {rowMenu.tools(
                        splice.id,
                        name,
                        <input
                          type="checkbox"
                          aria-label={`Select ${name}`}
                          disabled={readOnly}
                          checked={selected.includes(splice.id)}
                          onChange={(event) =>
                            setSelected((current) =>
                              event.target.checked ? [...current, splice.id] : current.filter((item) => item !== splice.id),
                            )
                          }
                        />,
                      )}
                    </td>
                    <td className="fiber-short">
                      <FiberText label={`Tray for ${name}`} hideLabel value={splice.tray} readOnly={readOnly} onCommit={setSplice(splice.id, "tray")} />
                    </td>
                    <td className="fiber-short">
                      <FiberText label={`Slot for ${name}`} hideLabel value={splice.slot} readOnly={readOnly} onCommit={setSplice(splice.id, "slot")} />
                    </td>
                    <td>
                      <CableChoice
                        label={`From cable for ${name}`}
                        value={splice.fromTrunk}
                        doc={doc}
                        preferred={choices.map((trunk) => trunk.id)}
                        readOnly={readOnly}
                        onCommit={setSplice(splice.id, "fromTrunk")}
                      />
                    </td>
                    <td className="fiber-short">
                      <FiberText
                        label={`From strand for ${name}`}
                        hideLabel
                        inputMode="numeric"
                        value={splice.fromStrand ? String(splice.fromStrand) : ""}
                        readOnly={readOnly}
                        onCommit={setSplice(splice.id, "fromStrand")}
                      />
                    </td>
                    <td>
                      {fromColor ? (
                        <FiberSwatch
                          hex={fromColor.fiberColor.hex}
                          tracer={fromColor.fiberColor.tracer}
                          name={`${fromColor.tubeColor.base} / ${fromColor.fiberColor.base}`}
                        />
                      ) : null}
                    </td>
                    <td>
                      <CableChoice
                        label={`To cable for ${name}`}
                        value={splice.toTrunk}
                        doc={doc}
                        preferred={choices.map((trunk) => trunk.id)}
                        readOnly={readOnly}
                        onCommit={setSplice(splice.id, "toTrunk")}
                      />
                    </td>
                    <td className="fiber-short">
                      <FiberText
                        label={`To strand for ${name}`}
                        hideLabel
                        inputMode="numeric"
                        value={splice.toStrand ? String(splice.toStrand) : ""}
                        readOnly={readOnly}
                        onCommit={setSplice(splice.id, "toStrand")}
                      />
                    </td>
                    <td>
                      {toColor ? (
                        <FiberSwatch
                          hex={toColor.fiberColor.hex}
                          tracer={toColor.fiberColor.tracer}
                          name={`${toColor.tubeColor.base} / ${toColor.fiberColor.base}`}
                        />
                      ) : null}
                    </td>
                    <td>
                      <FiberSelect
                        label={`Type for ${name}`}
                        hideLabel
                        value={splice.type}
                        choices={SPLICE_TYPE_CHOICES}
                        readOnly={readOnly}
                        onCommit={setSplice(splice.id, "type")}
                      />
                    </td>
                    <td className="fiber-short">
                      <FiberText
                        label={`Loss for ${name}`}
                        hideLabel
                        inputMode="decimal"
                        value={splice.loss}
                        readOnly={readOnly}
                        onCommit={setSplice(splice.id, "loss")}
                      />
                    </td>
                    <td>
                      <FiberText label={`Date for ${name}`} hideLabel value={splice.date} placeholder="YYYY-MM-DD" readOnly={readOnly} onCommit={setSplice(splice.id, "date")} />
                    </td>
                    <td>
                      <FiberText label={`Notes for ${name}`} hideLabel multiline value={splice.notes} readOnly={readOnly} onCommit={setSplice(splice.id, "notes")} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={!strand}
                        aria-label={`Trace the strand in ${name}`}
                        onClick={() => setTracing(strand)}
                      >
                        Trace
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PagerBar
        pager={splicePager}
        count={splices.length}
        defaultSize={TABLE_DEFAULT_PAGE_SIZE}
        className="table-pager"
        selectLabel="Splices per page"
        navLabel="Splice pages"
      />
      {trace && tracing ? (
        <div ref={traceRef}>
          <StrandTraceList
            trace={trace}
            title={`Trace of ${trunkById(doc, tracing.trunkId)?.label ?? tracing.trunkId} strand ${tracing.strand}`}
            onClose={() => setTracing(null)}
          />
        </div>
      ) : null}
      <h3 className="fiber-heading">Splice diagram</h3>
      <div
        className="fiber-picture"
        tabIndex={0}
        role="region"
        aria-label={`Splice diagram for ${closure.label || closure.id}`}
        dangerouslySetInnerHTML={{ __html: spliceScreenSvg(doc, closure.id) }}
      />
      <FiberWarnings doc={doc} warnings={warnings} onChange={readOnly ? undefined : onChange} />
      {straightOpen && straight ? (
        <Modal
          title="Splice straight through"
          confirmLabel="Add splices"
          onClose={() => setStraightOpen(false)}
          onConfirm={() => {
            const result = spliceStraightThrough(doc, closure.id, {
              fromTrunk: straight.fromTrunk,
              fromStart: Number(straight.fromStart) || 1,
              toTrunk: straight.toTrunk,
              toStart: Number(straight.toStart) || 1,
              count: Number(straight.count) || 0,
              tray: straight.tray,
              type: straight.type,
            });
            onChange(result.doc);
            setNotice(
              result.skipped > 0
                ? `Added ${result.added} ${result.added === 1 ? "splice" : "splices"}. Skipped ${result.skipped} that ran past a cable or were already spliced here.`
                : `Added ${result.added} ${result.added === 1 ? "splice" : "splices"}.`,
            );
            setStraightOpen(false);
          }}
        >
          <p className="dialog-note">Splices strands one to one, such as strands 1 to 12 of one cable to 13 to 24 of another.</p>
          <div className="cable-form fiber-dialog">
            <label>
              From cable
              <select value={straight.fromTrunk} onChange={(event) => setStraight({ ...straight, fromTrunk: event.target.value })}>
                {doc.trunks.map((trunk) => (
                  <option key={trunk.id} value={trunk.id}>
                    {trunk.label || trunk.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              First strand
              <input inputMode="numeric" value={straight.fromStart} onChange={(event) => setStraight({ ...straight, fromStart: event.target.value })} />
            </label>
            <label>
              To cable
              <select value={straight.toTrunk} onChange={(event) => setStraight({ ...straight, toTrunk: event.target.value })}>
                {doc.trunks.map((trunk) => (
                  <option key={trunk.id} value={trunk.id}>
                    {trunk.label || trunk.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              First strand
              <input inputMode="numeric" value={straight.toStart} onChange={(event) => setStraight({ ...straight, toStart: event.target.value })} />
            </label>
            <label>
              Strands
              <input inputMode="numeric" value={straight.count} onChange={(event) => setStraight({ ...straight, count: event.target.value })} />
            </label>
            <label>
              Tray
              <input value={straight.tray} placeholder="Same as the last splice" onChange={(event) => setStraight({ ...straight, tray: event.target.value })} />
            </label>
            <label>
              Type
              <select value={straight.type} onChange={(event) => setStraight({ ...straight, type: event.target.value })}>
                {SPLICE_TYPE_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {choice}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/** A cable choice. Cables in this splice point come first; any other fiber cable is still on the list. */
function CableChoice({
  label,
  value,
  doc,
  preferred,
  readOnly,
  onCommit,
}: {
  label: string;
  value: string;
  doc: CableMapDocument;
  preferred: string[];
  readOnly: boolean;
  onCommit: (value: string) => void;
}) {
  const first = doc.trunks.filter((trunk) => preferred.includes(trunk.id));
  const rest = doc.trunks.filter((trunk) => !preferred.includes(trunk.id));
  const known = doc.trunks.some((trunk) => trunk.id === value);
  return (
    <select value={value} disabled={readOnly} aria-label={label} onChange={(event) => onCommit(event.target.value)}>
      <option value="">—</option>
      {!known && value ? <option value={value}>{value} (not on this map)</option> : null}
      {first.map((trunk) => (
        <option key={trunk.id} value={trunk.id}>
          {trunk.label || trunk.id}
        </option>
      ))}
      {rest.length > 0 ? (
        <optgroup label="Other fiber cables">
          {rest.map((trunk) => (
            <option key={trunk.id} value={trunk.id}>
              {trunk.label || trunk.id}
            </option>
          ))}
        </optgroup>
      ) : null}
    </select>
  );
}
