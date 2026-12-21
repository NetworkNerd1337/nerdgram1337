import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ImpactPlace, ImpactReport } from "../../../server/src/impact.ts";
import { placeHref } from "../lib/impactLinks";
import { KIND_LABELS } from "../lib/valueFindMatches";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Places linked in one cell before the rest are only counted. */
const SHOWN_PLACES = 3;

function Open({ place, label, children }: { place: ImpactPlace; label: string; children: ReactNode }) {
  return (
    <Link to={placeHref(place)} aria-label={label}>
      {children}
    </Link>
  );
}

function Section({ title, empty, total, columns, children }: { title: string; empty: string; total: number; columns: string[]; children: ReactNode[] }) {
  return (
    <section className="runbook-group" aria-label={title}>
      <h2 className="runbook-group-title">
        {title} <span className="ipplan-use-count">{total}</span>
      </h2>
      {total === 0 ? (
        <p className="cable-hint">{empty}</p>
      ) : (
        <>
          <div className="cable-table-scroll">
            <table className="cable-table ipplan-use-table">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>{children}</tbody>
            </table>
          </div>
          {total > children.length ? <p className="cable-hint">The first {children.length} of {total} are listed.</p> : null}
        </>
      )}
    </section>
  );
}

/** What depends on the subject, one table for each kind of thing. */
export function ImpactReportView({ report }: { report: ImpactReport }) {
  const { totals, subject } = report;
  return (
    <>
      <section className="health-strip impact-totals" aria-label="Totals">
        <span>{plural(totals.devices, "device", "devices")}</span>
        <span>{plural(totals.circuits, subject.kind === "circuit" ? "other circuit" : "circuit", subject.kind === "circuit" ? "other circuits" : "circuits")}</span>
        <span>{plural(totals.cabling, "cable", "cables")}</span>
        {subject.kind === "device" ? <span>{plural(totals.addresses, "address", "addresses")}</span> : null}
        <span>{plural(totals.documents, "document", "documents")}</span>
      </section>
      {report.notes.length > 0 ? (
        <div className="cable-note impact-notes">
          {report.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}
      <Section title="Devices" empty="No other device loses a recorded connection." total={totals.devices} columns={["Device", "Rack", "Loses", "Other cables"]}>
        {report.devices.map((device, index) => (
          <tr key={`${device.name}:${device.rack}:${index}`}>
            <th scope="row" className="ipplan-mono">
              {device.place ? (
                <Open place={device.place} label={`Open ${device.name} in rack elevation`}>
                  {device.name}
                </Open>
              ) : (
                device.name
              )}
            </th>
            <td>{device.rack || "—"}</td>
            <td>
              <span className="ipplan-use-links">
                {device.lost.slice(0, SHOWN_PLACES).map((item, at) => (
                  <Open key={`${item.where}:${item.port}:${at}`} place={item.place} label={`Open ${item.where}`}>
                    {item.where}
                    {item.port ? ` on ${item.port}` : ""}
                  </Open>
                ))}
                {device.lostCount > SHOWN_PLACES ? <span className="ipplan-use-count">+{device.lostCount - SHOWN_PLACES} more</span> : null}
              </span>
            </td>
            <td>{device.keeps === 0 ? <strong>None recorded</strong> : `Keeps ${device.keeps}`}</td>
          </tr>
        ))}
      </Section>
      <Section
        title={subject.kind === "circuit" ? "Other circuits" : "Circuits"}
        empty={subject.kind === "circuit" ? "No other circuit shares this cabling." : "No recorded circuit is affected."}
        total={totals.circuits}
        columns={["Circuit", "Carrier", "Status", "A end", "Z end", "Why", "Listed in"]}
      >
        {report.circuits.map((circuit, index) => (
          <tr key={`${circuit.id}:${index}`}>
            <th scope="row" className="ipplan-mono">
              <Open place={circuit.place} label={`Open circuit ${circuit.id}`}>
                {circuit.id}
              </Open>
            </th>
            <td>{circuit.carrier || "—"}</td>
            <td>{circuit.status || "—"}</td>
            <td>{circuit.a || "—"}</td>
            <td>{circuit.z || "—"}</td>
            <td>{circuit.why}</td>
            <td>{circuit.listed ? circuit.document : "No circuit inventory"}</td>
          </tr>
        ))}
      </Section>
      <Section title="Cabling" empty="No cable is recorded here." total={totals.cabling} columns={["Cable", "A end", "Z end", "Status", "Cable map"]}>
        {report.cabling.map((cable, index) => (
          <tr key={`${cable.place.path}:${cable.where}:${index}`}>
            <th scope="row">
              <Open place={cable.place} label={`Open ${cable.where} in cable map`}>
                {cable.where}
              </Open>
              {cable.direct ? null : <span className="impact-aside">Further along the path</span>}
            </th>
            <td>{cable.from || "—"}</td>
            <td>{cable.to || "—"}</td>
            <td>{cable.status || "—"}</td>
            <td>{cable.document}</td>
          </tr>
        ))}
      </Section>
      {subject.kind === "device" ? (
        <Section title="Addresses" empty="No IP and VLAN plan lists a host on this device." total={totals.addresses} columns={["Address", "Hostname", "Interface", "Plan"]}>
          {report.addresses.map((item, index) => (
            <tr key={`${item.place.path}:${item.address}:${index}`}>
              <th scope="row" className="ipplan-mono">
                <Open place={item.place} label={`Open ${item.address} in IP and VLAN plan`}>
                  {item.address || "No address"}
                </Open>
              </th>
              <td>{item.hostname || "—"}</td>
              <td>{item.interface || "—"}</td>
              <td>{item.document}</td>
            </tr>
          ))}
        </Section>
      ) : null}
      <Section title="Documents to check" empty="No diagram tag or open change runbook step names any of this." total={totals.documents} columns={["Document", "Kind", "Names it at"]}>
        {report.documents.map((doc) => (
          <tr key={doc.path}>
            <th scope="row">{doc.name}</th>
            <td>{KIND_LABELS[doc.kind]}</td>
            <td>
              <span className="ipplan-use-links">
                {doc.uses.slice(0, SHOWN_PLACES).map((use, at) => (
                  <Open key={`${use.where}:${use.names}:${at}`} place={{ kind: doc.kind, path: doc.path, target: use.target }} label={`Open ${doc.name} at ${use.where}, ${use.names}`}>
                    {use.where} · {use.names}
                  </Open>
                ))}
                {doc.count > SHOWN_PLACES ? <span className="ipplan-use-count">+{doc.count - SHOWN_PLACES} more</span> : null}
              </span>
            </td>
          </tr>
        ))}
      </Section>
    </>
  );
}
