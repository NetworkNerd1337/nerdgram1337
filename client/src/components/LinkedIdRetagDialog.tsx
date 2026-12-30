import { useState } from "react";
import type { UsedChange, UsedDocument } from "../lib/linkedIdChanges";
import { KIND_LABELS } from "../lib/valueFindMatches";
import { Modal } from "./Modal";

function documents(count: number): string {
  return count === 1 ? "1 document" : `${count} documents`;
}

/** What the update rewrites in each kind of document the dialog lists. */
const REWRITES: Record<UsedDocument["kind"], string> = {
  diagram: "tags in diagrams",
  cablemap: "the Circuit of cable runs and fiber strands",
  racks: "the VLAN and tagged VLANs of ports",
};

/**
 * Asks what to do when an edit changes an ID that other documents use: a
 * Cable ID, a circuit ID, a VLAN ID, or a prefix. Each document has a
 * checkbox, as when a rack device is renamed. One that could mean another
 * document's ID starts unchecked and says why.
 */
export function LinkedIdRetagDialog({
  document,
  changes,
  onUpdate,
  onDocumentOnly,
  onCancel,
}: {
  /** The document being edited, such as `cable map`. */
  document: string;
  changes: readonly UsedChange<unknown>[];
  /** One set of paths for each change. */
  onUpdate: (picked: Set<string>[]) => void;
  onDocumentOnly: () => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState(() =>
    changes.map((change) => new Set(change.documents.filter((doc) => !doc.why).map((doc) => doc.path))),
  );
  const chosen = new Set(picked.flatMap((paths) => [...paths])).size;
  const first = changes[0];
  const kinds = new Set(changes.flatMap((change) => change.documents.map((doc) => doc.kind)));
  const rewrites = (["diagram", "cablemap", "racks"] as const).filter((kind) => kinds.has(kind)).map((kind) => REWRITES[kind]);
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
      title={changes.length === 1 && first ? `${first.from} is used in ${documents(first.documents.length)}` : "These values are used in other documents"}
      confirmLabel={chosen > 0 ? `Update ${documents(chosen)}` : "Update documents"}
      confirmDisabled={chosen === 0}
      secondaryAction={{ label: `Change only this ${document}`, onClick: onDocumentOnly }}
      className="ipplan-used-dialog device-rename-dialog"
      onClose={onCancel}
      onConfirm={() => onUpdate(picked)}
    >
      <p className="dialog-note">
        This saves the {document}, then changes {rewrites.join(" and ")} in each checked document. A document someone is editing, or one
        that changed since it was read, is skipped and named.
      </p>
      {changes.map((change, index) => (
        <section key={`${change.from}:${index}`} className="ipplan-used-change" aria-label={`${change.from} to ${change.to}`}>
          <p className="ipplan-used-title">
            <span className="ipplan-mono">{change.from}</span> to <span className="ipplan-mono">{change.to}</span>
          </p>
          <ul className="device-rename-list">
            {change.documents.map((doc) => (
              <li key={doc.path}>
                <label className="device-rename-option">
                  <input type="checkbox" checked={picked[index]?.has(doc.path) ?? false} onChange={(event) => toggle(index, doc.path, event.target.checked)} />
                  <span className="device-rename-text">
                    <span className="device-rename-name">{doc.name.trim() || doc.path}</span>
                    <span className="device-rename-detail">{[KIND_LABELS[doc.kind], doc.detail, doc.why].filter(Boolean).join(" · ")}</span>
                    <span className="cable-path">{doc.path}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}
