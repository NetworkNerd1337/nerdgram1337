import { CheckWarnings } from "../components/CheckWarnings";
import { documentWarningsMuted } from "../../../server/src/documentMute.ts";
import { useMemo } from "react";
import { formatCount } from "../../../server/src/ipplans/address.ts";
import {
  allocationUse,
  ipPlanOverview,
  ipPlanSummary,
  subnetFacts,
  validateIpPlan,
  type OverviewNode,
} from "../../../server/src/ipplans/grid.ts";
import { subnetHostUse, type HostCheckContext, type SubnetHostUse } from "../../../server/src/ipplans/hosts.ts";
import type { IpPlanDocument, IpPlanTable } from "../../../server/src/ipplans/model.ts";
import { blockUsageMap, usagePurposes } from "../../../server/src/ipplans/usageMap.ts";
import { IpPlanUsageMap } from "./IpPlanUsageMap";

/** Where a warning or a prefix points: a row in a table, or the plan fields when the table is null. */
export type IpPlanJump = { table: IpPlanTable | null; rowId: string | null; column?: string };

/** How the Overview draws each address block: the nested subnet tree, or the usage map. */
export type IpPlanOverviewMode = "tree" | "map";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** One line with totals for the whole plan. Filters do not change it. */
export function IpPlanSummaryLine({ doc }: { doc: IpPlanDocument }) {
  const summary = ipPlanSummary(doc);
  const parts = [plural(summary.subnets, "subnet", "subnets"), plural(summary.vlans, "VLAN", "VLANs")];
  if (summary.vrfs.length > 0) parts.push(plural(summary.vrfs.length, "VRF", "VRFs"));
  if (summary.hosts > 0) parts.push(plural(summary.hosts, "host", "hosts"));
  if (summary.approvedOverlaps > 0) parts.push(plural(summary.approvedOverlaps, "allowed overlap", "allowed overlaps"));
  if (summary.unapprovedOverlaps > 0) parts.push(plural(summary.unapprovedOverlaps, "overlap to review", "overlaps to review"));
  return <p className="cable-hint runbook-summary">{parts.join(", ")}</p>;
}

/** Host rows and free addresses in one subnet, for the tree. */
function hostUseText(use: SubnetHostUse | undefined): string {
  if (!use) return "";
  return `${plural(use.hosts, "host", "hosts")}, ${use.free} free`;
}

function SubnetTree({
  nodes,
  onJump,
  hostUse,
}: {
  nodes: OverviewNode[];
  onJump?: (target: IpPlanJump) => void;
  /** Address use per subnet, shown when the plan has host rows. */
  hostUse?: ReadonlyMap<string, SubnetHostUse> | null;
}) {
  return (
    <ul className="ipplan-tree">
      {nodes.map((node) => {
        const facts = subnetFacts(node.row);
        const label = node.row.prefix.trim() || "No prefix";
        const detail = [
          node.row.name.trim(),
          node.row.vlan.trim() ? `VLAN ${node.row.vlan.trim()}` : "",
          facts.usable ? `${facts.usable} usable` : "",
          hostUseText(hostUse?.get(node.row.id)),
          node.row.status.trim(),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li key={node.row.id}>
            <div className="ipplan-tree-row">
              {onJump ? (
                <button type="button" className="ipplan-link-button ipplan-mono" onClick={() => onJump({ table: "subnets", rowId: node.row.id, column: "prefix" })}>
                  {label}
                </button>
              ) : (
                <span className="ipplan-mono">{label}</span>
              )}
              {detail ? <span className="ipplan-tree-detail">{detail}</span> : null}
              {node.children.length > 0 ? <span className="ipplan-overlap-badge">Holds {node.children.length}</span> : null}
            </div>
            {node.children.length > 0 ? <SubnetTree nodes={node.children} onJump={onJump} hostUse={hostUse} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Outside the allocations, a subnet that holds smaller subnets gets its own
 * map. The other subnets stay in the tree.
 */
function OutsideMaps({
  nodes,
  doc,
  vrf,
  purposes,
  onJump,
  onFindFree,
  hostUse,
}: {
  nodes: OverviewNode[];
  doc: IpPlanDocument;
  vrf: string;
  purposes: readonly string[];
  onJump?: (target: IpPlanJump) => void;
  onFindFree?: (block: string, vrf: string) => void;
  hostUse?: ReadonlyMap<string, SubnetHostUse> | null;
}) {
  const holders = nodes.filter((node) => node.prefix && node.children.length > 0);
  const rest = nodes.filter((node) => !holders.includes(node));
  return (
    <>
      {holders.map((node) => (
        <div key={node.row.id} className="ipplan-map-holder">
          <span className="ipplan-mono ipplan-block-label">
            {node.prefix!.text}
            {node.row.name.trim() ? ` · ${node.row.name.trim()}` : ""}
          </span>
          <IpPlanUsageMap map={blockUsageMap(doc, node.prefix!, vrf)} purposes={purposes} onJump={onJump} onFindFree={onFindFree} />
        </div>
      ))}
      {rest.length > 0 ? <SubnetTree nodes={rest} onJump={onJump} hostUse={hostUse} /> : null}
    </>
  );
}

/**
 * The plan at a glance: counts, how full each allocation is, the subnets
 * nested by VRF and block, and every check that needs a look. A warning or a
 * prefix opens its row in the grid.
 */
export function IpPlanOverview({
  doc,
  presenting = false,
  mode = "tree",
  onModeChange,
  onJump,
  onFindFree,
  onChange,
  rackContext,
}: {
  doc: IpPlanDocument;
  presenting?: boolean;
  mode?: IpPlanOverviewMode;
  /** Shows the Tree and Map switch. */
  onModeChange?: (mode: IpPlanOverviewMode) => void;
  /** Open a row in its grid, or the Plan tab for a plan field. Leave out for a read-only picture, such as Present. */
  onJump?: (target: IpPlanJump) => void;
  /** Open Next free subnet for a block and VRF, from a free cell on the map. */
  onFindFree?: (block: string, vrf: string) => void;
  /** Saves a mute of the check warnings. Left out when the plan is read-only. */
  onChange?: (next: IpPlanDocument) => void;
  /** Device names and management addresses from the linked rack elevations, for the host checks. */
  rackContext?: HostCheckContext;
}) {
  const summary = useMemo(() => ipPlanSummary(doc), [doc]);
  const hostUse = useMemo(() => (doc.hosts.length > 0 ? subnetHostUse(doc) : null), [doc]);
  const overview = useMemo(() => ipPlanOverview(doc), [doc]);
  const purposes = useMemo(() => usagePurposes(doc), [doc]);
  const warnings = useMemo(() => validateIpPlan(doc, rackContext), [doc, rackContext]);
  const cards: { label: string; value: string; tone?: "warn" }[] = [
    { label: "Subnets", value: String(summary.subnets) },
    { label: "VLANs", value: String(summary.vlans) },
    ...(summary.hosts > 0 ? [{ label: "Hosts", value: String(summary.hosts) }] : []),
    { label: "IPv4 subnets", value: String(summary.ipv4) },
    { label: "IPv6 subnets", value: String(summary.ipv6) },
    { label: "VRFs", value: summary.vrfs.length > 0 ? String(summary.vrfs.length) : "Global only" },
    { label: "Allowed overlaps", value: String(summary.approvedOverlaps) },
  ];
  if (summary.unapprovedOverlaps > 0) cards.push({ label: "Overlaps to review", value: String(summary.unapprovedOverlaps), tone: "warn" });

  return (
    <div className={presenting ? "ipplan-overview is-presenting" : "ipplan-overview"}>
      <dl className="ipplan-cards" aria-label="Plan totals">
        {cards.map((card) => (
          <div key={card.label} className="ipplan-card" data-tone={card.tone}>
            <dt>{card.label}</dt>
            <dd>{card.value}</dd>
          </div>
        ))}
      </dl>
      {!presenting ? (
        <>
          <CheckWarnings
            doc={doc}
            count={warnings.length}
            title={`${plural(warnings.length, "check needs", "checks need")} a look. Choose one to open its row.`}
            className="ipplan-warnings"
            onChange={onChange}
          >
            <ul>
              {warnings.map((warning, index) => (
                <li key={`${warning.table ?? "plan"}-${warning.rowId ?? ""}-${index}`}>
                  {onJump ? (
                    <button
                      type="button"
                      className="ipplan-link-button"
                      onClick={() => onJump({ table: warning.table, rowId: warning.rowId, column: warning.column })}
                    >
                      {warning.message}
                    </button>
                  ) : (
                    warning.message
                  )}
                </li>
              ))}
            </ul>
          </CheckWarnings>
          {warnings.length === 0 && !documentWarningsMuted(doc) ? <p className="cable-hint">No checks need a look.</p> : null}
        </>
      ) : null}
      {onModeChange && overview.length > 0 ? (
        <div className="ipplan-overview-switch">
          <div className="view-toggle" role="group" aria-label="Address blocks view">
            <button type="button" className={mode === "tree" ? "active" : ""} aria-pressed={mode === "tree"} onClick={() => onModeChange("tree")}>
              Tree
            </button>
            <button type="button" className={mode === "map" ? "active" : ""} aria-pressed={mode === "map"} onClick={() => onModeChange("map")}>
              Map
            </button>
          </div>
        </div>
      ) : null}
      {overview.length === 0 ? (
        <p className="empty-state">No subnets yet. Add one on the Subnets tab, or fill the address blocks on the Plan tab.</p>
      ) : (
        overview.map((vrf) => (
          <section key={vrf.vrf || "__global__"} className="runbook-group ipplan-vrf" aria-label={vrf.vrf ? `VRF ${vrf.vrf}` : "Global table"}>
            <h3 className="runbook-group-title">{vrf.vrf ? `VRF ${vrf.vrf}` : "Global table"}</h3>
            {vrf.blocks.map((block) => {
              const use = allocationUse(block);
              return (
                <div key={block.label} className="ipplan-block">
                  <div className="ipplan-block-head">
                    <span className="ipplan-mono ipplan-block-label">{block.label}</span>
                    {use ? (
                      <span className="ipplan-block-use">
                        {formatCount(use.used)} of {formatCount(use.size)} addresses in subnets ({use.percent}%)
                      </span>
                    ) : null}
                  </div>
                  {use ? (
                    <div
                      className="ipplan-meter"
                      role="meter"
                      aria-label={`${block.label} use`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.min(100, use.percent)}
                    >
                      <span style={{ width: `${Math.min(100, use.percent)}%` }} />
                    </div>
                  ) : null}
                  {mode === "map" && block.allocation ? (
                    <IpPlanUsageMap map={blockUsageMap(doc, block.allocation, vrf.vrf)} purposes={purposes} onJump={onJump} onFindFree={onFindFree} />
                  ) : mode === "map" ? (
                    <OutsideMaps nodes={block.nodes} doc={doc} vrf={vrf.vrf} purposes={purposes} onJump={onJump} onFindFree={onFindFree} hostUse={hostUse} />
                  ) : (
                    <SubnetTree nodes={block.nodes} onJump={onJump} hostUse={hostUse} />
                  )}
                </div>
              );
            })}
          </section>
        ))
      )}
    </div>
  );
}
