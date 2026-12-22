import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { useOpenHref } from "../hooks/useOpenHref";
import { useRowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import { FIBER_STRANDS_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, useRowPager } from "../components/SectionPager";
import { confirmChoice } from "../lib/confirmChoice";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import {
  CABLE_TYPE_CHOICES,
  FIBER_JACKET_CHOICES,
  FIBER_TYPE_CHOICES,
  STRAND_STATUS_CHOICES,
  addFiberCable,
  bulkStrandEdit,
  deleteFiberCable,
  setStrandField,
  strandRows,
  strandsPerTube,
  traceStrand,
  trunkById,
  unitName,
  updateTrunkField,
  validateFiber,
  type StrandField,
  type StrandHop,
  type StrandTrace,
} from "../../../server/src/cableMap/fiber.ts";
import { FiberSelect, FiberSwatch, FiberText } from "./FiberField";
import type { CircuitDirectory } from "../hooks/useCircuitDirectory";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import { circuitKey, unknownStrandCircuits } from "../../../server/src/strandCircuits.ts";
import { activeFiberCable, strandsScreenSvg } from "./fiberScreen";

type NewCable = {
  label: string;
  strands: string;
  perTube: string;
  media: string;
  cableType: string;
  jacket: string;
  length: string;
  aEnd: string;
  zEnd: string;
  scheduleRows: boolean;
};

const strandKey = (row: { strand: number }) => String(row.strand);

/** The strand rows of a fiber cable. None when the cable is gone. */
function strandsOf(doc: CableMapDocument, cableId: string): ReturnType<typeof strandRows> {
  return trunkById(doc, cableId) ? strandRows(doc, cableId) : [];
}

const BLANK_CABLE: NewCable = {
  label: "",
  strands: "24",
  perTube: "12",
  media: "OS2",
  cableType: "loose tube",
  jacket: "OSP",
  length: "",
  aEnd: "",
  zEnd: "",
  scheduleRows: false,
};

/**
 * Fiber strands: choose a fiber cable to see its tubes and strands in TIA-598
 * colors, edit the cable, and set each strand's status and assignment.
 */
export function FiberStrandsView({
  doc,
  readOnly,
  onChange,
  cableId,
  onCable,
  onImpact,
  circuits = null,
}: {
  doc: CableMapDocument;
  readOnly: boolean;
  onChange: (next: CableMapDocument) => void;
  cableId: string;
  onCable: (id: string) => void;
  /** Open the Impact view on the chosen fiber cable. Left out when the map has no file yet. */
  onImpact?: (trunkId: string) => void;
  /** Circuit IDs in the library's circuit inventories. Null while unread. With no inventory, nothing is checked. */
  circuits?: CircuitDirectory | null;
}) {
  const id = activeFiberCable(doc, cableId);
  const trunk = trunkById(doc, id);
  const listId = useId();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<NewCable>(BLANK_CABLE);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState<Partial<Record<StrandField, string>>>({});
  const [tracing, setTracing] = useState(0);
  const traceRef = useRef<HTMLDivElement>(null);

  // A different cable starts with nothing selected and no trace open.
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setSelected([]);
    setTracing(0);
  }

  useEffect(() => {
    if (tracing) traceRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [tracing]);

  const strandList = strandsOf(doc, id);
  const strandPager = useRowPager(strandList, strandKey, { storageKey: FIBER_STRANDS_PAGE_KEY, resetKey: id });

  const openHref = useOpenHref();
  const openBulkEdit = () => {
    setBulk({});
    setBulkOpen(true);
  };
  const toggleTrace = (strand: number) => setTracing(tracing === strand ? 0 : strand);
  const rowMenu = useRowMenu({
    rows: strandList.map((row) => ({ id: strandKey(row) })),
    selected: selected.map(String),
    plural: "strands",
    build: (ids, key) => {
      const row = strandList.find((item) => strandKey(item) === key);
      if (!row) return [];
      const one = ids.length === 1;
      const home = one ? circuits?.ids.get(circuitKey(row.record.circuit)) : undefined;
      return rowActionItems({
        count: ids.length,
        bulkEdit: readOnly ? undefined : openBulkEdit,
        open: [
          one && { label: tracing === row.strand ? "Close trace" : "Trace", onSelect: () => toggleTrace(row.strand) },
          home && { label: "Open in circuit inventory", onSelect: () => openHref(circuitInventoryEditHref(home.path)) },
        ],
      });
    },
  });

  const openAdd = () => {
    setDraft({ ...BLANK_CABLE, label: `FDR-${doc.trunks.length + 1}` });
    setAdding(true);
  };

  const addCable = () => {
    const result = addFiberCable(doc, {
      label: draft.label,
      strands: Number(draft.strands) || 12,
      strandsPerTube: Number(draft.perTube) || 12,
      media: draft.media,
      cableType: draft.cableType,
      jacket: draft.jacket,
      length: draft.length,
      aEnd: draft.aEnd,
      zEnd: draft.zEnd,
      scheduleRows: draft.scheduleRows,
    });
    onChange(result.doc);
    onCable(result.id);
    setAdding(false);
  };

  const removeCable = async () => {
    if (!trunk) return;
    const ok = await confirmChoice({
      title: "Delete fiber cable",
      message: `Delete ${trunk.label || trunk.id} with its strand details and splices? Schedule rows that name it stay.`,
      confirmLabel: "Delete fiber cable",
      danger: true,
    });
    if (!ok) return;
    const next = deleteFiberCable(doc, trunk.id);
    onChange(next);
    onCable(next.trunks[0]?.id ?? "");
  };

  const checkCircuits = circuits != null && circuits.inventories > 0;
  const warnings = [
    ...validateFiber(doc).map((warning) => warning.message),
    ...(checkCircuits ? unknownStrandCircuits(doc, circuits.ids) : []).map(
      (item) => `Strand ${item.strand} of ${item.trunk} carries ${item.circuit}, which is not in any circuit inventory.`,
    ),
  ];
  const addDialog = adding ? (
    <Modal title="Add fiber cable" confirmLabel="Add fiber cable" onClose={() => setAdding(false)} onConfirm={addCable}>
      <div className="cable-form fiber-dialog">
        <label>
          Label
          <input value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
        </label>
        <label>
          Strands
          <input inputMode="numeric" value={draft.strands} onChange={(event) => setDraft({ ...draft, strands: event.target.value })} />
        </label>
        <label>
          Strands per tube
          <input inputMode="numeric" value={draft.perTube} onChange={(event) => setDraft({ ...draft, perTube: event.target.value })} />
        </label>
        <label>
          Fiber type
          <select value={draft.media} onChange={(event) => setDraft({ ...draft, media: event.target.value })}>
            {FIBER_TYPE_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </label>
        <label>
          Construction
          <select value={draft.cableType} onChange={(event) => setDraft({ ...draft, cableType: event.target.value })}>
            {CABLE_TYPE_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </label>
        <label>
          Jacket
          <select value={draft.jacket} onChange={(event) => setDraft({ ...draft, jacket: event.target.value })}>
            {FIBER_JACKET_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </label>
        <label>
          Length
          <input value={draft.length} placeholder="1.2 km" onChange={(event) => setDraft({ ...draft, length: event.target.value })} />
        </label>
        <label>
          A end
          <input value={draft.aEnd} placeholder="Panel or splice point" onChange={(event) => setDraft({ ...draft, aEnd: event.target.value })} />
        </label>
        <label>
          Z end
          <input value={draft.zEnd} placeholder="Panel or splice point" onChange={(event) => setDraft({ ...draft, zEnd: event.target.value })} />
        </label>
        <label className="fiber-check">
          <input
            type="checkbox"
            checked={draft.scheduleRows}
            onChange={(event) => setDraft({ ...draft, scheduleRows: event.target.checked })}
          />
          Add a schedule row for each strand
        </label>
      </div>
    </Modal>
  ) : null;

  if (!trunk) {
    return (
      <div className="fiber-view">
        <p className="empty-state">
          No fiber cables yet. Add a fiber cable here, or add a fiber trunk from the cable schedule.
        </p>
        <div className="cable-toolbar">
          <button type="button" className="btn btn-primary" disabled={readOnly} onClick={openAdd}>
            Add fiber cable
          </button>
        </div>
        {addDialog}
      </div>
    );
  }

  const rows = strandList;
  const unit = unitName(trunk);
  const trace = tracing ? traceStrand(doc, trunk.id, tracing) : null;
  const setTrunk = (field: Parameters<typeof updateTrunkField>[2]) => (value: string) => onChange(updateTrunkField(doc, trunk.id, field, value));
  const setStrand = (strand: number, field: StrandField) => (value: string) => onChange(setStrandField(doc, trunk.id, strand, field, value));
  const allSelected = selected.length === rows.length && rows.length > 0;

  return (
    <div className="fiber-view">
      <div className="cable-toolbar">
        <label className="cable-inline">
          Fiber cable
          <select value={trunk.id} onChange={(event) => onCable(event.target.value)}>
            {doc.trunks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label || item.id} ({item.strands})
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" disabled={readOnly} onClick={openAdd}>
          Add fiber cable
        </button>
        <button type="button" className="btn" disabled={readOnly} onClick={() => void removeCable()}>
          Delete fiber cable
        </button>
        {onImpact ? (
          <button type="button" className="btn" onClick={() => onImpact(trunk.id)}>
            Impact
          </button>
        ) : null}
      </div>
      <section className="fiber-section" aria-label="Fiber cable">
        <div className="cable-form fiber-form">
          <FiberText label="Label" value={trunk.label} readOnly={readOnly} onCommit={setTrunk("label")} />
          <FiberText label="Fiber type" value={trunk.media} readOnly={readOnly} list={`${listId}-fiber`} onCommit={setTrunk("media")} />
          <FiberText label="Connector" value={trunk.connector} readOnly={readOnly} onCommit={setTrunk("connector")} />
          <FiberText label="Strands" value={String(trunk.strands)} inputMode="numeric" readOnly={readOnly} onCommit={setTrunk("strands")} />
          <FiberText
            label="Strands per tube"
            value={String(strandsPerTube(trunk))}
            inputMode="numeric"
            readOnly={readOnly}
            onCommit={setTrunk("strandsPerTube")}
          />
          <FiberSelect label="Construction" value={trunk.cableType ?? ""} choices={CABLE_TYPE_CHOICES} readOnly={readOnly} onCommit={setTrunk("cableType")} />
          <FiberSelect label="Jacket" value={trunk.jacket ?? ""} choices={FIBER_JACKET_CHOICES} readOnly={readOnly} onCommit={setTrunk("jacket")} />
          <FiberText label="Length" value={trunk.length ?? ""} readOnly={readOnly} onCommit={setTrunk("length")} />
          <FiberText label="A end" value={trunk.sourcePanel} readOnly={readOnly} onCommit={setTrunk("sourcePanel")} />
          <FiberText label="Z end" value={trunk.destinationPanel} readOnly={readOnly} onCommit={setTrunk("destinationPanel")} />
          <FiberText label="Notes" value={trunk.notes ?? ""} multiline readOnly={readOnly} onCommit={setTrunk("notes")} className="fiber-form-wide" />
        </div>
        {circuits ? (
          <datalist id={`${listId}-circuits`}>
            {circuits.list.map((choice) => (
              <option key={choice} value={choice} />
            ))}
          </datalist>
        ) : null}
        <datalist id={`${listId}-fiber`}>
          {FIBER_TYPE_CHOICES.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
      </section>
      <div
        className="fiber-picture"
        tabIndex={0}
        role="region"
        aria-label={`Tubes and strands of ${trunk.label || trunk.id}`}
        dangerouslySetInnerHTML={{ __html: strandsScreenSvg(doc, trunk.id) }}
      />
      <div className="cable-toolbar">
        <button
          type="button"
          className="btn"
          disabled={readOnly || selected.length === 0}
          onClick={openBulkEdit}
        >
          Bulk edit
        </button>
        <button type="button" className="btn" disabled={selected.length === 0} onClick={() => setSelected([])}>
          Clear selection
        </button>
        <span className="cable-hint" role="status">
          {selected.length > 0 ? `${selected.length} of ${rows.length} strands selected` : `${rows.length} strands`}
        </span>
      </div>
      <div className="cable-table-scroll" ref={strandPager.attachScroll}>
        <table className="cable-table fiber-table">
          <thead>
            <tr>
              <th scope="col">
                <input
                  type="checkbox"
                  aria-label="Select every strand"
                  disabled={readOnly}
                  checked={allSelected}
                  onChange={(event) => setSelected(event.target.checked ? rows.map((row) => row.strand) : [])}
                />
              </th>
              <th scope="col">Strand</th>
              <th scope="col">{unit}</th>
              <th scope="col">Fiber</th>
              <th scope="col">Status</th>
              <th scope="col">Circuit</th>
              <th scope="col">Service</th>
              <th scope="col">A end</th>
              <th scope="col">Z end</th>
              <th scope="col">Wavelength</th>
              <th scope="col">Loss (dB)</th>
              <th scope="col">Patched as</th>
              <th scope="col">Spliced at</th>
              <th scope="col">Notes</th>
              <th scope="col">
                <span className="visually-hidden">Trace</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {strandPager.items.map((row) => {
              const name = `strand ${row.strand}`;
              return (
                <tr key={row.strand} data-status={row.record.status || undefined} className={tracing === row.strand ? "is-traced" : undefined} {...rowMenu.row(strandKey(row), `Strand ${row.strand}`)}>
                  <td>
                    {rowMenu.tools(
                      strandKey(row),
                      name,
                      <input
                        type="checkbox"
                        aria-label={`Select ${name}`}
                        disabled={readOnly}
                        checked={selected.includes(row.strand)}
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked ? [...current, row.strand] : current.filter((item) => item !== row.strand),
                          )
                        }
                      />,
                    )}
                  </td>
                  <th scope="row" className="fiber-number">
                    {row.strand}
                  </th>
                  <td>
                    <FiberSwatch hex={row.position.tubeColor.hex} tracer={row.position.tubeColor.tracer} name={`${row.position.tube} ${row.position.tubeColor.name}`} />
                  </td>
                  <td>
                    <FiberSwatch hex={row.position.fiberColor.hex} tracer={row.position.fiberColor.tracer} name={row.position.fiberColor.name} />
                  </td>
                  <td>
                    <FiberSelect
                      label={`Status for ${name}`}
                      hideLabel
                      value={row.record.status}
                      choices={STRAND_STATUS_CHOICES}
                      readOnly={readOnly}
                      onCommit={setStrand(row.strand, "status")}
                    />
                  </td>
                  {(["circuit", "service", "aEnd", "zEnd", "wavelength", "loss"] as const).map((field) => {
                    const home = field === "circuit" ? circuits?.ids.get(circuitKey(row.record.circuit)) : undefined;
                    return (
                      <td key={field} className={home ? "fiber-circuit-cell" : undefined}>
                        <FiberText
                          label={`${STRAND_LABELS[field]} for ${name}`}
                          hideLabel
                          value={row.record[field]}
                          inputMode={field === "loss" ? "decimal" : undefined}
                          list={field === "circuit" && circuits ? `${listId}-circuits` : undefined}
                          readOnly={readOnly}
                          onCommit={setStrand(row.strand, field)}
                        />
                        {home ? (
                          <Link
                            className="fiber-circuit-open"
                            to={circuitInventoryEditHref(home.path)}
                            title={`Open ${home.id} in ${home.path}`}
                            aria-label={`Open ${home.id} in circuit inventory`}
                          >
                            Open in circuit inventory
                          </Link>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="fiber-derived">{row.patches.join(", ")}</td>
                  <td className="fiber-derived">{row.splicedAt.join(", ")}</td>
                  <td>
                    <FiberText
                      label={`Notes for ${name}`}
                      hideLabel
                      multiline
                      value={row.record.notes}
                      readOnly={readOnly}
                      onCommit={setStrand(row.strand, "notes")}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-pressed={tracing === row.strand}
                      aria-label={`Trace ${name}`}
                      onClick={() => toggleTrace(row.strand)}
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
      <PagerBar
        pager={strandPager}
        count={rows.length}
        defaultSize={TABLE_DEFAULT_PAGE_SIZE}
        className="table-pager"
        selectLabel="Strands per page"
        navLabel="Strand pages"
      />
      {trace ? (
        <div ref={traceRef}>
          <StrandTraceList trace={trace} title={`Trace of ${trunk.label || trunk.id} strand ${tracing}`} onClose={() => setTracing(0)} />
        </div>
      ) : null}
      <FiberWarnings warnings={warnings} />
      {addDialog}
      {bulkOpen ? (
        <Modal
          title="Bulk edit"
          confirmLabel="Apply"
          onClose={() => setBulkOpen(false)}
          onConfirm={() => {
            onChange(bulkStrandEdit(doc, trunk.id, selected, bulk));
            setBulkOpen(false);
          }}
        >
          <p className="dialog-note">
            Changes {selected.length} selected {selected.length === 1 ? "strand" : "strands"}. A blank field keeps what each strand has.
          </p>
          <label className="cable-field">
            Status
            <select value={bulk.status ?? ""} onChange={(event) => setBulk({ ...bulk, status: event.target.value })}>
              <option value="">Keep</option>
              {STRAND_STATUS_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {choice}
                </option>
              ))}
            </select>
          </label>
          {(["circuit", "service", "wavelength"] as const).map((field) => (
            <label className="cable-field" key={field}>
              {STRAND_LABELS[field]}
              <input
                value={bulk[field] ?? ""}
                list={field === "circuit" && circuits ? `${listId}-circuits` : undefined}
                placeholder="Leave blank to keep"
                onChange={(event) => setBulk({ ...bulk, [field]: event.target.value })}
              />
            </label>
          ))}
        </Modal>
      ) : null}
    </div>
  );
}

const STRAND_LABELS: Record<StrandField, string> = {
  status: "Status",
  circuit: "Circuit",
  service: "Service",
  aEnd: "A end",
  zEnd: "Z end",
  wavelength: "Wavelength",
  loss: "Loss (dB)",
  notes: "Notes",
};

export function FiberWarnings({ warnings }: { warnings: readonly string[] }) {
  return (
    <div role="status" aria-live="polite">
      {warnings.length > 0 ? (
        <div className="cable-warnings">
          {warnings.slice(0, 40).map((warning, index) => (
            <p key={`${index}-${warning}`}>{warning}</p>
          ))}
          {warnings.length > 40 ? <p>{warnings.length - 40} more.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function hopKey(hop: StrandHop, index: number): string {
  return `${index}-${hop.kind}`;
}

/** A strand's path, A end to Z end, with each cable, strand colors, and splice. */
export function StrandTraceList({ trace, title, onClose }: { trace: StrandTrace; title: string; onClose?: () => void }) {
  const loss =
    trace.totalLoss === null
      ? trace.splices > 0
        ? "No splice on this path has a loss yet."
        : ""
      : `Splice loss ${trace.totalLoss} dB${trace.lossCount < trace.splices ? ` (${trace.lossCount} of ${trace.splices} splices have a loss)` : ""}.`;
  return (
    <section className="fiber-trace" aria-label={title}>
      <div className="fiber-trace-head">
        <h3>{title}</h3>
        {onClose ? (
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close trace
          </button>
        ) : null}
      </div>
      <p className="cable-hint">
        {trace.splices === 1 ? "1 splice" : `${trace.splices} splices`}
        {loss ? ` · ${loss}` : ""}
      </p>
      {trace.warning ? (
        <p className="cable-note" role="status">
          {trace.warning}
        </p>
      ) : null}
      <ol className="cable-trace-list">
        {trace.hops.map((hop, index) => (
          <li key={hopKey(hop, index)} data-hop={hop.kind}>
            {hop.kind === "end" ? (
              <>
                <span>{hop.side} end</span>
                <strong>{hop.place}</strong>
                {hop.detail ? <em>{hop.detail}</em> : null}
              </>
            ) : hop.kind === "splice" ? (
              <>
                <span>Splice</span>
                <strong>{hop.place}</strong>
                <em>{[hop.detail, hop.type, hop.loss ? `${hop.loss} dB` : ""].filter(Boolean).join(" · ")}</em>
              </>
            ) : (
              <>
                <span>Strand</span>
                <strong>
                  {hop.cable} strand {hop.strand}
                </strong>
                <FiberSwatch hex={hop.tube.hex} tracer={hop.tube.tracer} name={`Tube ${hop.tube.name}`} />
                <FiberSwatch hex={hop.fiber.hex} tracer={hop.fiber.tracer} name={`Fiber ${hop.fiber.name}`} />
                {[hop.status, hop.circuit].filter(Boolean).length > 0 ? <em>{[hop.status, hop.circuit].filter(Boolean).join(" · ")}</em> : null}
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
