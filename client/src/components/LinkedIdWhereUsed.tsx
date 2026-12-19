import { RunbookTargetUses } from "./RunbookTargetUses";
import { Link } from "react-router-dom";
import type { LinkedIdKind, LinkedIdUsage } from "../../../server/src/linkedIdUsage.ts";
import { LINKED_ID_WORDS } from "../lib/linkedIdChanges";
import { editorHref } from "../lib/topologyReturn";
import { cableMapEditHref } from "../lib/cablePaths";
import type { StrandCircuitUse } from "../../../server/src/strandCircuits.ts";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The fiber strands in the library's cable maps that carry this inventory's circuits. */
function StrandUses({ strands }: { strands: readonly StrandCircuitUse[] }) {
  return (
    <section className="runbook-group" aria-label="Fiber strands">
      <h3 className="runbook-group-title">Fiber strands</h3>
      {strands.length === 0 ? (
        <p className="cable-hint">
          No fiber strand in the library&apos;s cable maps carries a circuit from this inventory. Set a strand&apos;s Circuit on the{" "}
          <strong>Fiber strands</strong> tab of a cable map.
        </p>
      ) : (
        <>
          <p className="cable-hint">{plural(strands.length, "strand carries", "strands carry")} a circuit from this inventory.</p>
          <div className="cable-table-scroll">
            <table className="cable-table ipplan-use-table" data-testid="circuit-strand-uses">
              <thead>
                <tr>
                  <th scope="col">Circuit ID</th>
                  <th scope="col">Cable map</th>
                  <th scope="col">Fiber cable</th>
                  <th scope="col">Strand</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="visually-hidden">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {strands.map((use) => (
                  <tr key={`${use.path}:${use.trunkId}:${use.strand}`}>
                    <th scope="row" className="ipplan-mono">
                      {use.circuit}
                    </th>
                    <td>
                      {use.map || use.path} <span className="cable-path">{use.path}</span>
                    </td>
                    <td>{use.trunk}</td>
                    <td>{use.strand}</td>
                    <td>{use.status || "—"}</td>
                    <td>
                      <Link
                        to={cableMapEditHref(use.path)}
                        state={{ fiberCable: use.trunkId }}
                        aria-label={`Open strand ${use.strand} of ${use.trunk} in cable map`}
                      >
                        Open in cable map
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function DiagramLink({ path, usage }: { path: string; usage: LinkedIdUsage }) {
  const title = usage.diagrams.find((item) => item.path === path)?.title || path;
  return (
    <Link to={editorHref(path)} title={path}>
      {title}
    </Link>
  );
}

/**
 * The diagrams that link a cable map or circuit inventory, and the elements
 * in them that carry its IDs. The same panel as an IP plan's Where used.
 */
export function LinkedIdWhereUsed({
  kind,
  usage,
  loading = false,
  error = "",
  saved = true,
  onRefresh,
}: {
  kind: LinkedIdKind;
  usage: LinkedIdUsage | null;
  loading?: boolean;
  error?: string;
  /** False for a document that has no file yet: no diagram can link it. */
  saved?: boolean;
  onRefresh: () => void;
}) {
  const words = LINKED_ID_WORDS[kind];
  const entries = usage ? Object.entries(usage.ids) : [];
  const untagged = usage ? usage.diagrams.filter((item) => item.elements.length === 0) : [];
  const tagged = usage ? usage.diagrams.filter((item) => item.elements.length > 0) : [];
  const how =
    kind === "cable" ? (
      <>
        Open a diagram and choose <strong>Diagram tools → Add from cable map</strong>. Pick this map, then the cables and links. The
        diagram links the map, and the links carry <code>cable:</code> layer tags, so they show here.
      </>
    ) : (
      <>
        Open a diagram and choose <strong>Diagram tools → Add from circuit inventory</strong>. Pick this inventory, then the circuits
        and links. The diagram links the inventory, and the links carry <code>circuit:</code> layer tags, so they show here.
      </>
    );

  return (
    <section className="ipplan-where-used linked-use-panel" aria-label="Where used">
      <div className="cable-toolbar">
        <p className="cable-hint runbook-summary">
          {!saved
            ? `Save this ${words.document} first. A diagram links it by its path.`
            : usage
              ? usage.diagrams.length === 0
                ? `No diagram links this ${words.document} yet.`
                : `${plural(usage.diagrams.length, "diagram links", "diagrams link")} this ${words.document}.`
              : loading
                ? `Looking for diagrams that link this ${words.document}…`
                : ""}
        </p>
        <button type="button" className="btn" onClick={() => onRefresh()} disabled={loading || !saved}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {saved && usage && usage.diagrams.length === 0 ? (
        <div className="empty-state">
          <p>No diagram uses this {words.document} yet.</p>
          <p>{how}</p>
        </div>
      ) : null}
      {saved && usage && usage.diagrams.length > 0 ? (
        <>
          <section className="runbook-group" aria-label={`${words.ids} in diagrams`}>
            <h3 className="runbook-group-title">{words.ids}</h3>
            {entries.length === 0 ? (
              <p className="cable-hint">No element carries a {words.id} from this {words.document}.</p>
            ) : (
              <ul className="ipplan-use-list">
                {entries.map(([id, paths]) => (
                  <li key={id}>
                    <span className="ipplan-mono">{id}</span>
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
                    <Link to={editorHref(diagram.path)}>{diagram.title}</Link> <span className="cable-path">{diagram.path}</span>
                  </p>
                  <div className="cable-table-scroll">
                    <table className="cable-table ipplan-use-table">
                      <thead>
                        <tr>
                          <th scope="col">Element</th>
                          <th scope="col">Kind</th>
                          <th scope="col">{words.ids}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {diagram.elements.map((element) => (
                          <tr key={`${element.kind}:${element.ref}`}>
                            <th scope="row" className="ipplan-mono">
                              {element.ref}
                            </th>
                            <td>{element.kind === "node" ? "Node" : "Link"}</td>
                            <td className="ipplan-mono">{element.ids.join(", ")}</td>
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
              <p className="cable-hint">
                These diagrams link the {words.document}, but no element carries one of its {words.ids} yet.
              </p>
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
      {saved && usage && kind === "circuit" && usage.strands ? <StrandUses strands={usage.strands} /> : null}
      {saved && usage ? <RunbookTargetUses runbooks={usage.runbooks} /> : null}
    </section>
  );
}
