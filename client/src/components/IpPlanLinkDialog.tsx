import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { api, type IpPlanListItem } from "../api";
import {
  addPlanTags,
  choiceMatchesQuery,
  linkPlanInSource,
  linksBetween,
  orderPlansForDiagram,
  planChoices,
  planMatchesQuery,
  tagTargets,
  type TagTarget,
} from "../lib/ipPlanLink";
import { applyDiagramPatch, DEFAULT_IP_LABELS, parseDiagram, type IpLabelOptions } from "../lib/frontMatter";
import { IPPLAN_NEW_HREF, ipPlanEditHref } from "../lib/ipPlanPaths";
import { readAstFacts } from "../lib/mermaidFacts";
import { inspectMermaid } from "../lib/mermaidRender";
import { parentPath } from "../lib/paths";
import { DialogHeader } from "./DialogHeader";
import { DocsLink } from "./DocsLink";
import { useCloseOnEscape } from "./useCloseOnEscape";

const DOCS = "/docs/docs/features.md#link-a-diagram-to-an-ip-plan";

type Stage = "plan" | "values";

/**
 * Add from IP plan. Step 1 picks a plan in this library. Step 2 picks its
 * VLANs and subnets and the nodes and links that get them. Applying links the
 * plan in `nerdgram.ipPlans`, turns layers on, and writes the tags. It can
 * also tag the links between the chosen nodes and turn IP labels on.
 */
export function IpPlanLinkDialog({
  source,
  nodeId,
  linkedPlans,
  onUnlink,
  onClose,
  onApply,
}: {
  source: string;
  /** Node at the cursor. Checked in step 2 when it is in the diagram. */
  nodeId: string;
  linkedPlans: readonly string[];
  /** Unlink a linked plan. The editor closes this dialog and asks first. */
  onUnlink?: (path: string) => void;
  onClose: () => void;
  onApply: (next: string, summary: string) => void;
}) {
  const titleId = useId();
  useCloseOnEscape(onClose);
  const [stage, setStage] = useState<Stage>("plan");
  const [plans, setPlans] = useState<IpPlanListItem[] | null>(null);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [planQuery, setPlanQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(linkedPlans.length === 1 ? (linkedPlans[0] ?? null) : null);
  const [opened, setOpened] = useState<{ path: string; plan: IpPlanDocument } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [valueQuery, setValueQuery] = useState("");
  const [values, setValues] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<TagTarget[] | null>(null);
  const [targetQuery, setTargetQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [tagLinks, setTagLinks] = useState(false);
  /** Labels start on for a first link, or as the diagram has them. */
  const [labels, setLabels] = useState<IpLabelOptions | null>(() => {
    const parsed = parseDiagram(source);
    return parsed.ipLabels ?? (parsed.ipPlans.length === 0 ? DEFAULT_IP_LABELS : null);
  });
  const nextRef = useRef<HTMLButtonElement>(null);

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
          setPlansError(err instanceof Error ? err.message : "Could not list IP and VLAN plans.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void inspectMermaid(source)
      .then((result) => {
        if (cancelled) return;
        const found = tagTargets(result.ok ? readAstFacts(result.diagram) : null);
        setTargets(found);
        if (nodeId && found.some((target) => target.ref === nodeId)) setPicked(new Set([nodeId]));
      })
      .catch(() => {
        if (!cancelled) setTargets([]);
      });
    return () => {
      cancelled = true;
    };
    // The diagram text is read once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ordered = useMemo(() => orderPlansForDiagram(plans ?? [], linkedPlans), [linkedPlans, plans]);
  const shownLinked = ordered.linked.filter((plan) => planMatchesQuery(plan, planQuery));
  const shownOther = ordered.other.filter((plan) => planMatchesQuery(plan, planQuery));
  const shownPlans = [...shownLinked, ...shownOther];
  const choices = useMemo(() => (opened ? planChoices(opened.plan) : { vlans: [], subnets: [] }), [opened]);
  const shownVlans = choices.vlans.filter((choice) => choiceMatchesQuery(choice, valueQuery));
  const shownSubnets = choices.subnets.filter((choice) => choiceMatchesQuery(choice, valueQuery));
  const shownTargets = (targets ?? []).filter(
    (target) => !targetQuery.trim() || `${target.label} ${target.ref}`.toLowerCase().includes(targetQuery.trim().toLowerCase()),
  );
  const chosenItem = (plans ?? []).find((plan) => plan.path === chosen) ?? null;
  const ready = stage === "values" && opened != null && values.size > 0 && picked.size > 0;
  const betweenLinks = useMemo(() => linksBetween(targets ?? [], picked), [targets, picked]);
  const labelOption = (key: keyof IpLabelOptions, on: boolean) => setLabels((current) => ({ ...(current ?? DEFAULT_IP_LABELS), [key]: on }));

  const goNext = () => {
    if (!chosen) return;
    setPlanError(null);
    if (opened?.path === chosen) {
      setStage("values");
      return;
    }
    void api
      .readIpPlan(chosen)
      .then((file) => {
        setOpened({ path: chosen, plan: file.document });
        setValues(new Set());
        setValueQuery("");
        setStage("values");
      })
      .catch((err: unknown) => {
        setPlanError(err instanceof Error ? err.message : "Could not open that IP and VLAN plan.");
      });
  };

  const apply = () => {
    if (!ready || !opened) return;
    const vlans = choices.vlans.filter((choice) => values.has(choice.key)).map((choice) => choice.id);
    const subnets = choices.subnets.filter((choice) => values.has(choice.key)).map((choice) => choice.prefix);
    const chosenRefs = (targets ?? []).filter((target) => picked.has(target.ref)).map((target) => target.ref);
    const refs = tagLinks ? [...chosenRefs, ...betweenLinks] : chosenRefs;
    const tagged = addPlanTags(source, refs, { vlans, subnets });
    const next = applyDiagramPatch(linkPlanInSource(tagged.source, opened.path), { ipLabels: labels }).source;
    const elements = refs.length === 1 ? "1 element" : `${refs.length} elements`;
    const summary =
      tagged.added === 0
        ? `Linked ${chosenItem?.name || opened.plan.name || "the plan"}. Those elements already had these tags.`
        : `Added ${tagged.added} ${tagged.added === 1 ? "tag" : "tags"} to ${elements} from ${chosenItem?.name || opened.plan.name || "the plan"}.`;
    onApply(next, summary);
  };

  const toggle = (set: Set<string>, key: string, update: (next: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    update(next);
  };

  const onPlanKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? Math.min(items.length - 1, index + 1)
            : Math.max(0, index - 1);
    const target = items[next];
    target?.focus();
    const path = target?.dataset.path;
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
          if (stage === "plan") goNext();
          else apply();
        }}
      >
        <DialogHeader title="Add from IP plan" titleId={titleId} onClose={onClose} />
        <ol className="ipplan-link-steps" aria-label="Steps">
          <li aria-current={stage === "plan" ? "step" : undefined} className={stage === "plan" ? "is-current" : "is-done"}>
            1. Choose a plan
          </li>
          <li aria-current={stage === "values" ? "step" : undefined} className={stage === "values" ? "is-current" : undefined}>
            2. Choose VLANs and subnets
          </li>
        </ol>
        <div className="modal-scroll">
          {stage === "plan" ? (
            <>
              <p className="dialog-note">
                Pick the IP and VLAN plan this diagram draws from. Plans already linked to this diagram are listed first.{" "}
                <DocsLink href={DOCS}>Learn about plan links</DocsLink>
              </p>
              <label>
                Find a plan
                <input
                  value={planQuery}
                  aria-label="Find a plan"
                  placeholder="Name, folder, site, VLAN or subnet name"
                  autoFocus
                  onChange={(event) => setPlanQuery(event.target.value)}
                />
              </label>
              {plansError ? <p className="info-error" role="alert">{plansError}</p> : null}
              {plans == null ? <p className="dialog-note">Loading plans…</p> : null}
              {plans != null && plans.length === 0 && !plansError ? (
                <p className="dialog-note ipplan-link-empty">
                  No IP and VLAN plans in this library yet. <Link className="docs-link" to={IPPLAN_NEW_HREF}>Start an IP and VLAN plan</Link>
                </p>
              ) : null}
              {plans != null && plans.length > 0 ? (
                <div className="ipplan-link-plans" role="listbox" aria-label="IP and VLAN plans" onKeyDown={onPlanKey}>
                  {shownPlans.length === 0 ? <p className="dialog-note">No plans match.</p> : null}
                  {shownLinked.length > 0 ? <p className="ipplan-link-group">Linked to this diagram</p> : null}
                  {shownLinked.map((plan) => (
                    <div key={plan.path} className="ipplan-link-linked">
                      <PlanOption plan={plan} chosen={chosen === plan.path} linked onChoose={setChosen} onOpen={() => nextRef.current?.click()} />
                      {onUnlink ? (
                        <button
                          type="button"
                          className="btn btn-ghost ipplan-link-unlink"
                          aria-label={`Unlink ${plan.name || plan.path}`}
                          onClick={() => onUnlink(plan.path)}
                        >
                          Unlink
                        </button>
                      ) : null}
                    </div>
                  ))}
                  {shownLinked.length > 0 && shownOther.length > 0 ? <p className="ipplan-link-group">Other plans in this library</p> : null}
                  {shownOther.map((plan) => (
                    <PlanOption key={plan.path} plan={plan} chosen={chosen === plan.path} onChoose={setChosen} onOpen={() => nextRef.current?.click()} />
                  ))}
                </div>
              ) : null}
              {planError ? <p className="info-error" role="alert">{planError}</p> : null}
            </>
          ) : opened ? (
            <>
              <p className="dialog-note ipplan-link-chosen">
                From <strong>{chosenItem?.name || opened.plan.name || opened.path}</strong> · <code>{opened.path}</code> ·{" "}
                <Link className="docs-link" to={ipPlanEditHref(opened.path)}>Open plan</Link>
              </p>
              {choices.vlans.length === 0 && choices.subnets.length === 0 ? (
                <p className="dialog-note ipplan-link-empty">
                  This plan has no VLANs or subnets yet. <Link className="docs-link" to={ipPlanEditHref(opened.path)}>Add them in the plan</Link>
                </p>
              ) : (
                <>
                  <label>
                    Find a VLAN or subnet
                    <input
                      value={valueQuery}
                      aria-label="Find a VLAN or subnet"
                      placeholder="VLAN ID, prefix, name, or VRF"
                      autoFocus
                      onChange={(event) => setValueQuery(event.target.value)}
                    />
                  </label>
                  <div className="ipplan-link-columns">
                    <ChoiceList
                      title="VLANs"
                      empty={choices.vlans.length === 0 ? "This plan has no VLANs." : "No VLANs match."}
                      items={shownVlans.map((choice) => ({ key: choice.key, label: `VLAN ${choice.id}`, detail: choice.detail }))}
                      selected={values}
                      onToggle={(key) => toggle(values, key, setValues)}
                      onAll={(keys) => setValues(new Set([...values, ...keys]))}
                      onNone={(keys) => setValues(new Set([...values].filter((key) => !keys.includes(key))))}
                    />
                    <ChoiceList
                      title="Subnets"
                      empty={choices.subnets.length === 0 ? "This plan has no subnets." : "No subnets match."}
                      items={shownSubnets.map((choice) => ({ key: choice.key, label: choice.prefix, detail: choice.detail, mono: true }))}
                      selected={values}
                      onToggle={(key) => toggle(values, key, setValues)}
                      onAll={(keys) => setValues(new Set([...values, ...keys]))}
                      onNone={(keys) => setValues(new Set([...values].filter((key) => !keys.includes(key))))}
                    />
                  </div>
                  <label>
                    Find a node or link
                    <input
                      value={targetQuery}
                      aria-label="Find a node or link"
                      placeholder="Node id, label, or link"
                      onChange={(event) => setTargetQuery(event.target.value)}
                    />
                  </label>
                  <ChoiceList
                    title="Apply to"
                    empty={targets == null ? "Reading the diagram…" : targets.length === 0 ? "This diagram has no nodes or links to tag yet." : "No nodes or links match."}
                    items={shownTargets.map((target) => ({ key: target.ref, label: target.label, detail: target.kind === "node" ? "Node" : "Link" }))}
                    selected={picked}
                    onToggle={(key) => toggle(picked, key, setPicked)}
                    onAll={(keys) => setPicked(new Set([...picked, ...keys]))}
                    onNone={(keys) => setPicked(new Set([...picked].filter((key) => !keys.includes(key))))}
                  />
                  {betweenLinks.length > 0 ? (
                    <label className="ipplan-link-check">
                      <input type="checkbox" checked={tagLinks} onChange={(event) => setTagLinks(event.target.checked)} />
                      Also tag the {betweenLinks.length === 1 ? "link" : `${betweenLinks.length} links`} between the chosen nodes
                    </label>
                  ) : null}
                  <fieldset className="ipplan-link-labels">
                    <legend className="visually-hidden">IP labels</legend>
                    <label className="ipplan-link-check">
                      <input
                        type="checkbox"
                        checked={labels != null}
                        onChange={(event) => setLabels(event.target.checked ? DEFAULT_IP_LABELS : null)}
                      />
                      Show IP labels on the diagram
                    </label>
                    {labels ? (
                      <div className="ipplan-link-label-options">
                        <label className="ipplan-link-check">
                          <input type="checkbox" checked={labels.names} onChange={(event) => labelOption("names", event.target.checked)} />
                          Plan names
                        </label>
                        <label className="ipplan-link-check">
                          <input type="checkbox" checked={labels.vrf} onChange={(event) => labelOption("vrf", event.target.checked)} />
                          VRF
                        </label>
                        <label className="ipplan-link-check">
                          <input type="checkbox" checked={labels.links} onChange={(event) => labelOption("links", event.target.checked)} />
                          Shared values on links
                        </label>
                      </div>
                    ) : null}
                  </fieldset>
                  <p className="dialog-note">
                    Adding tags links this plan to the diagram and turns layered views on. Use the layer picker to show one VLAN or subnet.
                    IP labels are drawn from the tags and the plan, and follow the plan when it changes.
                  </p>
                </>
              )}
            </>
          ) : null}
        </div>
        <div className="modal-actions">
          {stage === "values" ? (
            <button type="button" className="btn btn-ghost ipplan-link-back" onClick={() => setStage("plan")}>
              Back
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {stage === "plan" ? (
            <button ref={nextRef} type="submit" className="btn btn-primary" disabled={!chosen}>
              Next
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!ready}>
              Add tags
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function PlanOption({
  plan,
  chosen,
  linked = false,
  onChoose,
  onOpen,
}: {
  plan: IpPlanListItem;
  chosen: boolean;
  linked?: boolean;
  onChoose: (path: string) => void;
  onOpen: () => void;
}) {
  const folder = parentPath(plan.path);
  const counts = `${plan.vlans} ${plan.vlans === 1 ? "VLAN" : "VLANs"} · ${plan.subnets} ${plan.subnets === 1 ? "subnet" : "subnets"}`;
  return (
    <button
      type="button"
      role="option"
      aria-selected={chosen}
      tabIndex={chosen ? 0 : -1}
      data-path={plan.path}
      className={`ipplan-link-plan${chosen ? " is-chosen" : ""}`}
      onClick={() => onChoose(plan.path)}
      onDoubleClick={() => {
        onChoose(plan.path);
        onOpen();
      }}
    >
      <span className="ipplan-link-plan-name">
        {plan.name || plan.path}
        {linked ? <span className="ipplan-link-badge">Linked</span> : null}
      </span>
      <span className="ipplan-link-plan-meta">
        {[folder ? folder : "Library root", plan.site ? `Site ${plan.site}` : "", counts].filter(Boolean).join(" · ")}
      </span>
    </button>
  );
}

export function ChoiceList({
  title,
  empty,
  items,
  selected,
  onToggle,
  onAll,
  onNone,
}: {
  title: string;
  empty: string;
  items: { key: string; label: string; detail: string; mono?: boolean }[];
  selected: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onAll: (keys: string[]) => void;
  onNone: (keys: string[]) => void;
}) {
  const headingId = useId();
  const keys = items.map((item) => item.key);
  const count = keys.filter((key) => selected.has(key)).length;
  return (
    <section className="ipplan-link-list" aria-labelledby={headingId}>
      <div className="ipplan-link-list-head">
        <h4 id={headingId}>
          {title} <span className="ipplan-link-tally">{count} of {items.length} chosen</span>
        </h4>
        <div className="ipplan-link-list-actions">
          <button type="button" className="btn btn-ghost" disabled={items.length === 0 || count === items.length} onClick={() => onAll(keys)}>
            Select all
          </button>
          <button type="button" className="btn btn-ghost" disabled={count === 0} onClick={() => onNone(keys)}>
            Clear
          </button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="dialog-note ipplan-link-none">{empty}</p>
      ) : (
        <ul className="ipplan-link-options">
          {items.map((item) => (
            <li key={item.key}>
              <label className={`ipplan-link-option${selected.has(item.key) ? " is-selected" : ""}`}>
                <input type="checkbox" checked={selected.has(item.key)} onChange={() => onToggle(item.key)} />
                <span className={item.mono ? "ipplan-link-key is-mono" : "ipplan-link-key"}>{item.label}</span>
                {item.detail ? <span className="ipplan-link-detail">{item.detail}</span> : null}
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
