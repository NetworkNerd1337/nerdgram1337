import { RunbookTargetUses } from "../components/RunbookTargetUses";
import { SiteUses } from "../components/SiteUses";
import { Link } from "react-router-dom";
import type { IpPlanUsage } from "../../../server/src/ipplans/links.ts";
import { racksEditHref } from "../lib/rackPaths";
import { editorHref } from "../lib/topologyReturn";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function DiagramLink({ path, usage }: { path: string; usage: IpPlanUsage }) {
  const title = usage.diagrams.find((item) => item.path === path)?.title || path;
  return (
    <Link to={editorHref(path)} title={path}>
      {title}
    </Link>
  );
}

/**
 * The diagrams that link this plan, and the elements in them that carry its
 * VLANs and subnets. Read from the library each time the plan opens or saves.
 */
export function IpPlanWhereUsed({
  usage,
  loading = false,
  error = "",
  onRefresh,
  path,
}: {
  usage: IpPlanUsage | null;
  loading?: boolean;
  error?: string;
  onRefresh: () => void;
  /** The plan's library path. Blank when it has no file yet. */
  path: string;
}) {
  const vlanEntries = usage ? Object.entries(usage.vlans).sort((a, b) => Number(a[0]) - Number(b[0])) : [];
  const subnetEntries = usage ? Object.entries(usage.subnets).sort((a, b) => a[0].localeCompare(b[0])) : [];
  const untagged = usage ? usage.diagrams.filter((item) => item.elements.length === 0) : [];
  const ports = [...(usage?.documents ?? [])].sort((a, b) => Number(a.id) - Number(b.id));
  const tagged = usage ? usage.diagrams.filter((item) => item.elements.length > 0) : [];

  return (
    <div className="ipplan-where-used">
      <div className="cable-toolbar">
        <p className="cable-hint runbook-summary">
          {usage
            ? usage.diagrams.length === 0
              ? "No diagram links this plan yet."
              : `${plural(usage.diagrams.length, "diagram links", "diagrams link")} this plan.`
            : loading
              ? "Looking for diagrams that link this plan…"
              : ""}
        </p>
        <button type="button" className="btn" onClick={() => onRefresh()} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {usage && usage.diagrams.length === 0 ? (
        <div className="empty-state">
          <p>No diagram uses this plan yet.</p>
          <p>
            Open a diagram and choose <strong>Diagram tools → Add from IP plan</strong>. Pick this plan, then the VLANs and
            subnets to add. The diagram links the plan, and the elements carry <code>vlan:</code> and <code>subnet:</code> layer
            tags, so they show here.
          </p>
        </div>
      ) : null}
      {usage && usage.diagrams.length > 0 ? (
        <>
          <section className="runbook-group" aria-label="VLANs in diagrams">
            <h3 className="runbook-group-title">VLANs</h3>
            {vlanEntries.length === 0 ? (
              <p className="cable-hint">No element carries a VLAN from this plan.</p>
            ) : (
              <ul className="ipplan-use-list">
                {vlanEntries.map(([id, paths]) => (
                  <li key={id}>
                    <span className="ipplan-mono">VLAN {id}</span>
                    <span className="ipplan-use-count">{plural(paths.length, "diagram", "diagrams")}</span>
                    <span className="ipplan-use-links">
                      {paths.map((path) => (
                        <DiagramLink key={path} path={path} usage={usage} />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="runbook-group" aria-label="Subnets in diagrams">
            <h3 className="runbook-group-title">Subnets</h3>
            {subnetEntries.length === 0 ? (
              <p className="cable-hint">No element carries a subnet from this plan.</p>
            ) : (
              <ul className="ipplan-use-list">
                {subnetEntries.map(([prefix, paths]) => (
                  <li key={prefix}>
                    <span className="ipplan-mono">{prefix}</span>
                    <span className="ipplan-use-count">{plural(paths.length, "diagram", "diagrams")}</span>
                    <span className="ipplan-use-links">
                      {paths.map((path) => (
                        <DiagramLink key={path} path={path} usage={usage} />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {tagged.length > 0 ? (
            <section className="runbook-group" aria-label="Elements by diagram">
              <h3 className="runbook-group-title">Elements by diagram</h3>
              {tagged.map((diagram) => (
                <div key={diagram.path} className="ipplan-use-diagram">
                  <p className="ipplan-use-diagram-title">
                    <Link to={editorHref(diagram.path)}>{diagram.title}</Link>{" "}
                    <span className="cable-path">{diagram.path}</span>
                  </p>
                  <div className="cable-table-scroll">
                    <table className="cable-table ipplan-use-table">
                      <thead>
                        <tr>
                          <th scope="col">Element</th>
                          <th scope="col">Kind</th>
                          <th scope="col">VLANs</th>
                          <th scope="col">Subnets</th>
                        </tr>
                      </thead>
                      <tbody>
                        {diagram.elements.map((element) => (
                          <tr key={`${element.kind}:${element.ref}`}>
                            <th scope="row" className="ipplan-mono">
                              {element.ref}
                            </th>
                            <td>{element.kind === "node" ? "Node" : "Link"}</td>
                            <td>{element.vlans.join(", ")}</td>
                            <td className="ipplan-mono">{element.subnets.join(", ")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </section>
          ) : null}
          {untagged.length > 0 ? (
            <section className="runbook-group" aria-label="Linked, no tagged elements">
              <h3 className="runbook-group-title">Linked, no tagged elements</h3>
              <p className="cable-hint">These diagrams link the plan, but no element carries one of its VLANs or subnets yet.</p>
              <ul className="ipplan-use-list">
                {untagged.map((diagram) => (
                  <li key={diagram.path}>
                    <Link to={editorHref(diagram.path)}>{diagram.title}</Link>
                    <span className="cable-path">{diagram.path}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
      {ports.length > 0 ? (
        <section className="runbook-group" aria-label="VLANs on rack ports">
          <h3 className="runbook-group-title">VLANs on rack ports</h3>
          <ul className="ipplan-use-list">
            {ports.map((use) => (
              <li key={`${use.path}:${use.id}`}>
                <span className="ipplan-mono">VLAN {use.id}</span>
                <span className="ipplan-use-count">{plural(use.ports ?? 0, "port", "ports")}</span>
                <span className="ipplan-use-links">
                  <Link to={racksEditHref(use.path)} title={use.path}>
                    {use.name}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {usage ? <RunbookTargetUses runbooks={usage.runbooks} /> : null}
      {usage && path ? <SiteUses path={path} usage={usage} /> : null}
    </div>
  );
}
