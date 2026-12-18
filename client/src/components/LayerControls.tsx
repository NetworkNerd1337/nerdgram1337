import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  choiceId,
  clearLayerTags,
  layerChoices,
  layersLockMessage,
  parseElementTags,
  type ClearKind,
  type LayerChoice,
} from "../../../server/src/diagramLayers.ts";
import { readAstFacts } from "../lib/mermaidFacts";
import { inspectMermaid } from "../lib/mermaidRender";
import { applyDiagramPatch, DEFAULT_IP_LABELS, diagramConfigKey, parseDiagram } from "../lib/frontMatter";
import { choiceAvailable, layersPaletteCommand, markLayerPreview, readLayerChoice, shownFor, toggleLayers, writeLayerChoice } from "../lib/layerPreview";
import { registerCommands } from "../lib/commands";
import { DocsLink } from "./DocsLink";
import { subnetNameKey, type PlanTagCheck } from "../lib/ipPlanLink";
import { ipPlanEditHref } from "../lib/ipPlanPaths";
import { cableMapEditHref } from "../lib/cablePaths";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import { LINKED_KINDS, setLabelsInSource, type IdTagCheck, type LinkedDocKind } from "../lib/linkedDocs";
import { displayName } from "../lib/paths";

const DOCS = "/docs/docs/features.md#layered-views";

export function LayerControls({
  source,
  path,
  readOnly,
  previewRef,
  svgMark,
  onSource,
  showToggle = true,
  plans = [],
  planNames,
  planCheck,
  onAddFromPlan,
  onUnlinkPlan,
  unlinkReady = true,
  linkedDocs = [],
}: {
  source: string;
  path: string;
  readOnly: boolean;
  previewRef: { current: HTMLElement | null };
  svgMark: string;
  onSource: (source: string) => void;
  /** When false, the preview header menu owns the Layers entry. The picker still shows. */
  showToggle?: boolean;
  /** Linked IP and VLAN plans, by library path, with a display name. */
  plans?: { path: string; name: string }[];
  /** Names from the linked plans, for VLAN and subnet views. */
  planNames?: { vlans: Map<number, string>; subnets: Map<string, string> };
  planCheck?: PlanTagCheck;
  onAddFromPlan?: () => void;
  /** Unlink a plan. The editor confirms and takes out the plan's VLAN and subnet tags. */
  onUnlinkPlan?: (path: string) => void;
  /** False while a linked plan is still loading. */
  unlinkReady?: boolean;
  /** Linked cable maps and circuit inventories, one line per kind. */
  linkedDocs?: LinkedDocLineProps[];
}) {
  const vlanListId = useId();
  const flowchart = diagramConfigKey(parseDiagram(source).body) === "flowchart";
  const layersOn = parseDiagram(source).layers === true;
  const ipLabelsOn = parseDiagram(source).ipLabels != null;
  const lockMessage = layersOn ? layersLockMessage(source) : null;
  const tags = useMemo(() => parseElementTags(source), [source]);
  const catalog = useMemo(() => layerChoices(tags), [tags]);
  const storedChoice = readLayerChoice(path);
  const [override, setOverride] = useState<{ path: string; choice: LayerChoice } | null>(null);
  const choice = override?.path === path ? override.choice : storedChoice;
  const activeChoice = choiceAvailable(choice, catalog) ? choice : { kind: "all" as const };
  const [pending, setPending] = useState<{ path: string; kind: ClearKind; label: string; removed: number } | null>(null);
  const confirm = pending?.path === path ? pending : null;
  const [vlanText, setVlanText] = useState("");

  useEffect(() => {
    if (!flowchart) return;
    return registerCommands([
      layersPaletteCommand({
        lockMessage,
        readOnly,
        onToggle: () => toggleLayers(source, onSource),
      }),
    ]);
  }, [flowchart, lockMessage, onSource, readOnly, source]);

  useEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    if (!flowchart || !layersOn) {
      root.querySelectorAll(".is-dimmed").forEach((element) => element.classList.remove("is-dimmed"));
      return;
    }
    let cancelled = false;
    void inspectMermaid(source)
      .then((result) => {
        if (cancelled || !result.ok) return;
        const facts = readAstFacts(result.diagram);
        if (!facts) return;
        markLayerPreview(root, facts, shownFor(source, facts, activeChoice));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeChoice, flowchart, layersOn, previewRef, source, svgMark]);

  useEffect(() => {
    if (!layersOn || choiceAvailable(choice, catalog)) return;
    setOverride({ path, choice: { kind: "all" } });
    writeLayerChoice(path, { kind: "all" });
  }, [catalog, choice, layersOn, path]);

  if (!flowchart) return null;

  const select = (next: LayerChoice) => {
    setOverride({ path, choice: next });
    writeLayerChoice(path, next);
  };

  const vlanId = Number(vlanText);
  const vlanKnown = Number.isInteger(vlanId) && catalog.vlans.includes(vlanId);
  const vlanName = vlanKnown ? planNames?.vlans.get(vlanId) : undefined;
  const unknownCount = (planCheck?.unknownVlans.length ?? 0) + (planCheck?.unknownSubnets.length ?? 0);
  const planLine =
    plans.length > 0 || onAddFromPlan ? (
      <div className="layer-plans">
        {plans.length > 0 ? (
          <span className="layer-plans-list">
            IP plan{plans.length === 1 ? "" : "s"}:{" "}
            {plans.map((plan, index) => {
              const label = plan.name || displayName(plan.path);
              const missing = planCheck?.missing.includes(plan.path) ?? false;
              return (
                <span key={plan.path} className="layer-plan">
                  {index > 0 ? ", " : null}
                  <Link className="docs-link" to={ipPlanEditHref(plan.path)} title={plan.path}>
                    {label}
                  </Link>
                  {onUnlinkPlan && !missing ? (
                    <button
                      type="button"
                      className="btn btn-ghost layer-plan-unlink"
                      aria-label={`Unlink ${label}`}
                      title={unlinkReady ? "Unlink this plan and remove its VLAN and subnet tags" : "Loading the linked plans…"}
                      disabled={readOnly || !unlinkReady}
                      onClick={() => onUnlinkPlan(plan.path)}
                    >
                      Unlink
                    </button>
                  ) : null}
                </span>
              );
            })}
          </span>
        ) : null}
        {plans.length > 0 && flowchart ? (
          <button
            type="button"
            className={`btn btn-ghost${ipLabelsOn ? " is-active" : ""}`}
            aria-pressed={ipLabelsOn}
            title="Show tagged VLANs and subnets as labels on nodes and links"
            disabled={readOnly}
            onClick={() => onSource(applyDiagramPatch(source, { ipLabels: ipLabelsOn ? null : DEFAULT_IP_LABELS }).source)}
          >
            IP labels
          </button>
        ) : null}
        {onAddFromPlan ? (
          <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={onAddFromPlan}>
            Add from IP plan
          </button>
        ) : null}
      </div>
    ) : null;
  const planWarnings =
    planCheck && (planCheck.missing.length > 0 || unknownCount > 0) ? (
      <ul className="layer-plan-checks" aria-label="IP plan checks">
        {planCheck.missing.map((missing) => (
          <li key={`missing:${missing}`}>
            <span>
              The linked plan <code>{missing}</code> is not in this library.
            </span>
            {onUnlinkPlan ? (
              <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={() => onUnlinkPlan(missing)}>
                Remove link
              </button>
            ) : null}
          </li>
        ))}
        {unknownCount > 0 ? (
          <li>
            <span>
              Not in a linked plan:{" "}
              {[...(planCheck.unknownVlans.map((id) => `VLAN ${id}`)), ...planCheck.unknownSubnets].join(", ")}
            </span>
            {plans[0] ? (
              <Link className="btn btn-ghost" to={ipPlanEditHref(plans[0].path)}>
                Open plan
              </Link>
            ) : null}
          </li>
        ) : null}
      </ul>
    ) : null;
  const clearKind = clearKindFor(activeChoice);
  const toggle = showToggle ? (
    <button
      type="button"
      className={`btn btn-ghost${layersOn ? " is-active" : ""}`}
      aria-pressed={layersOn}
      aria-disabled={lockMessage ? true : undefined}
      title={lockMessage ?? "Turn layered views on or off for this diagram"}
      disabled={readOnly && !lockMessage}
      onClick={() => {
        if (readOnly || lockMessage) return;
        toggleLayers(source, onSource);
      }}
    >
      Layers
    </button>
  ) : null;
  const picker = layersOn ? (
    <div className="layer-picker" role="group" aria-label="Layer">
      {catalog.tagLines ? (
        <>
          <ViewButton current={activeChoice} choice={{ kind: "all" }} label="All" onSelect={select} />
          <ViewButton current={activeChoice} choice={{ kind: "layer", id: "l1" }} label="L1" enabled={catalog.l1} onSelect={select} />
          <ViewButton current={activeChoice} choice={{ kind: "layer", id: "l2" }} label="L2" enabled={catalog.l2} onSelect={select} />
          <ViewButton current={activeChoice} choice={{ kind: "layer", id: "l3" }} label="L3" enabled={catalog.l3} onSelect={select} />
          <label className="layer-vlan">
            VLAN
            <input
              aria-label="VLAN number"
              inputMode="numeric"
              list={catalog.vlans.length > 0 ? vlanListId : undefined}
              title={vlanName}
              value={vlanText}
              onChange={(event) => setVlanText(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
            />
          </label>
          {catalog.vlans.length > 0 ? (
            <datalist id={vlanListId}>
              {catalog.vlans.map((id) => (
                <option key={id} value={String(id)}>
                  {planNames?.vlans.get(id) ?? `VLAN ${id}`}
                </option>
              ))}
            </datalist>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!vlanKnown}
            title={vlanKnown ? (vlanName ? `VLAN ${vlanId} · ${vlanName}` : undefined) : "Nothing is tagged for that VLAN."}
            onClick={() => {
              if (!vlanKnown) return;
              select({ kind: "vlan", id: vlanId });
            }}
          >
            Show VLAN
          </button>
          {catalog.vrfs.map((name) => (
            <ViewButton key={`vrf:${name}`} current={activeChoice} choice={{ kind: "vrf", name }} label={`VRF ${name}`} enabled onSelect={select} />
          ))}
          {catalog.sites.map((name) => (
            <ViewButton key={`site:${name}`} current={activeChoice} choice={{ kind: "site", name }} label={`Site ${name}`} enabled onSelect={select} />
          ))}
          {catalog.subnets.map((prefix) => (
            <ViewButton
              key={`subnet:${prefix}`}
              current={activeChoice}
              choice={{ kind: "subnet", prefix }}
              label={prefix}
              title={planNames?.subnets.get(subnetNameKey(prefix)) ? `Subnet ${prefix} · ${planNames.subnets.get(subnetNameKey(prefix))}` : `Subnet ${prefix}`}
              enabled
              onSelect={select}
            />
          ))}
          <button type="button" className="btn btn-ghost" disabled={!clearKind} onClick={() => askClear(path, source, clearKind, setPending)}>
            Clear view
          </button>
          {catalog.free ? (
            <button type="button" className="btn btn-ghost" onClick={() => askClear(path, source, "free", setPending)}>
              Clear free tags
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={() => askClear(path, source, "all", setPending)}>
            Clear all layers
          </button>
        </>
      ) : (
        <>
          <ViewButton current={activeChoice} choice={{ kind: "all" }} label="All" onSelect={select} />
          <p className="layer-hint">
            Tag a node or a link to filter this diagram.{" "}
            <DocsLink href={DOCS}>Learn about layers</DocsLink>
          </p>
        </>
      )}
      {planLine}
      {planWarnings}
      {linkedDocs.map((line) => (
        <LinkedDocLine key={line.kind} {...line} source={source} readOnly={readOnly} flowchart={flowchart} onSource={onSource} />
      ))}
      {confirm ? (
        <div className="layer-confirm" role="alertdialog" aria-label="Clear layer tags">
          <p>
            Remove {confirm.removed} {confirm.removed === 1 ? "tag" : "tags"} from {confirm.label}?
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSource(clearLayerTags(source, confirm.kind).source);
              if (confirm.kind === "all" || (clearKind && confirm.kind === clearKind)) select({ kind: "all" });
              setPending(null);
            }}
          >
            Remove
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  ) : null;

  if (!showToggle) return picker ? <div className="layer-controls">{picker}</div> : null;

  return (
    <div className="layer-controls">
      {toggle}
      {picker}
    </div>
  );
}

/** What the editor passes for one kind of linked document. */
export type LinkedDocLineProps = {
  kind: LinkedDocKind;
  docs: { path: string; name: string }[];
  check: IdTagCheck;
  onAdd?: () => void;
  /** Unlink a document. The editor confirms and takes out the IDs only it defines. */
  onUnlink?: (path: string) => void;
  /** False while a linked document is still loading. */
  unlinkReady: boolean;
};

const LINE_TEXT: Record<LinkedDocKind, { one: string; many: string; labels: string; labelsTitle: string; add: string; unlinkTitle: string; checks: string; unknown: string; open: string; href: (path: string) => string }> = {
  cable: {
    one: "Cable map",
    many: "Cable maps",
    labels: "Cable labels",
    labelsTitle: "Show the Cable ID, media, and length on tagged links",
    add: "Add from cable map",
    unlinkTitle: "Unlink this cable map and remove the cable tags only it defines",
    checks: "Cable map checks",
    unknown: "Not in a linked cable map",
    open: "Open cable map",
    href: cableMapEditHref,
  },
  circuit: {
    one: "Circuit inventory",
    many: "Circuit inventories",
    labels: "Circuit labels",
    labelsTitle: "Show the carrier, bandwidth, and circuit ID on tagged links",
    add: "Add from circuit inventory",
    unlinkTitle: "Unlink this inventory and remove the circuit tags only it defines",
    checks: "Circuit inventory checks",
    unknown: "Not in a linked inventory",
    open: "Open inventory",
    href: circuitInventoryEditHref,
  },
};

function LinkedDocLine({
  kind,
  docs,
  check,
  onAdd,
  onUnlink,
  unlinkReady,
  source,
  readOnly,
  flowchart,
  onSource,
}: LinkedDocLineProps & { source: string; readOnly: boolean; flowchart: boolean; onSource: (source: string) => void }) {
  const text = LINE_TEXT[kind];
  const labelsOn = parseDiagram(source)[LINKED_KINDS[kind].labelsKey];
  if (docs.length === 0 && !onAdd) return null;
  const hasChecks = check.missing.length > 0 || check.unknown.length > 0 || check.contracts.length > 0;
  return (
    <>
      <div className="layer-plans" data-testid={`${kind}-link-line`}>
        {docs.length > 0 ? (
          <span className="layer-plans-list">
            {docs.length === 1 ? text.one : text.many}:{" "}
            {docs.map((doc, index) => {
              const label = doc.name || displayName(doc.path);
              const missing = check.missing.includes(doc.path);
              return (
                <span key={doc.path} className="layer-plan">
                  {index > 0 ? ", " : null}
                  <Link className="docs-link" to={text.href(doc.path)} title={doc.path}>
                    {label}
                  </Link>
                  {onUnlink && !missing ? (
                    <button
                      type="button"
                      className="btn btn-ghost layer-plan-unlink"
                      aria-label={`Unlink ${label}`}
                      title={unlinkReady ? text.unlinkTitle : "Loading the linked documents…"}
                      disabled={readOnly || !unlinkReady}
                      onClick={() => onUnlink(doc.path)}
                    >
                      Unlink
                    </button>
                  ) : null}
                </span>
              );
            })}
          </span>
        ) : null}
        {docs.length > 0 && flowchart ? (
          <button
            type="button"
            className={`btn btn-ghost${labelsOn ? " is-active" : ""}`}
            aria-pressed={labelsOn}
            title={text.labelsTitle}
            disabled={readOnly}
            onClick={() => onSource(setLabelsInSource(source, kind, !labelsOn))}
          >
            {text.labels}
          </button>
        ) : null}
        {onAdd ? (
          <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={onAdd}>
            {text.add}
          </button>
        ) : null}
      </div>
      {hasChecks ? (
        <ul className="layer-plan-checks" aria-label={text.checks}>
          {check.missing.map((missing) => (
            <li key={`missing:${missing}`}>
              <span>
                The linked {text.one.toLowerCase()} <code>{missing}</code> is not in this library.
              </span>
              {onUnlink ? (
                <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={() => onUnlink(missing)}>
                  Remove link
                </button>
              ) : null}
            </li>
          ))}
          {check.unknown.length > 0 ? (
            <li>
              <span>
                {text.unknown}: {check.unknown.join(", ")}
              </span>
              {docs[0] ? (
                <Link className="btn btn-ghost" to={text.href(docs[0].path)}>
                  {text.open}
                </Link>
              ) : null}
            </li>
          ) : null}
          {check.contracts.map(({ id, state }) => (
            <li key={`contract:${id}`}>
              <span>
                {state.kind === "ended"
                  ? `Circuit ${id}: the term ended ${state.date}.`
                  : `Circuit ${id}: the term ends ${state.date}, in ${state.days} ${state.days === 1 ? "day" : "days"}.`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function ViewButton({
  current,
  choice,
  label,
  title,
  enabled = true,
  onSelect,
}: {
  current: LayerChoice;
  choice: LayerChoice;
  label: string;
  title?: string;
  enabled?: boolean;
  onSelect: (choice: LayerChoice) => void;
}) {
  const active = choiceId(current) === choiceId(choice);
  return (
    <button
      type="button"
      className={`btn btn-ghost${active ? " is-active" : ""}`}
      aria-pressed={active}
      disabled={!enabled}
      title={enabled ? title : `Nothing is tagged for ${label}.`}
      onClick={() => {
        if (enabled) onSelect(choice);
      }}
    >
      {label}
    </button>
  );
}

function clearKindFor(choice: LayerChoice): ClearKind | null {
  if (choice.kind === "all") return null;
  if (choice.kind === "layer") return choice.id;
  return choice.kind;
}

function askClear(
  path: string,
  source: string,
  kind: ClearKind | null,
  setPending: (pending: { path: string; kind: ClearKind; label: string; removed: number } | null) => void,
): void {
  if (!kind) return;
  const cleared = clearLayerTags(source, kind);
  setPending({ path, kind, label: kind === "all" ? "every layer except L1" : kindLabel(kind), removed: cleared.removed });
}

function kindLabel(kind: ClearKind): string {
  if (kind === "l1" || kind === "l2" || kind === "l3") return kind.toUpperCase();
  if (kind === "vlan") return "VLAN";
  if (kind === "vrf") return "VRF";
  if (kind === "site") return "site";
  if (kind === "subnet") return "subnet";
  return "free tags";
}
