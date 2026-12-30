import { useEffect, useId, useMemo, useState } from "react";
import { api } from "../api";
import { Modal } from "../components/Modal";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { emptyRowChoice, type RowChoice, type SiteLink } from "../../../server/src/sites/model.ts";
import {
  circuitLabel,
  circuitMatches,
  planRows,
  selectCircuits,
  subnetLabel,
  subnetMatches,
  vlanLabel,
  type RowReason,
} from "../../../server/src/sites/rows.ts";
import { namesFromText, setRowIncluded, setVlanIncluded } from "../lib/siteRows";

/** Rows drawn at once in each table. The rest are found with the filter. */
const SHOWN = 300;

type Loaded = { kind: "circuits"; document: CircuitInventoryDocument } | { kind: "ipplans"; document: IpPlanDocument };

/** One row of the preview, the same shape for circuits, subnets, and VLANs. */
type PreviewRow = {
  id: string;
  label: string;
  cells: string[];
  on: boolean;
  why: string;
  /** A VLAN that an included subnet uses comes along and cannot be cleared. */
  fixed?: boolean;
  matches: boolean;
};

const WHY: Record<RowReason, string> = { matched: "Matches a site name", added: "Added by hand", omitted: "Left out by hand", none: "" };

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

/**
 * Include: the whole document, or only the rows that belong to this site. Rows
 * come from site names, from ticks, or from both. The choice is saved in the
 * package and never changes the shared document.
 */
export function SiteRowsDialog({
  link,
  kind,
  name,
  siteName,
  startWithRows = false,
  onClose,
  onSave,
}: {
  link: SiteLink;
  kind: "circuits" | "ipplans";
  name: string;
  /** The package's site name, which a new choice matches first. */
  siteName: string;
  /** Opened from the hint that only some rows match. */
  startWithRows?: boolean;
  onClose: () => void;
  onSave: (rows: RowChoice | null) => void;
}) {
  const baseId = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [partial, setPartial] = useState(startWithRows || link.rows !== undefined);
  const [choice, setChoice] = useState<RowChoice>(() => link.rows ?? emptyRowChoice([siteName]));
  const [names, setNames] = useState(() => (link.rows ?? emptyRowChoice([siteName])).match.join("\n"));
  const [query, setQuery] = useState("");
  const [onlyOn, setOnlyOn] = useState(false);

  useEffect(() => {
    let dead = false;
    const read: Promise<Loaded> =
      kind === "circuits"
        ? api.readCircuitInventory(link.path).then((file) => ({ kind, document: file.document }))
        : api.readIpPlan(link.path).then((file) => ({ kind, document: file.document }));
    read.then(
      (value) => {
        if (!dead) setLoaded(value);
      },
      (err: unknown) => {
        if (!dead) setError(err instanceof Error ? err.message : "Could not open that document.");
      },
    );
    return () => {
      dead = true;
    };
  }, [kind, link.path]);

  const preview = useMemo(() => {
    if (!loaded) return null;
    if (loaded.kind === "circuits") {
      const selection = selectCircuits(loaded.document, choice);
      const rows = loaded.document.circuits.map((row): PreviewRow => {
        const reason = selection.reasons.get(row.id) ?? "none";
        return {
          id: row.id,
          label: circuitLabel(row),
          cells: [row.circuitId, row.carrier, row.bandwidth, row.aSite, row.zSite],
          on: selection.ids.has(row.id),
          why: WHY[reason],
          matches: circuitMatches(row, choice.match),
        };
      });
      return { chosen: selection.ids.size, total: rows.length, lost: selection.lost, rows, vlans: [] as PreviewRow[], hosts: 0, vlansOn: 0 };
    }
    const selection = planRows(loaded.document, choice);
    const rows = loaded.document.subnets.map(
      (row): PreviewRow => ({
        id: row.id,
        label: subnetLabel(row),
        cells: [row.prefix, row.name, row.vlan, row.vrf, row.location],
        on: selection.subnets.ids.has(row.id),
        why: WHY[selection.subnets.reasons.get(row.id) ?? "none"],
        matches: subnetMatches(row, choice.match),
      }),
    );
    const vlans = loaded.document.vlans.map((row): PreviewRow => {
      const used = selection.usedVlanIds.has(row.id);
      const on = selection.vlanIds.has(row.id);
      return {
        id: row.id,
        label: vlanLabel(row),
        cells: [row.vlanId, row.name, row.vrf, row.purpose],
        on,
        fixed: used,
        why: used ? "Used by an included subnet" : on ? "Added by hand" : "",
        matches: false,
      };
    });
    return { chosen: selection.subnets.ids.size, total: rows.length, lost: selection.lost, rows, vlans, hosts: selection.hostIds.size, vlansOn: selection.vlanIds.size };
  }, [choice, loaded]);

  const noun = kind === "circuits" ? "circuit" : "subnet";
  const matchOn = kind === "circuits" ? "A site or Z site" : "Location";
  const words = query.trim().toLowerCase();
  const visible = (rows: readonly PreviewRow[]) =>
    rows.filter((row) => (!onlyOn || row.on) && (!words || row.cells.some((cell) => cell.toLowerCase().includes(words))));

  const table = (title: string, headings: string[], rows: readonly PreviewRow[], one: string, onToggle: (row: PreviewRow, on: boolean) => void) => {
    const listed = visible(rows);
    return (
      <section aria-label={title} className="site-rows-part">
        <h3>{title}</h3>
        {listed.length === 0 ? (
          <p className="dialog-note">{rows.length === 0 ? `This document has no ${one}s.` : `No ${one}s to list.`}</p>
        ) : (
          <div className="cable-table-scroll">
            <table className="cable-table site-table">
              <thead>
                <tr>
                  <th scope="col">Include</th>
                  {headings.map((heading) => (
                    <th key={heading} scope="col">
                      {heading}
                    </th>
                  ))}
                  <th scope="col">Why</th>
                </tr>
              </thead>
              <tbody>
                {listed.slice(0, SHOWN).map((row) => (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={row.on}
                        disabled={row.fixed}
                        aria-label={`Include ${row.label || `unnamed ${one}`}`}
                        onChange={(event) => onToggle(row, event.target.checked)}
                      />
                    </td>
                    {row.cells.map((cell, index) => (
                      <td key={index}>{cell}</td>
                    ))}
                    <td>{row.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {listed.length > SHOWN ? <p className="dialog-note">The first {SHOWN} are listed. Filter the rows to see others.</p> : null}
      </section>
    );
  };

  return (
    <Modal
      title={`Include from ${name}`}
      className="wide site-dialog"
      confirmLabel="Save choice"
      confirmDisabled={partial && !preview}
      onClose={onClose}
      onConfirm={() => onSave(partial ? choice : null)}
      footer={
        partial && preview ? (
          <p className="site-rows-count" role="status">
            <strong>
              {preview.chosen} of {plural(preview.total, noun)}
            </strong>
            {kind === "ipplans" ? ` · ${plural(preview.vlansOn, "VLAN")} · ${plural(preview.hosts, "host")}` : ""}
            {preview.chosen === 0 ? `. Nothing matches, so no ${noun}s are shown or exported.` : ""}
          </p>
        ) : null
      }
    >
      <fieldset className="site-choices">
        <legend className="visually-hidden">What to include</legend>
        <label className={partial ? "site-choice" : "site-choice is-selected"}>
          <input type="radio" name={`${baseId}-include`} checked={!partial} onChange={() => setPartial(false)} />
          <span>
            <strong>Whole document</strong>
            <span>For a document that covers only this site.</span>
          </span>
        </label>
        <label className={partial ? "site-choice is-selected" : "site-choice"}>
          <input type="radio" name={`${baseId}-include`} checked={partial} onChange={() => setPartial(true)} />
          <span>
            <strong>Only this site&apos;s rows</strong>
            <span>For a document that several sites share. The document itself is not changed.</span>
          </span>
        </label>
      </fieldset>
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {partial && !preview && !error ? <p className="dialog-note">Opening {name}…</p> : null}
      {partial && preview ? (
        <>
          <label htmlFor={`${baseId}-names`}>
            Site names to match, one on each line
            <textarea
              id={`${baseId}-names`}
              rows={3}
              value={names}
              onChange={(event) => {
                setNames(event.target.value);
                setChoice((current) => ({ ...current, match: namesFromText(event.target.value) }));
              }}
            />
          </label>
          <p className="dialog-note">
            A {noun} is included when its {matchOn} is one of these names. Capital letters do not matter. A {noun} added to
            the document later is included when it matches.
            {kind === "ipplans" ? " The hosts in the included subnets, and the VLANs those subnets use, come along." : ""} Tick or
            clear a row to choose it by hand.
          </p>
          {preview.lost.length > 0 ? (
            <div className="editor-banner" role="status">
              <div>
                {preview.lost.length === 1 ? "A row picked by hand is" : `${preview.lost.length} rows picked by hand are`} not in this document any more:{" "}
                {preview.lost
                  .slice(0, 5)
                  .map((pick) => pick.label || "a row with no name")
                  .join(", ")}
                {preview.lost.length > 5 ? ", and more" : ""}.
              </div>
              <div className="editor-banner-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const gone = new Set(preview.lost.map((pick) => pick.id));
                    setChoice((current) => ({
                      ...current,
                      add: current.add.filter((pick) => !gone.has(pick.id)),
                      vlans: current.vlans.filter((pick) => !gone.has(pick.id)),
                    }));
                  }}
                >
                  Forget {preview.lost.length === 1 ? "it" : "them"}
                </button>
              </div>
            </div>
          ) : null}
          <div className="site-picker-filters">
            <label htmlFor={`${baseId}-filter`} className="site-picker-find">
              Filter the rows
              <input id={`${baseId}-filter`} value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <label className="sync-check">
              <input type="checkbox" checked={onlyOn} onChange={(event) => setOnlyOn(event.target.checked)} />
              Show only included rows
            </label>
          </div>
          {kind === "circuits"
            ? table("Circuits", ["Circuit ID", "Carrier", "Bandwidth", "A site", "Z site"], preview.rows, "circuit", (row, on) =>
                setChoice((current) => setRowIncluded(current, { id: row.id, label: row.label }, row.matches, on)),
              )
            : table("Subnets", ["Prefix", "Name", "VLAN", "VRF", "Location"], preview.rows, "subnet", (row, on) =>
                setChoice((current) => setRowIncluded(current, { id: row.id, label: row.label }, row.matches, on)),
              )}
          {kind === "ipplans"
            ? table("VLANs", ["VLAN ID", "Name", "VRF", "Purpose"], preview.vlans, "VLAN", (row, on) =>
                setChoice((current) => setVlanIncluded(current, { id: row.id, label: row.label }, on)),
              )
            : null}
        </>
      ) : null}
    </Modal>
  );
}
