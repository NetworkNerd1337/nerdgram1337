import { useEffect, useId, useRef } from "react";
import type { SplitPlan } from "../../../server/src/diagramSplit.ts";
import { useCloseOnEscape } from "./useCloseOnEscape";

type SplitPlanDialogProps = {
  plan: SplitPlan;
  childName: string;
  acceptProposal: boolean;
  busy?: boolean;
  onChildName: (value: string) => void;
  onAcceptProposal: (value: boolean) => void;
  onClose: () => void;
  onKeepOne: () => void;
  onConfirm: () => void;
};

/** Dry-run for a generate split. Nothing is written until the primary button is used. */
export function SplitPlanDialog({
  plan,
  childName,
  acceptProposal,
  busy = false,
  onChildName,
  onAcceptProposal,
  onClose,
  onKeepOne,
  onConfirm,
}: SplitPlanDialogProps) {
  const titleId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const proposed = plan.mode === "proposed";
  const blocked = plan.problems.length > 0 || (proposed && !acceptProposal);
  useCloseOnEscape(() => {
    if (!busy) onClose();
  });
  useEffect(() => {
    const button = blocked ? cancelRef.current : confirmRef.current;
    button?.focus();
  }, [blocked]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={() => { if (!busy) onClose(); }}>
      <form
        className="modal wide split-plan-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || blocked) return;
          onConfirm();
        }}
      >
        <h3 id={titleId}>Split into linked diagrams?</h3>
        <div className="modal-scroll">
          <p>{plan.note}</p>
          {proposed ? (
            <label className="split-plan-choice">
              <input
                type="checkbox"
                checked={acceptProposal}
                onChange={(event) => onAcceptProposal(event.target.checked)}
              />
              Use this split
            </label>
          ) : null}
          {proposed ? (
            <label>
              Child diagram name
              <input
                aria-label="Child diagram name"
                value={childName}
                onChange={(event) => onChildName(event.target.value)}
              />
            </label>
          ) : null}
          <h4>Files</h4>
          <ul className="split-plan-list">
            {plan.files.map((file) => (
              <li key={file.path}>
                <code>{file.path}</code>
                <span>{file.role === "overview" ? "Overview" : "Child"}: {file.nodes.join(", ")}</span>
              </li>
            ))}
          </ul>
          <h4>Links</h4>
          {plan.links.length === 0 ? <p className="dialog-note">No click links in this plan.</p> : null}
          <ul className="split-plan-list">
            {plan.links.map((link) => (
              <li key={`${link.from}:${link.nodeId}:${link.target}`}>
                {link.label.includes("already in this library") ? (
                  link.label
                ) : (
                  <>
                    {link.nodeLabel} in <code>{link.from}</code> opens <code>{link.target}</code>
                  </>
                )}
              </li>
            ))}
          </ul>
          {plan.problems.length > 0 ? (
            <>
              <h4>Fix these before creating the files</h4>
              <ul className="split-plan-problems">
                {plan.problems.map((problem) => (
                  <li key={`${problem.device ?? ""}:${problem.message}`}>
                    <p>{problem.message}</p>
                    <p>{problem.fix}</p>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {proposed ? (
            <button type="button" className="btn btn-ghost" onClick={onKeepOne} disabled={busy}>
              Keep one diagram
            </button>
          ) : null}
          <button ref={confirmRef} type="submit" className="btn btn-primary" disabled={busy || blocked}>
            {busy ? "Creating…" : "Create these diagrams"}
          </button>
        </div>
      </form>
    </div>
  );
}
