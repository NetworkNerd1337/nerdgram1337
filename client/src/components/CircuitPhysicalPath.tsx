import { Link } from "react-router-dom";
import type { Circuit } from "../../../server/src/circuits/model.ts";
import { circuitKey, type RunCircuitUse, type StrandCircuitUse } from "../../../server/src/strandCircuits.ts";
import { cableMapEditHref } from "../lib/cablePaths";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** One end of a circuit as the inventory records it: site, demarc, then device and port. */
function circuitEndText(circuit: Pick<Circuit, "aSite" | "aDemarc" | "aDevice" | "aPort">): string {
  const device = [circuit.aDevice, circuit.aPort].map((part) => part.trim()).filter(Boolean).join(" ");
  return [circuit.aSite, circuit.aDemarc, device].map((part) => part.trim()).filter(Boolean).join(" · ");
}

function zEndText(circuit: Circuit): string {
  return circuitEndText({ aSite: circuit.zSite, aDemarc: circuit.zDemarc, aDevice: circuit.zDevice, aPort: circuit.zPort });
}

function lossText(loss: number | null): string {
  return loss === null ? "" : `${loss} dB`;
}

type PathGroup = { key: string; id: string; circuit?: Circuit; runs: RunCircuitUse[]; strands: StrandCircuitUse[] };

/** Circuits in inventory order, each with the runs and strands that carry it. */
function physicalPathGroups(
  runs: readonly RunCircuitUse[],
  strands: readonly StrandCircuitUse[],
  circuits: readonly Circuit[],
): PathGroup[] {
  const groups = new Map<string, PathGroup>();
  const groupFor = (id: string) => {
    const key = circuitKey(id);
    let group = groups.get(key);
    if (!group) {
      group = { key, id, runs: [], strands: [] };
      groups.set(key, group);
    }
    return group;
  };
  for (const run of runs) groupFor(run.circuit).runs.push(run);
  for (const strand of strands) groupFor(strand.circuit).strands.push(strand);
  const order = new Map<string, number>();
  circuits.forEach((circuit, index) => {
    const key = circuitKey(circuit.circuitId);
    if (!key || order.has(key)) return;
    order.set(key, index);
    const group = groups.get(key);
    if (group) group.circuit = circuit;
  });
  return [...groups.values()].sort((a, b) => {
    const left = order.get(a.key) ?? Number.MAX_SAFE_INTEGER;
    const right = order.get(b.key) ?? Number.MAX_SAFE_INTEGER;
    return left - right || a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}

function MapCell({ path, map }: { path: string; map: string }) {
  return (
    <td>
      {map || path} <span className="cable-path">{path}</span>
    </td>
  );
}

/**
 * Where each of an inventory's circuits physically runs: the cable runs and
 * fiber strands in the library's cable maps that carry it, with their ends
 * and the splice points between them.
 */
export function CircuitPhysicalPath({
  runs,
  strands,
  circuits,
}: {
  runs: readonly RunCircuitUse[];
  strands: readonly StrandCircuitUse[];
  /** The inventory's own circuits, for each circuit's A and Z ends and its order. */
  circuits: readonly Circuit[];
}) {
  const groups = physicalPathGroups(runs, strands, circuits);
  return (
    <section className="runbook-group" aria-label="Physical path">
      <h3 className="runbook-group-title">Physical path</h3>
      {groups.length === 0 ? (
        <p className="cable-hint">
          No cable run or fiber strand in the library&apos;s cable maps carries a circuit from this inventory. Set a run&apos;s{" "}
          <strong>Circuit</strong> on the <strong>Schedule</strong> tab of a cable map, or a strand&apos;s on the{" "}
          <strong>Fiber strands</strong> tab.
        </p>
      ) : (
        <>
          <p className="cable-hint">
            {plural(groups.length, "circuit has", "circuits have")} a physical path: {plural(runs.length, "cable run", "cable runs")} and{" "}
            {plural(strands.length, "fiber strand", "fiber strands")}.
          </p>
          {groups.map((group) => {
            const aEnd = group.circuit ? circuitEndText(group.circuit) : "";
            const zEnd = group.circuit ? zEndText(group.circuit) : "";
            return (
              <div key={group.key} className="ipplan-use-diagram circuit-path-group" data-testid="circuit-path-group">
                <p className="ipplan-use-diagram-title circuit-path-title">
                  <span className="ipplan-mono">{group.id}</span>
                  {aEnd || zEnd ? (
                    <span className="circuit-path-ends">
                      <span>
                        <span className="circuit-path-side">A</span> {aEnd || "—"}
                      </span>
                      <span aria-hidden="true">→</span>
                      <span>
                        <span className="circuit-path-side">Z</span> {zEnd || "—"}
                      </span>
                    </span>
                  ) : null}
                </p>
                <div className="cable-table-scroll">
                  <table className="cable-table ipplan-use-table circuit-path-table" data-testid="circuit-path-uses">
                    <thead>
                      <tr>
                        <th scope="col">Carried by</th>
                        <th scope="col">Cable map</th>
                        <th scope="col">A end</th>
                        <th scope="col">Splice points</th>
                        <th scope="col">Z end</th>
                        <th scope="col">Status</th>
                        <th scope="col">
                          <span className="visually-hidden">Open</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.runs.map((use) => (
                        <tr key={`run:${use.path}:${use.runId}`}>
                          <th scope="row">
                            Cable <span className="ipplan-mono">{use.label}</span>
                            {use.via ? (
                              <span className="circuit-path-via">
                                via strand {use.via.strand} of {use.via.trunk}
                              </span>
                            ) : null}
                          </th>
                          <MapCell path={use.path} map={use.map} />
                          <td>{use.from || "—"}</td>
                          <td>—</td>
                          <td>{use.to || "—"}</td>
                          <td>{use.status || "—"}</td>
                          <td>
                            <Link to={cableMapEditHref(use.path)} state={{ cableRun: use.label }} aria-label={`Open cable ${use.label} in cable map`}>
                              Open in cable map
                            </Link>
                          </td>
                        </tr>
                      ))}
                      {group.strands.map((use) => {
                        const loss = lossText(use.route.totalLoss);
                        return (
                          <tr key={`strand:${use.path}:${use.trunkId}:${use.strand}`}>
                            <th scope="row">
                              Strand {use.strand} of {use.trunk}
                            </th>
                            <MapCell path={use.path} map={use.map} />
                            <td>{use.route.from || "—"}</td>
                            <td>
                              {use.route.splices.length > 0 ? use.route.splices.join(" → ") : "None"}
                              {loss ? <span className="circuit-path-via">{loss} total</span> : null}
                            </td>
                            <td>{use.route.to || "—"}</td>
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
