import { useEffect, useState } from "react";
import { RunbookTargetUses } from "../components/RunbookTargetUses";
import { SiteUses } from "../components/SiteUses";
import { Link } from "react-router-dom";
import { api } from "../api";
import { cableMapEditHref } from "../lib/cablePaths";
import { DeviceUses } from "./DeviceUses";
import type { DeviceUsage } from "../../../server/src/deviceUsage.ts";
import type { RackCableUse } from "../../../server/src/cableMap/rackCheck.ts";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

type Loaded = { key: string; use: RackCableUse | null; error: string };

/**
 * The documents that name this rack elevation's devices, the cable maps that
 * link it, and the ports they land on each patch panel. `path` is blank for a
 * rack elevation with no file yet.
 */
export function RackCableWhereUsed({
  path,
  devices = null,
  devicesError = "",
  onRefresh,
}: {
  path: string;
  devices?: DeviceUsage | null;
  devicesError?: string;
  /** Read the device uses again, with the cable maps. */
  onRefresh?: () => void;
}) {
  const [tick, setTick] = useState(0);
  const key = path ? `${path}\n${tick}` : "";
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!key) return;
    const file = key.slice(0, key.lastIndexOf("\n"));
    let cancelled = false;
    api.readRackCableUse(file).then(
      (use) => {
        if (!cancelled) setLoaded({ key, use, error: "" });
      },
      (err: unknown) => {
        if (!cancelled) setLoaded({ key, use: null, error: err instanceof Error && err.message ? err.message : "The cable maps could not be read." });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);
  const loading = Boolean(key) && loaded?.key !== key;
  // Keep the last answer for this file on screen while Refresh reads again.
  const shown = loaded && path && loaded.key.startsWith(`${path}\n`) ? loaded : null;
  const use = shown?.use ?? null;

  return (
    <section className="ipplan-where-used linked-use-panel" aria-label="Where used">
      <div className="cable-toolbar">
        <p className="cable-hint runbook-summary">
          {!path
            ? "Save this rack elevation first. A cable map links it by its path."
            : use
              ? use.maps.length === 0
                ? "No cable map links this rack elevation yet."
                : `${plural(use.maps.length, "cable map links", "cable maps link")} this rack elevation.`
              : loading
                ? "Looking for cable maps that link this rack elevation…"
                : ""}
        </p>
        <button type="button" className="btn" onClick={() => {
            setTick((value) => value + 1);
            onRefresh?.();
          }} disabled={loading || !path}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {shown?.error ? (
        <div className="error-banner" role="alert">
          {shown.error}
        </div>
      ) : null}
      {devicesError ? (
        <div className="error-banner" role="alert">
          {devicesError}
        </div>
      ) : null}
      {path && devices ? <DeviceUses usage={devices} /> : null}
      {path && use && use.maps.length === 0 ? (
        <div className="empty-state">
          <p>No cable map uses this rack elevation yet.</p>
          <p>
            Open a cable map and choose <strong>Rack elevations</strong> on the Schedule tab. Pick this rack elevation. The schedule
            checks each run&apos;s rack and RU against it, and the patch panel ports the map uses show here.
          </p>
        </div>
      ) : null}
      {path && use && use.maps.length > 0 ? (
        <>
          <section className="runbook-group" aria-label="Cable maps">
            <h3 className="runbook-group-title">Cable maps</h3>
            <ul className="ipplan-use-list">
              {use.maps.map((map) => (
                <li key={map.path}>
                  <Link to={cableMapEditHref(map.path)}>{map.name || map.path}</Link> <span className="cable-path">{map.path}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="runbook-group" aria-label="Patch panels">
            <h3 className="runbook-group-title">Patch panels</h3>
            {use.panels.length === 0 ? (
              <p className="cable-hint">
                This rack elevation has no device with the role <strong>Patch panel</strong>.
              </p>
            ) : (
              <div className="cable-table-scroll">
                <table className="cable-table ipplan-use-table" data-testid="rack-panel-ports">
                  <thead>
                    <tr>
                      <th scope="col">Patch panel</th>
                      <th scope="col">Rack</th>
                      <th scope="col">RU</th>
                      <th scope="col">Ports in use</th>
                      <th scope="col">Cable maps</th>
                    </tr>
                  </thead>
                  <tbody>
                    {use.panels.map((panel) => (
                      <tr key={panel.deviceId}>
                        <th scope="row" className="ipplan-mono">
                          {panel.name || panel.deviceId}
                        </th>
                        <td>{panel.rack || "—"}</td>
                        <td>{panel.units || "—"}</td>
                        <td>
                          {plural(panel.ports.length, "port", "ports")}
                          {panel.ports.length > 0 ? (
                            <>
                              {" "}
                              <span className="cable-path">{panel.ports.join(", ")}</span>
                            </>
                          ) : null}
                        </td>
                        <td>
                          {panel.maps.length === 0 ? (
                            "—"
                          ) : (
                            <span className="ipplan-use-links">
                              {panel.maps.map((map) => (
                                <Link
                                  key={map.path}
                                  to={cableMapEditHref(map.path)}
                                  aria-label={`Open ${map.name || map.path} in cable map, ${plural(map.ports, "port", "ports")} on ${panel.name || panel.deviceId}`}
                                >
                                  {map.name || map.path} ({map.ports})
                                </Link>
                              ))}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
      {path && use ? <RunbookTargetUses runbooks={use.runbooks} /> : null}
      {path ? <SiteUses path={path} usage={use} /> : null}
    </section>
  );
}
