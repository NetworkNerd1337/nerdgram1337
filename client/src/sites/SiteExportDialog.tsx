import { useEffect, useState } from "react";
import { api } from "../api";
import { Modal } from "../components/Modal";
import type { ArchiveFormat } from "../../../server/src/sites/archive.ts";
import { linkName, SITE_LINK_INFO, type SiteDocument } from "../../../server/src/sites/model.ts";
import { displayName } from "../lib/paths";
import { prepareSite, type PreparedLink, type PreparedSite } from "./siteExport";
import { serverSiteFiles } from "./siteFiles";

export type SiteExportChoice = { format: ArchiveFormat; originals: boolean; companions: boolean };

function includedText(prepared: PreparedSite, index: number): string {
  const item = prepared.items[index]!;
  if (item.status !== "ok") return "Not included";
  return item.rows ? `${item.rows.chosen} of ${item.rows.total} ${item.rows.noun}` : "Whole document";
}

function problemOf(entry: PreparedLink): string {
  if (entry.status !== "ok") return entry.message ?? "This document could not be read.";
  if (entry.drawError) return `No copy can be made. ${entry.drawError}`;
  return "";
}

/**
 * Reads the saved documents, then lists what the archive will hold and what
 * needs attention, before anything is made. Nothing in the library changes.
 */
export function SiteExportDialog({
  document,
  onClose,
  onExport,
}: {
  /** The package as saved. */
  document: SiteDocument;
  onClose: () => void;
  onExport: (choice: SiteExportChoice) => void;
}) {
  const [prepared, setPrepared] = useState<PreparedSite | null>(null);
  const [step, setStep] = useState("Reading the documents");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const [format, setFormat] = useState<ArchiveFormat>("zip");
  const [originals, setOriginals] = useState(true);
  const [companions, setCompanions] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    void prepareSite(document, serverSiteFiles, {
      signal: abort.signal,
      onStep: (label) => {
        if (!abort.signal.aborted) setStep(label);
      },
    }).then(
      (value) => {
        if (!abort.signal.aborted) setPrepared(value);
      },
      (err: unknown) => {
        if (!abort.signal.aborted) setError(err instanceof Error ? err.message : "Could not read the documents.");
      },
    );
    void api.editors().then(
      (result) => {
        if (abort.signal.aborted) return;
        const linked = new Set(document.links.map((link) => link.path.toLowerCase()));
        setOpen(result.editors.filter((editor) => !editor.stale && linked.has(editor.path.toLowerCase())).map((editor) => editor.path));
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [document]);

  const usable = prepared?.entries.filter((entry) => entry.status === "ok").length ?? 0;
  const problems = prepared?.entries.filter((entry) => problemOf(entry)) ?? [];
  const dataFiles = new Set(prepared?.entries.flatMap((entry) => entry.companions) ?? []).size;

  return (
    <Modal
      title="Export site package"
      className="wide site-dialog"
      confirmLabel={problems.length > 0 && usable > 0 ? "Export anyway" : "Export"}
      confirmDisabled={!prepared || usable === 0}
      onClose={onClose}
      onConfirm={() => onExport({ format, originals, companions: companions && dataFiles > 0 })}
    >
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {!prepared && !error ? (
        <p className="dialog-note" role="status">
          {step}…
        </p>
      ) : null}
      {prepared ? (
        <>
          {problems.length > 0 ? (
            <div className="editor-banner site-export-problems" role="alert">
              <strong>
                {problems.length === 1 ? "1 document needs attention" : `${problems.length} documents need attention`}
              </strong>
              <ul>
                {problems.map((entry) => (
                  <li key={entry.link.path}>
                    <strong>{linkName(entry.link.path)}:</strong> {problemOf(entry)}
                  </li>
                ))}
              </ul>
              <p>Cancel to fix {problems.length === 1 ? "it" : "them"}, or export without. The archive says what was left out.</p>
            </div>
          ) : null}
          <div className="cable-table-scroll">
            <table className="cable-table site-table" aria-label="What will be exported">
              <thead>
                <tr>
                  <th scope="col">Document</th>
                  <th scope="col">Type</th>
                  <th scope="col">Included</th>
                </tr>
              </thead>
              <tbody>
                {prepared.entries.map((entry, index) => (
                  <tr key={entry.link.path}>
                    <th scope="row">
                      {prepared.items[index]!.name} <span className="cable-path">{entry.link.path}</span>
                    </th>
                    <td>{SITE_LINK_INFO[entry.kind].one}</td>
                    <td>{entry.drawError ? (originals ? "NerdGram file only" : "Not included") : includedText(prepared, index)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {open.length > 0 ? (
            <p className="dialog-note" role="status">
              Open in an editor now: {open.map((path) => displayName(path)).join(", ")}. The export uses the last saved version.
            </p>
          ) : null}
          {prepared.outside.length > 0 ? (
            <details className="site-export-outside">
              <summary>
                {prepared.outside.length === 1 ? "1 document links" : `${prepared.outside.length} documents link`} to documents outside this package
              </summary>
              <p className="dialog-note">These links will not open from the exported folder.</p>
              <ul>
                {prepared.outside.map((item) => (
                  <li key={item.from}>
                    <strong>{item.name}</strong> links {item.to.join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <fieldset className="site-choices is-inline">
            <legend>Archive type</legend>
            {(["zip", "tar.gz"] as const).map((id) => (
              <label key={id} className={format === id ? "site-choice is-selected" : "site-choice"}>
                <input type="radio" name="site-export-format" checked={format === id} onChange={() => setFormat(id)} />
                <strong>.{id}</strong>
              </label>
            ))}
          </fieldset>
          <label className="sync-check">
            <input type="checkbox" checked={originals} onChange={(event) => setOriginals(event.target.checked)} />
            Original NerdGram files, beside the copies
          </label>
          {dataFiles > 0 ? (
            <label className="sync-check">
              <input type="checkbox" checked={companions} onChange={(event) => setCompanions(event.target.checked)} />
              Data files of generated diagrams ({dataFiles})
            </label>
          ) : null}
          <p className="dialog-note">
            Every document gets copies that open without NerdGram: PDF, PNG, HTML, or CSV. The documents can hold costs, account
            numbers, serial numbers, and addresses. Check who will receive the archive.
          </p>
        </>
      ) : null}
    </Modal>
  );
}
