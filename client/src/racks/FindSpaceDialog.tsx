import { useId, useMemo, useState } from "react";
import { DocsLink } from "../components/DocsLink";
import { Modal } from "../components/Modal";
import { findRackSpace, gapLabel, gapRoomText, type RackGap, type RackSpaceQuery } from "../../../server/src/racks/freeSpace.ts";
import { rackRows, weightUnit } from "../../../server/src/racks/layout.ts";
import { MAX_RACK_UNITS, type RackElevationDocument } from "../../../server/src/racks/model.ts";
import { plural } from "./finderText";

const DOCS = "/docs/docs/features.md#find-rack-space";

/** Blank is not entered. Null is text that does not read as a number. */
function numberIn(text: string): number | undefined | null {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return /^\d{1,9}(\.\d{1,3})?$/.test(trimmed) ? Number(trimmed) : null;
}

const gapId = (gap: RackGap) => `${gap.rackId}-${gap.bottomSlot}`;

/** Gaps that hold a device, best fit first, with what each rack would have left. */
export function FindSpaceDialog({
  doc,
  readOnly = false,
  onShow,
  onAdd,
  onClose,
}: {
  doc: RackElevationDocument;
  readOnly?: boolean;
  onShow: (gap: RackGap, face: "front" | "rear") => void;
  onAdd: (gap: RackGap, query: RackSpaceQuery) => void;
  onClose: () => void;
}) {
  const id = useId();
  const unit = weightUnit(doc);
  const [height, setHeight] = useState("1");
  const [face, setFace] = useState<"front" | "rear">("front");
  const [fullDepth, setFullDepth] = useState(false);
  const [power, setPower] = useState("");
  const [weight, setWeight] = useState("");
  const [psus, setPsus] = useState("");
  const [place, setPlace] = useState("");
  const [picked, setPicked] = useState("");
  const rows = useMemo(() => rackRows(doc), [doc]);

  const { query, error } = useMemo((): { query: RackSpaceQuery | null; error: string } => {
    const units = numberIn(height);
    if (!units || !Number.isInteger(units) || units > MAX_RACK_UNITS) return { query: null, error: `Enter a height from 1 to ${MAX_RACK_UNITS} rack units.` };
    const numbers = { power: numberIn(power), weight: numberIn(weight), psus: numberIn(psus) };
    if (numbers.power === null) return { query: null, error: "Enter power in watts, such as 350." };
    if (numbers.weight === null) return { query: null, error: `Enter weight in ${unit}, such as 12.5.` };
    if (numbers.psus === null || (numbers.psus !== undefined && !Number.isInteger(numbers.psus))) return { query: null, error: "Enter a whole number of power supplies, such as 2." };
    const [kind, ...name] = place.split(":");
    return {
      query: { height: units, face, fullDepth, power: numbers.power, weight: numbers.weight, psus: numbers.psus, ...(kind ? { [kind]: name.join(":") } : {}) },
      error: "",
    };
  }, [face, fullDepth, height, place, power, psus, unit, weight]);
  const found = useMemo(() => (query ? findRackSpace(doc, query) : null), [doc, query]);
  const gap = found?.gaps.find((item) => gapId(item) === picked) ?? found?.gaps[0];

  if (doc.racks.length === 0) {
    return (
      <Modal title="Find rack space" confirmLabel="Close" showCancel={false} onClose={onClose} onConfirm={onClose}>
        <p className="dialog-note">This rack elevation has no racks yet. Add a rack on the Racks tab first.</p>
      </Modal>
    );
  }
  const show = () => {
    if (gap) onShow(gap, face);
  };
  const field = (label: string, value: string, set: (next: string) => void, focus = false) => (
    <label className="cable-field">
      {label}
      <input data-autofocus={focus || undefined} inputMode="decimal" value={value} placeholder={focus ? undefined : "Optional"} maxLength={12} onChange={(event) => set(event.target.value)} />
    </label>
  );
  return (
    <Modal
      title="Find rack space"
      className="rack-finder"
      confirmLabel={readOnly ? "Show in elevation" : "Add device here"}
      confirmDisabled={!gap}
      confirmDescribedBy={`${id}-status`}
      secondaryAction={!readOnly && gap ? { label: "Show in elevation", onClick: show } : undefined}
      onClose={onClose}
      onConfirm={() => {
        if (readOnly) show();
        else if (gap && query) onAdd(gap, query);
      }}
    >
      <p className="dialog-note">
        Finds units next to each other that are free on every face the device needs. This is what is recorded, not what is in the rack.{" "}
        <DocsLink href={DOCS}>How space is found</DocsLink>
      </p>
      <div className="rack-finder-fields">
        {field("Height (U)", height, setHeight, true)}
        <label className="cable-field">
          Face
          <select value={face} onChange={(event) => setFace(event.target.value as "front" | "rear")}>
            <option value="front">Front</option>
            <option value="rear">Rear</option>
          </select>
        </label>
        <label className="cable-field">
          Row or rack
          <select value={place} onChange={(event) => setPlace(event.target.value)}>
            <option value="">Anywhere</option>
            {rows.map((row) => (
              <optgroup key={row.name} label={row.name}>
                <option value={`row:${row.name}`}>All of {row.name}</option>
                {row.racks
                  .filter((rack) => rack.name.trim())
                  .map((rack) => (
                    <option key={rack.id} value={`rack:${rack.name.trim()}`}>
                      {rack.name.trim()}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        {field("Power (W)", power, setPower)}
        {field(`Weight (${unit})`, weight, setWeight)}
        {field("Power supplies", psus, setPsus)}
      </div>
      <label className="rack-finder-check">
        <input type="checkbox" checked={fullDepth} onChange={(event) => setFullDepth(event.target.checked)} />
        Full depth. It takes the front and the rear.
      </label>
      <p id={`${id}-status`} role="status" className={error ? "info-error" : "rack-finder-status"}>
        {error || (found && found.total > 0 ? `${plural(found.total, "gap")} ${found.total === 1 ? "fits" : "fit"}${found.gaps.length < found.total ? `, the first ${found.gaps.length} listed` : ""}` : "No gap fits.")}
      </p>
      {found && found.gaps.length > 0 ? (
        <ul className="rack-finder-list" aria-label="Gaps that fit">
          {found.gaps.map((item) => (
            <li key={gapId(item)} className="rack-finder-item" data-picked={item === gap || undefined}>
              <label>
                <input type="radio" name={`${id}-gap`} checked={item === gap} onChange={() => setPicked(gapId(item))} />
                <span className="rack-finder-text">
                  <strong>
                    {item.rack} · {gapLabel(item)} · {item.units}U free
                  </strong>
                  {item.row || item.mark ? <span className="rack-finder-detail">{[item.row, item.mark && `${item.mark} rack`].filter(Boolean).join(" · ")}</span> : null}
                  <span className="rack-finder-room">
                    {gapRoomText(item, found.weightUnit).map((text) => (
                      <span key={text}>{text}</span>
                    ))}
                  </span>
                  {item.over.length > 0 ? <span className="rack-finder-over">Over a limit: {item.over.join(", ")}</span> : null}
                  {item.unplaced.length > 0 ? <span className="rack-finder-detail">Position not recorded, so it may be here: {item.unplaced.join(", ")}</span> : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {found && found.leftOut.length > 0 ? <p className="cable-hint rack-finder-note">Left out, Retired or Decommissioning: {found.leftOut.join(", ")}.</p> : null}
    </Modal>
  );
}
