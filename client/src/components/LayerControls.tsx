import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  choiceId,
  circuitTagId,
  cableTagId,
  clearLayerTags,
  layerChoices,
  layersLockMessage,
  parseChoiceId,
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
import { LinkedDataButton, type LinkedGroup, type MenuItem } from "./LinkedDataBar";
import { useLens } from "../hooks/useLens";
import { effectiveLens, lensAvailable, lensById, lensLabelHint, LENSES, type LensId } from "../lib/lenses";
import { confirmChoice } from "../lib/confirmChoice";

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
  lens: lensProp,
  onLens,
  onWriteLabels,
  writeLabelsReady = true,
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
  /** The lens in effect, when the editor owns it (it narrows the preview labels). Left out, the controls keep their own. */
  lens?: LensId;
  onLens?: (id: LensId) => void;
  /** Write labels into file, from the linked panel's Maintenance row. Left out when no label kind is on. */
  onWriteLabels?: () => void;
  writeLabelsReady?: boolean;
}) {
  const vlanListId = useId();
  const flowchart = diagramConfigKey(parseDiagram(source).body) === "flowchart";
  const layersOn = parseDiagram(source).layers === true;
  const ipLabelsOn = parseDiagram(source).ipLabels != null;
  const lockMessage = layersOn ? layersLockMessage(source) : null;
  const tags = useMemo(() => parseElementTags(source), [source]);
  const catalog = useMemo(() => layerChoices(tags), [tags]);
  const tagCounts = useMemo(() => countTags(source), [source]);
  const storedChoice = readLayerChoice(path);
  const [override, setOverride] = useState<{ path: string; choice: LayerChoice } | null>(null);
  const choice = override?.path === path ? override.choice : storedChoice;
  const [ownLens, setOwnLens] = useLens(path);
  const lens = lensProp ?? effectiveLens(ownLens, catalog, layersOn);
  const pickLens = onLens ?? setOwnLens;
  // The lens owns the whole-diagram view (All, L1, L2, L3, WAN). A finer view (one VLAN, VRF, site, or subnet) stays until the next lens pick.
  const fine = choice.kind === "vlan" || choice.kind === "vrf" || choice.kind === "site" || choice.kind === "subnet";
  const lensChoice = fine && choiceAvailable(choice, catalog) ? choice : lensById(lens).view;
  const activeChoice = choiceAvailable(lensChoice, catalog) ? lensChoice : { kind: "all" as const };
  const activeKey = choiceId(activeChoice);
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
        markLayerPreview(root, facts, shownFor(source, facts, parseChoiceId(activeKey)));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeKey, flowchart, layersOn, previewRef, source, svgMark]);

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
  const chooseLens = (id: LensId) => {
    pickLens(id);
    select(lensById(id).view);
  };

  const vlanId = Number(vlanText);
  const vlanKnown = Number.isInteger(vlanId) && catalog.vlans.includes(vlanId);
  const vlanName = vlanKnown ? planNames?.vlans.get(vlanId) : undefined;
  const unknownCount = (planCheck?.unknownVlans.length ?? 0) + (planCheck?.unknownSubnets.length ?? 0);
  const tagged = taggedSummary(tags);
  const groups: LinkedGroup[] = [
    {
      id: "ip",
      one: "IP plan",
      many: "IP plans",
      chip: "IP plan",
      docs: plans.map((plan) => ({ ...plan, missing: planCheck?.missing.includes(plan.path) ?? false })),
      href: ipPlanEditHref,
      onUnlink: onUnlinkPlan,
      unlinkReady,
      unlinkTitle: "Unlink this plan and remove its VLAN and subnet tags",
      labels: flowchart
        ? {
            on: ipLabelsOn,
            name: "IP labels",
            short: "IP",
            title: "Show tagged VLANs and subnets as labels on nodes and links",
            onToggle: () => onSource(applyDiagramPatch(source, { ipLabels: ipLabelsOn ? null : DEFAULT_IP_LABELS }).source),
          }
        : null,
      onAdd: onAddFromPlan,
      addLabel: "Add from IP plan",
      summary: ipSummary(catalog.vlans.length, catalog.subnets.length, unknownCount),
      checks:
        planCheck && unknownCount > 0
          ? [
              {
                key: "unknown",
                text: `Not in a linked plan: ${[...planCheck.unknownVlans.map((id) => `VLAN ${id}`), ...planCheck.unknownSubnets].join(", ")}`,
                action: plans[0] ? (
                  <Link className="btn btn-ghost" to={ipPlanEditHref(plans[0].path)}>
                    Open plan
                  </Link>
                ) : undefined,
              },
            ]
          : [],
      checksLabel: "IP plan checks",
    },
    ...linkedDocs.map((line) => ({ ...linkedGroup(line, source, flowchart, onSource), summary: idSummary(line.kind, tagged[line.kind], line.check.unknown.length) })),
  ];
  const clearKind = clearKindFor(activeChoice);
  const removeTags = async (kind: ClearKind) => {
    const count = tagCounts.get(kind) ?? 0;
    if (readOnly || count === 0) return;
    const what = REMOVE_TEXT[kind];
    const ok = await confirmChoice({
      title: "Remove tags",
      message: (
        <>
          Remove {count} {count === 1 ? what.one : what.many} from this diagram? {what.note} A tag line left with no tags is removed. Nodes and links stay.
        </>
      ),
      confirmLabel: "Remove tags",
      danger: true,
    });
    if (!ok) return;
    onSource(clearLayerTags(source, kind).source);
    if (kind === "all" || kind === "every" || kind === clearKind || (kind === "ip" && (clearKind === "vlan" || clearKind === "subnet"))) {
      select({ kind: "all" });
    }
  };
  const kindItems = TAG_KINDS.filter((kind) => (tagCounts.get(kind) ?? 0) > 0);
  const removeItems: MenuItem[] = [
    ...kindItems.map((kind) => ({ key: kind, label: `${REMOVE_TEXT[kind].label} (${tagCounts.get(kind)})`, onSelect: () => void removeTags(kind) })),
    ...(lockMessage && kindItems.length > 1
      ? [{ key: "all", label: `Tags that keep Layers on (${tagCounts.get("all")})`, onSelect: () => void removeTags("all"), separatorBefore: true }]
      : []),
    ...(kindItems.length > 1
      ? [{ key: "every", label: `Every tag (${tagCounts.get("every")})`, onSelect: () => void removeTags("every"), separatorBefore: !lockMessage }]
      : []),
  ];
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
  const parsed = parseDiagram(source);
  const fileLabels = { ip: parsed.ipLabels != null, cable: parsed.cableLabels === true, circuit: parsed.circuitLabels === true };
  const fineViews = catalog.vlans.length + catalog.vrfs.length + catalog.sites.length + catalog.subnets.length > 0;
  const linked = (
    <LinkedDataButton
      groups={groups}
      readOnly={readOnly}
      maintenance={{ removeItems, onWriteLabels, writeLabelsReady }}
    />
  );
  const picker = layersOn ? (
    <div className="layer-picker" role="group" aria-label="Layer">
      <div className="lens-row">
        {catalog.tagLines ? (
          <>
            <span className="lens-title" aria-hidden="true">
              Lens
            </span>
            <div className="lens-switch" role="group" aria-label="Lens">
              {LENSES.map((item) => {
                const available = lensAvailable(item.id, catalog);
                const active = item.id === lens;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`lens-option${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    data-lens={item.id}
                    disabled={!available}
                    title={available ? item.title : item.emptyTitle}
                    onClick={() => {
                      if (available) chooseLens(item.id);
                    }}
                  >
                    <span className={`lens-dot lens-dot-${item.id}`} aria-hidden="true" />
                    {item.name}
                  </button>
                );
              })}
            </div>
            <span className="lens-hint" data-testid="lens-hint">
              {lensLabelHint(lens, fileLabels)}
            </span>
          </>
        ) : (
          <p className="layer-hint">
            Tag a node or a link to filter this diagram.{" "}
            <DocsLink href={DOCS}>Learn about layers</DocsLink>
          </p>
        )}
        <span className="lens-spacer" />
        {linked}
      </div>
      {catalog.tagLines && fineViews ? (
        <div className="layer-views" role="group" aria-label="Finer views">
          <span className="lens-title">View</span>
          {catalog.vlans.length > 0 ? (
            <>
              <label className="layer-vlan">
                VLAN
                <input
                  aria-label="VLAN number"
                  inputMode="numeric"
                  list={vlanListId}
                  title={vlanName}
                  value={vlanText}
                  onChange={(event) => setVlanText(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                />
              </label>
              <datalist id={vlanListId}>
                {catalog.vlans.map((id) => (
                  <option key={id} value={String(id)}>
                    {planNames?.vlans.get(id) ?? `VLAN ${id}`}
                  </option>
                ))}
              </datalist>
              <button
                type="button"
                className={`btn btn-ghost${activeChoice.kind === "vlan" ? " is-active" : ""}`}
                aria-pressed={activeChoice.kind === "vlan"}
                disabled={!vlanKnown}
                title={vlanKnown ? (vlanName ? `VLAN ${vlanId} · ${vlanName}` : undefined) : "Nothing is tagged for that VLAN."}
                onClick={() => {
                  if (!vlanKnown) return;
                  select({ kind: "vlan", id: vlanId });
                }}
              >
                {activeChoice.kind === "vlan" ? `VLAN ${activeChoice.id}` : "Show VLAN"}
              </button>
            </>
          ) : null}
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

const LINE_TEXT: Record<LinkedDocKind, { one: string; many: string; chip: string; short: string; labels: string; labelsTitle: string; add: string; unlinkTitle: string; checks: string; unknown: string; open: string; href: (path: string) => string }> = {
  cable: {
    one: "Cable map",
    many: "Cable maps",
    chip: "Cable map",
    short: "Cable",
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
    chip: "Circuits",
    short: "Circuit",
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

/** One cable map or circuit inventory kind as a group of the linked data bar. */
function linkedGroup(line: LinkedDocLineProps, source: string, flowchart: boolean, onSource: (source: string) => void): LinkedGroup {
  const text = LINE_TEXT[line.kind];
  const labelsOn = parseDiagram(source)[LINKED_KINDS[line.kind].labelsKey] === true;
  const checks: LinkedGroup["checks"] = [];
  if (line.check.unknown.length > 0) {
    checks.push({
      key: "unknown",
      text: `${text.unknown}: ${line.check.unknown.join(", ")}`,
      action: line.docs[0] ? (
        <Link className="btn btn-ghost" to={text.href(line.docs[0].path)}>
          {text.open}
        </Link>
      ) : undefined,
    });
  }
  for (const { id, state } of line.check.contracts) {
    checks.push({
      key: `contract:${id}`,
      text:
        state.kind === "ended"
          ? `Circuit ${id}: the term ended ${state.date}.`
          : `Circuit ${id}: the term ends ${state.date}, in ${state.days} ${state.days === 1 ? "day" : "days"}.`,
    });
  }
  return {
    id: line.kind,
    one: text.one,
    many: text.many,
    chip: text.chip,
    docs: line.docs.map((doc) => ({ ...doc, missing: line.check.missing.includes(doc.path) })),
    href: text.href,
    onUnlink: line.onUnlink,
    unlinkReady: line.unlinkReady,
    unlinkTitle: text.unlinkTitle,
    labels: flowchart
      ? {
          on: labelsOn,
          name: text.labels,
          short: text.short,
          title: text.labelsTitle,
          onToggle: () => onSource(setLabelsInSource(source, line.kind, !labelsOn)),
        }
      : null,
    onAdd: line.onAdd,
    addLabel: text.add,
    checks,
    checksLabel: text.checks,
  };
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

/** The tag kinds Remove tags lists, in order. Each shows only when the diagram has one. */
const TAG_KINDS: ClearKind[] = ["l1", "l2", "l3", "vlan", "vrf", "site", "subnet", "free", "cable", "circuit"];

const REMOVE_TEXT: Record<ClearKind, { label: string; one: string; many: string; note: string }> = {
  l1: { label: "L1 tags", one: "L1 tag", many: "L1 tags", note: "" },
  l2: { label: "L2 tags", one: "L2 tag", many: "L2 tags", note: "" },
  l3: { label: "L3 tags", one: "L3 tag", many: "L3 tags", note: "" },
  vlan: { label: "VLAN tags", one: "VLAN tag", many: "VLAN tags", note: "" },
  vrf: { label: "VRF tags", one: "VRF tag", many: "VRF tags", note: "" },
  site: { label: "Site tags", one: "site tag", many: "site tags", note: "" },
  subnet: { label: "Subnet tags", one: "subnet tag", many: "subnet tags", note: "" },
  free: { label: "Free tags", one: "free tag", many: "free tags", note: "" },
  cable: { label: "Cable tags", one: "cable tag", many: "cable tags", note: "Linked cable maps stay linked." },
  circuit: { label: "Circuit tags", one: "circuit tag", many: "circuit tags", note: "Linked circuit inventories stay linked." },
  ip: { label: "VLAN and subnet tags", one: "VLAN or subnet tag", many: "VLAN and subnet tags", note: "These are the values added from IP plans. Linked plans stay linked." },
  all: {
    label: "Tags that keep Layers on",
    one: "tag that keeps Layers on",
    many: "tags that keep Layers on",
    note: "That is every tag except L1, cable, and circuit tags, so Layers can be turned off.",
  },
  every: { label: "Every tag", one: "tag", many: "tags", note: "That is every tag on every node and link." },
};

/** How many tags each removal would take out. */
function countTags(source: string): Map<ClearKind, number> {
  const counts = new Map<ClearKind, number>();
  for (const kind of [...TAG_KINDS, "ip", "all", "every"] as ClearKind[]) counts.set(kind, clearLayerTags(source, kind).removed);
  return counts;
}

/** How many distinct cable and circuit IDs the diagram tags. */
function taggedSummary(tags: ReturnType<typeof parseElementTags>): Record<LinkedDocKind, number> {
  const cables = new Set<string>();
  const circuits = new Set<string>();
  for (const list of [...tags.nodes.values(), ...tags.links.values()]) {
    for (const tag of list) {
      const cable = cableTagId(tag);
      if (cable != null) cables.add(cable);
      const circuit = circuitTagId(tag);
      if (circuit != null) circuits.add(circuit);
    }
  }
  return { cable: cables.size, circuit: circuits.size };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function ipSummary(vlans: number, subnets: number, unknown: number): string {
  if (vlans + subnets === 0) return "Nothing tagged from the plan yet.";
  const parts = [vlans > 0 ? plural(vlans, "VLAN", "VLANs") : null, subnets > 0 ? plural(subnets, "subnet", "subnets") : null].filter(Boolean);
  const tagged = `${parts.join(" and ")} tagged`;
  return unknown > 0 ? `${tagged}.` : `${tagged}, all found in the plan.`;
}

function idSummary(kind: LinkedDocKind, count: number, unknown: number): string {
  const [one, many, where] = kind === "cable" ? ["cable", "cables", "the map"] : ["circuit", "circuits", "the inventory"];
  if (count === 0) return `No ${many} tagged yet.`;
  return unknown > 0 ? `${plural(count, one, many)} tagged.` : `${plural(count, one, many)} tagged, all found in ${where}.`;
}
