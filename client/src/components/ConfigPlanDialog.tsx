import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { api, type IpPlanListItem } from "../api";
import { movePlanFocus, orderPlansForDiagram, planMatchesQuery } from "../lib/ipPlanLink";
import { IPPLAN_NEW_HREF } from "../lib/ipPlanPaths";
import { DialogHeader } from "./DialogHeader";
import { DocsLink } from "./DocsLink";
import { PlanOption } from "./IpPlanLinkDialog";
import { useCloseOnEscape } from "./useCloseOnEscape";

const DOCS = "/docs/docs/features.md#check-against-an-ip-plan";

/**
 * Choose the IP and VLAN plan the Config explorer checks a configuration
 * against. The same plan list as Add from IP plan. Nothing is linked or saved.
 */
export function ConfigPlanDialog({
  current,
  onClose,
  onChoose,
}: {
  /** The plan checked now, listed first and chosen. */
  current: string;
  onClose: () => void;
  onChoose: (path: string) => void;
}) {
  const titleId = useId();
  useCloseOnEscape(onClose);
  const [plans, setPlans] = useState<IpPlanListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(current || null);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    void api
      .listIpPlans()
      .then((result) => {
        if (!cancelled) setPlans(result.plans);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPlans([]);
          setError(err instanceof Error ? err.message : "Could not list IP and VLAN plans.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const ordered = useMemo(() => orderPlansForDiagram(plans ?? [], current ? [current] : []), [current, plans]);
  const shown = [...ordered.linked, ...ordered.other].filter((plan) => planMatchesQuery(plan, query));
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const path = movePlanFocus(event);
    if (path) setChosen(path);
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal wide ipplan-link-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen) onChoose(chosen);
        }}
      >
        <DialogHeader title="Check against IP plan" titleId={titleId} onClose={onClose} />
        <div className="modal-scroll">
          <p className="dialog-note">
            Pick the IP and VLAN plan to compare with this configuration. The plan is only read, and the configuration stays in this browser.{" "}
            <DocsLink href={DOCS}>Learn about the check</DocsLink>
          </p>
          <label>
            Find a plan
            <input
              value={query}
              aria-label="Find a plan"
              placeholder="Name, folder, site, VLAN or subnet name"
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {error ? <p className="info-error" role="alert">{error}</p> : null}
          {plans == null ? <p className="dialog-note">Loading plans…</p> : null}
          {plans != null && plans.length === 0 && !error ? (
            <p className="dialog-note ipplan-link-empty">
              No IP and VLAN plans in this library yet. <Link className="docs-link" to={IPPLAN_NEW_HREF}>Start an IP and VLAN plan</Link>
            </p>
          ) : null}
          {plans != null && plans.length > 0 ? (
            <div className="ipplan-link-plans" role="listbox" aria-label="IP and VLAN plans" onKeyDown={onKey}>
              {shown.length === 0 ? <p className="dialog-note">No plans match.</p> : null}
              {shown.map((plan) => (
                <PlanOption
                  key={plan.path}
                  plan={plan}
                  chosen={chosen === plan.path}
                  onChoose={setChosen}
                  onOpen={() => submitRef.current?.click()}
                />
              ))}
            </div>
          ) : null}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button ref={submitRef} type="submit" className="btn btn-primary" disabled={!chosen}>
            Check
          </button>
        </div>
      </form>
    </div>
  );
}
