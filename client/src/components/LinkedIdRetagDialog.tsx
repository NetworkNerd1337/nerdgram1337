import type { LinkedIdKind } from "../../../server/src/linkedIdUsage.ts";
import { LINKED_ID_WORDS, type UsedIdChange } from "../lib/linkedIdChanges";
import { Modal } from "./Modal";

function diagrams(count: number): string {
  return count === 1 ? "1 diagram" : `${count} diagrams`;
}

/**
 * Asks what to do when an edit changes a Cable ID or circuit ID that diagrams
 * use. The same choices as the IP plan: update the diagrams, or change only
 * this document.
 */
export function LinkedIdRetagDialog({
  kind,
  changes,
  onUpdate,
  onDocumentOnly,
  onCancel,
}: {
  kind: LinkedIdKind;
  changes: readonly UsedIdChange[];
  onUpdate: () => void;
  onDocumentOnly: () => void;
  onCancel: () => void;
}) {
  const words = LINKED_ID_WORDS[kind];
  const first = changes[0];
  return (
    <Modal
      title={changes.length === 1 && first ? `${first.retag.from} is used in ${diagrams(first.paths.length)}` : `These ${words.ids} are used in diagrams`}
      confirmLabel="Update diagrams"
      secondaryAction={{ label: "Change only this document", onClick: onDocumentOnly }}
      className="ipplan-used-dialog"
      onClose={onCancel}
      onConfirm={onUpdate}
    >
      <p className="dialog-note">
        Update diagrams saves the {words.document}, then changes the <code>{words.tag}</code> tags in these diagrams. A diagram someone is
        editing, or one that changed since it was read, is skipped and named. Change only this document leaves the diagrams as they are.
      </p>
      {changes.map((change) => (
        <div key={change.retag.from} className="ipplan-used-change">
          <p className="ipplan-used-title">
            <span className="ipplan-mono">{change.retag.from}</span> to <span className="ipplan-mono">{change.retag.to}</span>, used in{" "}
            {diagrams(change.paths.length)}
          </p>
          <ul className="ipplan-overlap-list">
            {change.paths.map((item) => (
              <li key={item} className="cable-path">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Modal>
  );
}
