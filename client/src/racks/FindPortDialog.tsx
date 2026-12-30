import { useId, useMemo, useState } from "react";
import { DocsLink } from "../components/DocsLink";
import { Modal } from "../components/Modal";
import { findFreePorts, freePortNotes, type FoundPort } from "../../../server/src/racks/freePorts.ts";
import { sameName } from "../../../server/src/racks/layout.ts";
import { PORT_POE_CHOICES, type RackElevationDocument } from "../../../server/src/racks/model.ts";
import type { PortUsage } from "../../../server/src/racks/portLinks.ts";
import { plural } from "./finderText";

const DOCS = "/docs/docs/features.md#find-a-free-port";

/** Values in use in one column, case ignored, in reading order. */
function usedValues(values: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const value of values) if (value.trim() && !seen.has(value.trim().toLowerCase())) seen.set(value.trim().toLowerCase(), value.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function details(port: FoundPort): string {
  return [port.type, port.speed, port.poe && !sameName(port.poe, "off") ? port.poe : "", port.vlan && `VLAN ${port.vlan}`, port.description].filter(Boolean).join(" · ");
}

/** Ports nothing recorded uses, by device. Checked ports can be set to Reserved. */
export function FindPortDialog({
  doc,
  usage,
  usageError = "",
  initialDevice = "",
  readOnly = false,
  onReserve,
  onOpen,
  onClose,
}: {
  doc: RackElevationDocument;
  /** The cables and circuits on each port. Null while they are read. */
  usage: PortUsage | null;
  usageError?: string;
  /** A device's row id to start with. Blank starts with any device. */
  initialDevice?: string;
  readOnly?: boolean;
  onReserve: (ids: string[], description: string) => void;
  onOpen: (portId: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [device, setDevice] = useState(() => doc.devices.find((item) => item.id === initialDevice)?.name.trim() ?? "");
  const [rack, setRack] = useState("");
  const [type, setType] = useState("");
  const [speed, setSpeed] = useState("");
  const [poe, setPoe] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const choices = useMemo(
    () => ({
      devices: usedValues(doc.ports.map((port) => port.device)),
      racks: usedValues(doc.ports.map((port) => port.rack)),
      types: usedValues(doc.ports.map((port) => port.type)),
      speeds: usedValues(doc.ports.map((port) => port.speed)),
    }),
    [doc.ports],
  );
  const found = useMemo(() => (usage ? findFreePorts(doc, usage, { device, rack, type, speed, poe }) : null), [device, doc, poe, rack, speed, type, usage]);
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; ports: FoundPort[] }>();
    for (const port of found?.ports ?? []) {
      const key = `${port.rack}\n${port.device}`.toLowerCase();
      const group = map.get(key) ?? { label: [port.device || "No device", port.rack].filter(Boolean).join(" · "), ports: [] };
      group.ports.push(port);
      map.set(key, group);
    }
    return [...map.values()];
  }, [found]);
  // A port a filter hides is not reserved.
  const chosen = (found?.ports ?? []).filter((port) => checked.includes(port.id)).map((port) => port.id);
  const toggle = (portId: string) => setChecked((current) => (current.includes(portId) ? current.filter((item) => item !== portId) : [...current, portId]));

  if (doc.ports.length === 0) {
    return (
      <Modal title="Find a free port" confirmLabel="Close" showCancel={false} onClose={onClose} onConfirm={onClose}>
        <p className="dialog-note">This rack elevation has no ports recorded. Use Add ports on the Ports tab first.</p>
      </Modal>
    );
  }
  const filter = (label: string, value: string, set: (next: string) => void, values: readonly string[], any: string) => (
    <label className="cable-field">
      {label}
      <select value={value} onChange={(event) => set(event.target.value)}>
        <option value="">{any}</option>
        {values.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <Modal
      title="Find a free port"
      className="rack-finder"
      confirmLabel={readOnly ? "Close" : chosen.length > 0 ? `Reserve ${plural(chosen.length, "port")}` : "Reserve"}
      confirmDisabled={!readOnly && chosen.length === 0}
      confirmDescribedBy={`${id}-status`}
      showCancel={!readOnly}
      onClose={onClose}
      onConfirm={() => (readOnly ? onClose() : onReserve(chosen, description))}
      footer={
        readOnly ? null : (
          <label className="cable-field rack-finder-describe">
            Description for the reserved ports
            <input value={description} placeholder="Optional. Leaves what they have when blank." onChange={(event) => setDescription(event.target.value)} />
          </label>
        )
      }
    >
      <p className="dialog-note">
        Lists ports whose status is Free or blank, with no cable and no active circuit recorded on them. This is what is recorded, not what is plugged in.{" "}
        <DocsLink href={DOCS}>How ports are found</DocsLink>
      </p>
      <div className="rack-finder-fields">
        {filter("Device", device, setDevice, choices.devices, "Any device")}
        {filter("Rack", rack, setRack, choices.racks, "Any rack")}
        {filter("Type", type, setType, choices.types, "Any type")}
        {filter("Speed", speed, setSpeed, choices.speeds, "Any speed")}
        {filter("PoE", poe, setPoe, PORT_POE_CHOICES, "Any")}
      </div>
      <p id={`${id}-status`} role="status" className="rack-finder-status">
        {!found
          ? usageError || "Reading the cable maps and circuits…"
          : found.total === 0
            ? "No free port matches."
            : `${plural(found.total, "free port")}${found.ports.length < found.total ? `, the first ${found.ports.length} listed` : ""}`}
      </p>
      {found && usageError ? <p className="info-error">The cable maps and circuits could not be read again, so these results may be out of date. {usageError}</p> : null}
      {groups.map((group, index) => (
        <section key={group.label} className="rack-finder-group" aria-labelledby={`${id}-group-${index}`}>
          <h3 id={`${id}-group-${index}`}>
            {group.label} <span className="rack-finder-count">{group.ports.length} free</span>
          </h3>
          <ul className="rack-finder-list">
            {group.ports.map((port) => (
              <li key={port.id} className="rack-finder-item">
                <label>
                  {readOnly ? null : <input type="checkbox" checked={checked.includes(port.id)} onChange={() => toggle(port.id)} />}
                  <span className="rack-finder-text">
                    <strong>{port.name}</strong>
                    {details(port) ? <span className="rack-finder-detail">{details(port)}</span> : null}
                  </span>
                </label>
                <button type="button" className="btn btn-ghost" aria-label={`Open ${port.device} ${port.name}`} onClick={() => onOpen(port.id)}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {found && found.checks.length > 0 ? (
        <section className="rack-finder-group" aria-labelledby={`${id}-checks`}>
          <h3 id={`${id}-checks`}>Check these</h3>
          <p className="cable-hint">Marked Free, but a cable or circuit is recorded on them.</p>
          <ul className="rack-finder-list">
            {found.checks.map((port) => (
              <li key={port.id} className="rack-finder-item" data-check>
                <span className="rack-finder-text">
                  <strong>
                    {port.device} {port.name}
                  </strong>
                  <span className="rack-finder-detail">
                    {port.link.where} in {port.link.name}
                  </span>
                </span>
                <button type="button" className="btn btn-ghost" aria-label={`Open ${port.device} ${port.name}`} onClick={() => onOpen(port.id)}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {found ? freePortNotes(found).map((note) => (
        <p key={note} className="cable-hint rack-finder-note">
          {note}
        </p>
      )) : null}
    </Modal>
  );
}
