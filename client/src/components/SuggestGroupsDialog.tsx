import { useEffect, useMemo, useRef, useState } from "react";
import { applyClusters, suggestClusters } from "../../../server/src/cluster.ts";

type SuggestGroupsDialogProps = {
  source: string;
  onClose: () => void;
  onAccept: (source: string) => void;
};

/** Preview of suggested subgraphs. Accept is the only path that changes the diagram. */
export function SuggestGroupsDialog({ source, onClose, onAccept }: SuggestGroupsDialogProps) {
  const suggestion = useMemo(() => suggestClusters(source), [source]);
  const [checked, setChecked] = useState<string[]>(() => suggestion.proposals.map((proposal) => proposal.id));
  const canAccept = suggestion.flowchart && checked.length > 0;
  const opener = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, []);

  const close = () => {
    onCloseRef.current();
    opener.current?.focus();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[aria-expanded='true']")) return;
      event.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="modal-backdrop" role="presentation" onClick={close}>
      <form
        className="modal wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="suggest-groups-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (!canAccept) return;
          onAccept(applyClusters(source, checked).source);
        }}
      >
        <h3 id="suggest-groups-title">Suggest groups</h3>
        <div className="modal-scroll">
          <p>{suggestion.note}</p>
          {suggestion.proposals.length > 0 ? (
            <ul className="suggest-groups">
              {suggestion.proposals.map((proposal) => (
                <li key={proposal.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={checked.includes(proposal.id)}
                      onChange={(event) => {
                        setChecked((current) =>
                          event.target.checked
                            ? [...current, proposal.id]
                            : current.filter((id) => id !== proposal.id),
                        );
                      }}
                    />
                    {proposal.title}
                    <span className="dialog-note"> {proposal.reason}</span>
                  </label>
                  <p className="dialog-note">{proposal.labels.join(", ")}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!canAccept}>
            Accept
          </button>
        </div>
      </form>
    </div>
  );
}
