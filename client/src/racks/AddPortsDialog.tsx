import { useId, useMemo, useState } from "react";
import { Modal } from "../components/Modal";
import { COLUMN_CHOICES } from "../../../server/src/racks/grid.ts";
import type { PortField, RackElevationDocument } from "../../../server/src/racks/model.ts";
import { addDevicePorts, expandPortNames, portNameTaken, roleHasPorts } from "../../../server/src/racks/ports.ts";

const VALUE_FIELDS: { id: PortField; label: string }[] = [
  { id: "type", label: "Type" },
  { id: "speed", label: "Speed" },
  { id: "mode", label: "Mode" },
  { id: "vlan", label: "VLAN" },
  { id: "status", label: "Status" },
];

function plural(count: number): string {
  return `${count} ${count === 1 ? "port" : "ports"}`;
}

/** Fills a device with ports from a pattern such as `Gi1/0/1-48, Te1/1/1-4`. */
export function AddPortsDialog({
  doc,
  deviceId,
  onAdd,
  onClose,
}: {
  doc: RackElevationDocument;
  /** The device chosen when the dialog opens. Blank picks the first device whose role has ports. */
  deviceId: string;
  onAdd: (next: RackElevationDocument, deviceId: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const devices = doc.devices.filter((device) => device.name.trim());
  const [chosen, setChosen] = useState(
    () => (devices.find((device) => device.id === deviceId) ?? devices.find((device) => roleHasPorts(device.role)) ?? devices[0])?.id ?? "",
  );
  const [pattern, setPattern] = useState("");
  const [values, setValues] = useState<Partial<Record<PortField, string>>>({ status: "Active" });
  const device = devices.find((item) => item.id === chosen);
  const parsed = useMemo(() => expandPortNames(pattern), [pattern]);
  const taken = device ? portNameTaken(doc, { rack: device.rack, device: device.name }) : () => false;
  const fresh = parsed.names.filter((name) => !taken(name));
  const skipped = parsed.names.length - fresh.length;
  const ready = Boolean(device) && !parsed.error && fresh.length > 0;

  let note = "Separate names and ranges with commas. For a stack, use Gi[1-2]/0/[1-48].";
  if (parsed.error) note = parsed.error;
  else if (parsed.names.length > 0) {
    const span = fresh.length > 1 ? `${fresh[0]} … ${fresh.at(-1)}` : fresh[0];
    const add = fresh.length > 0 ? `Adds ${plural(fresh.length)}: ${span}.` : "";
    const skip = skipped > 0 ? `Skips ${plural(skipped)} the device already has.` : "";
    note = [add, skip].filter(Boolean).join(" ");
  }

  if (devices.length === 0) {
    return (
      <Modal title="Add ports" confirmLabel="Close" showCancel={false} onClose={onClose} onConfirm={onClose}>
        <p className="dialog-note">Add a device with a name on the Devices tab first. Each port belongs to a device.</p>
      </Modal>
    );
  }
  return (
    <Modal
      title="Add ports"
      className="add-ports-dialog"
      confirmLabel={fresh.length > 0 && !parsed.error ? `Add ${plural(fresh.length)}` : "Add ports"}
      confirmDisabled={!ready}
      confirmDescribedBy={`${id}-note`}
      onClose={onClose}
      onConfirm={() => {
        if (!device || !ready) return;
        const result = addDevicePorts(doc, { rack: device.rack, device: device.name }, fresh, values);
        onAdd(result.document, device.id);
      }}
    >
      <label className="cable-field">
        Device
        <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
          {devices.map((item) => (
            <option key={item.id} value={item.id}>
              {[item.name.trim(), item.rack.trim(), item.role.trim()].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <label className="cable-field">
        Port names
        <input
          data-autofocus
          value={pattern}
          placeholder="Gi1/0/1-48, Te1/1/1-4"
          spellCheck={false}
          aria-describedby={`${id}-note`}
          aria-invalid={parsed.error ? true : undefined}
          onChange={(event) => setPattern(event.target.value)}
        />
      </label>
      <p className="dialog-note" id={`${id}-note`} role="status">
        {note}
      </p>
      <div className="port-value-fields">
        {VALUE_FIELDS.map((field) => (
          <label className="cable-field" key={field.id}>
            {field.label}
            <input
              value={values[field.id] ?? ""}
              list={`${id}-${field.id}`}
              placeholder="Optional"
              onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))}
            />
            <datalist id={`${id}-${field.id}`}>
              {(COLUMN_CHOICES.ports[field.id] ?? []).map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          </label>
        ))}
      </div>
    </Modal>
  );
}
