import { useState } from "react";
import type { DeviceDocumentUse } from "../../../server/src/deviceUsage.ts";
import { Modal } from "../components/Modal";
import { KIND_LABELS } from "../lib/valueFindMatches";
import type { UsedDeviceRename } from "./deviceRenames";

function documents(count: number): string {
  return count === 1 ? "1 document" : `${count} documents`;
}

/** Why a document starts unchecked. */
function doubt(item: UsedDeviceRename, doc: DeviceDocumentUse): string {
  if (doc.suggested) return "";
  if (doc.kind === "racks") return "Has its own device with this name";
  if (doc.kind === "runbook" && !item.shared) return "Has an outcome, so it is a finished record";
  return "Does not say which rack";
}

/**
 * Asks what to do when an edit renames a device that other documents use.
 * Each document has a checkbox. One that could mean another device, or that
 * is a finished record, starts unchecked and says why.
 */
export function DeviceRenameDialog({
  renames,
  onUpdate,
  onDocumentOnly,
  onCancel,
}: {
  renames: readonly UsedDeviceRename[];
  /** One set of paths for each rename. */
  onUpdate: (picked: Set<string>[]) => void;
  onDocumentOnly: () => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState(() =>
    renames.map((item) => new Set(item.documents.filter((doc) => doc.suggested).map((doc) => doc.path))),
  );
  const chosen = new Set(picked.flatMap((paths) => [...paths])).size;
  const first = renames[0];
  const toggle = (index: number, path: string, on: boolean) =>
    setPicked((current) =>
      current.map((paths, at) => {
        if (at !== index) return paths;
        const next = new Set(paths);
        if (on) next.add(path);
        else next.delete(path);
        return next;
      }),
    );

  return (
    <Modal
      title={renames.length === 1 && first ? `${first.from} is used in ${documents(first.documents.length)}` : "These devices are used in other documents"}
      confirmLabel={chosen > 0 ? `Rename in ${documents(chosen)}` : "Rename in documents"}
      confirmDisabled={chosen === 0}
      secondaryAction={{ label: "Change only this rack elevation", onClick: onDocumentOnly }}
      className="ipplan-used-dialog device-rename-dialog"
      onClose={onCancel}
      onConfirm={() => onUpdate(picked)}
    >
      <p className="dialog-note">
        This saves the rack elevation, then renames the device in each checked document. A document someone is editing, or one that
        changed since it was read, is skipped and named. Notes, node labels, and hostnames are not changed.
      </p>
      {renames.map((item, index) => (
        <section key={item.deviceId} className="ipplan-used-change" aria-label={`${item.from} to ${item.to}`}>
          <p className="ipplan-used-title">
            <span className="ipplan-mono">{item.from}</span> to <span className="ipplan-mono">{item.to}</span>
            {item.rack ? <span className="cable-path"> Rack {item.rack}</span> : null}
          </p>
          {item.taken !== null ? (
            <p className="device-rename-note">
              {item.taken ? `Rack ${item.taken} already has a device named ${item.to}.` : `This rack elevation already has a device named ${item.to}.`}{" "}
              After the rename, a document that gives only the name could mean either one.
            </p>
          ) : null}
          <ul className="device-rename-list">
            {item.documents.map((doc) => {
              const why = doubt(item, doc);
              return (
                <li key={doc.path}>
                  <label className="device-rename-option">
                    <input type="checkbox" checked={picked[index]?.has(doc.path) ?? false} onChange={(event) => toggle(index, doc.path, event.target.checked)} />
                    <span className="device-rename-text">
                      <span className="device-rename-name">{doc.name.trim() || doc.path}</span>
                      <span className="device-rename-detail">
                        {KIND_LABELS[doc.kind]} · {doc.count === 1 ? "1 place" : `${doc.count} places`}
                        {why ? ` · ${why}` : ""}
                      </span>
                      <span className="cable-path">{doc.path}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Modal>
  );
}
