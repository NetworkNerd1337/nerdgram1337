import { useState } from "react";
import { Link } from "react-router-dom";
import type { DeviceDocumentUse, DeviceUsage } from "../../../server/src/deviceUsage.ts";
import { editorHref } from "../lib/diagramSearch";
import { libraryEditHref } from "../lib/circuitPaths";
import { KIND_LABELS, targetSearch } from "../lib/valueFindMatches";

/** Places linked for one document before the rest are only counted. */
const SHOWN_USES = 3;

function placeHref(doc: DeviceDocumentUse, index: number): string {
  const target = doc.uses[index]?.target;
  return doc.kind === "diagram" ? editorHref(doc.path, target?.line, "") : libraryEditHref(doc.path) + targetSearch(target);
}

/** The devices other documents name, each with links that open the row that names it. */
export function DeviceUses({ usage }: { usage: DeviceUsage }) {
  const [filter, setFilter] = useState("");
  const used = usage.devices.filter((device) => device.documents.length > 0);
  const needle = filter.trim().toLowerCase();
  const shown = needle ? used.filter((device) => `${device.name}\n${device.rack}`.toLowerCase().includes(needle)) : used;
  const unused = usage.devices.length - used.length;

  return (
    <section className="runbook-group" aria-label="Devices">
      <h3 className="runbook-group-title">Devices</h3>
      <p className="cable-hint">
        {used.length === 0
          ? "No other document names a device in this rack elevation yet. A device tag in a diagram, a cable end panel, a circuit's A or Z device, a plan host, or a runbook step target does."
          : `${used.length} of ${usage.devices.length} named ${usage.devices.length === 1 ? "device is" : "devices are"} used in other documents.${unused > 0 ? " The rest are not listed." : ""} Change a name on the Devices tab to rename it in those documents too.`}
      </p>
      {used.length > 8 ? (
        <label className="device-uses-filter">
          <span>Find device</span>
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
        </label>
      ) : null}
      {used.length > 0 && shown.length === 0 ? <p className="cable-hint">No used device matches.</p> : null}
      {shown.length > 0 ? (
        <div className="cable-table-scroll">
          <table className="cable-table ipplan-use-table device-uses-table" data-testid="rack-device-uses">
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">Rack</th>
                <th scope="col">Used in</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((device) => (
                <tr key={device.deviceId}>
                  <th scope="row" className="ipplan-mono">
                    {device.name}
                  </th>
                  <td>{device.rack || "—"}</td>
                  <td>
                    <ul className="device-uses-list">
                      {device.documents.map((doc) => {
                        const name = doc.name.trim() || doc.path;
                        const more = doc.count - Math.min(doc.uses.length, SHOWN_USES);
                        return (
                          <li key={doc.path}>
                            <span className="device-uses-doc" title={doc.path}>
                              {name} <span className="ipplan-use-count">{KIND_LABELS[doc.kind]}</span>
                            </span>
                            <span className="ipplan-use-links">
                              {doc.uses.slice(0, SHOWN_USES).map((use, index) => (
                                <Link key={`${use.where}:${use.field}:${index}`} to={placeHref(doc, index)} aria-label={`Open ${name} at ${use.where}, ${use.field}`}>
                                  {use.where} · {use.field}
                                </Link>
                              ))}
                              {more > 0 ? <span className="ipplan-use-count">+{more} more</span> : null}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {device.shared && device.documents.some((doc) => !doc.suggested && doc.kind !== "racks") ? (
                      <p className="cable-hint">Another rack has a device with this name. A document that does not say which rack is listed under both.</p>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
