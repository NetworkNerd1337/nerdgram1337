import { useId, useMemo, useState } from "react";
import {
  CONFIG_VENDORS,
  CONFIG_VENDOR_LABELS,
  configFileName,
  ipPlanConfig,
  isConfigVendor,
  type ConfigSections,
  type ConfigVendor,
} from "../../../server/src/ipplans/config.ts";
import { vrfKey } from "../../../server/src/ipplans/grid.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { downloadText } from "../cable/download";
import { PrintSheet } from "../components/PrintSheet";
import { planVrfs } from "./NextFreeSubnetDialog";

const VENDOR_KEY = "nerdgram.ipPlanConfig.vendor";
const ALL_VRFS = "__all__";

const SECTION_LABELS: { id: keyof ConfigSections; label: string }[] = [
  { id: "vlans", label: "VLANs" },
  { id: "interfaces", label: "Gateway interfaces" },
  { id: "dhcp", label: "DHCP relay" },
];

function readVendor(): ConfigVendor {
  try {
    const stored = localStorage.getItem(VENDOR_KEY);
    return isConfigVendor(stored) ? stored : "ios";
  } catch {
    return "ios";
  }
}

function writeVendor(vendor: ConfigVendor): void {
  try {
    localStorage.setItem(VENDOR_KEY, vendor);
  } catch {
    // Private windows can refuse storage. The choice still holds for this visit.
  }
}

/**
 * Config snippets: VLAN, gateway interface, and DHCP relay stanzas for the
 * chosen vendor, written from the plan as it is now. Read-only text to copy,
 * download, or print. Nothing is sent to a device, and no secret is written.
 */
export function IpPlanConfigView({ doc, stem }: { doc: IpPlanDocument; stem: string }) {
  const outputId = useId();
  const [vendor, setVendor] = useState<ConfigVendor>(readVendor);
  const [vrf, setVrf] = useState(ALL_VRFS);
  const [skipDeprecated, setSkipDeprecated] = useState(true);
  const [sections, setSections] = useState<ConfigSections>({ vlans: true, interfaces: true, dhcp: true });
  const [status, setStatus] = useState("");
  const [printing, setPrinting] = useState(false);
  const vrfs = useMemo(() => planVrfs(doc), [doc]);
  const chosenVrf = vrf === ALL_VRFS || vrfs.some((name) => vrfKey(name) === vrfKey(vrf)) ? vrf : ALL_VRFS;
  const result = useMemo(
    () => ipPlanConfig(doc, { vendor, vrf: chosenVrf === ALL_VRFS ? null : chosenVrf, skipDeprecated, sections }),
    [chosenVrf, doc, sections, skipDeprecated, vendor],
  );
  const nothingChosen = !sections.vlans && !sections.interfaces;

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.text);
      setStatus("Copied.");
    } catch {
      setStatus("Copy did not work here. Select the text and copy it.");
    }
  }

  return (
    <div className="ipplan-config">
      <div className="ipplan-config-controls">
        <label className="cable-field">
          Vendor
          <select
            value={vendor}
            onChange={(event) => {
              const next = event.target.value;
              if (!isConfigVendor(next)) return;
              setVendor(next);
              writeVendor(next);
              setStatus("");
            }}
          >
            {CONFIG_VENDORS.map((id) => (
              <option key={id} value={id}>
                {CONFIG_VENDOR_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <label className="cable-field">
          VRF
          <select value={chosenVrf} onChange={(event) => setVrf(event.target.value)}>
            <option value={ALL_VRFS}>All VRFs</option>
            {vrfs.map((name) => (
              <option key={name || "__global__"} value={name}>
                {name || "Global table"}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="ipplan-config-sections">
          <legend>Write</legend>
          {SECTION_LABELS.map((item) => (
            <label key={item.id} className="generate-check">
              <input
                type="checkbox"
                checked={sections[item.id]}
                disabled={item.id === "dhcp" && !sections.interfaces}
                onChange={(event) => setSections((current) => ({ ...current, [item.id]: event.target.checked }))}
              />
              {item.label}
            </label>
          ))}
          <label className="generate-check">
            <input type="checkbox" checked={skipDeprecated} onChange={(event) => setSkipDeprecated(event.target.checked)} />
            Leave out Deprecated rows
          </label>
        </fieldset>
      </div>
      <div className="cable-toolbar" role="toolbar" aria-label="Config snippet actions">
        <button type="button" className="btn btn-primary" onClick={() => void copy()} disabled={nothingChosen}>
          Copy
        </button>
        <button
          type="button"
          className="btn"
          disabled={nothingChosen}
          onClick={() => {
            downloadText(configFileName(stem, vendor), result.text, "text/plain;charset=utf-8");
            setStatus(`Downloaded ${configFileName(stem, vendor)}.`);
          }}
        >
          Download
        </button>
        <button type="button" className="btn" disabled={nothingChosen} onClick={() => setPrinting(true)}>
          Print
        </button>
        <span className="cable-hint" role="status" aria-live="polite">
          {status}
        </span>
      </div>
      <p className="cable-hint">
        Written from the plan as it is now. NerdGram does not connect to a device, and no secret is written. Replace every <code>CHANGE_ME</code> and review
        the lines before you use them.
      </p>
      {nothingChosen ? (
        <p className="empty-state">Choose VLANs or Gateway interfaces to write.</p>
      ) : (
        <pre id={outputId} className="ipplan-config-output" tabIndex={0} aria-label={`${CONFIG_VENDOR_LABELS[vendor]} config`}>
          {result.text}
        </pre>
      )}
      {result.notes.length > 0 && !nothingChosen ? (
        <div className="cable-warnings ipplan-warnings">
          <p className="ipplan-warnings-title">{result.notes.length === 1 ? "1 note" : `${result.notes.length} notes`} about the plan</p>
          <ul>
            {result.notes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {printing ? (
        <PrintSheet
          title={doc.name.trim() || stem}
          subtitle={`${CONFIG_VENDOR_LABELS[vendor]} config snippets`}
          sections={[
            { heading: "Config", table: [], text: result.text },
            ...(result.notes.length > 0 ? [{ heading: "Notes", table: [["Note"], ...result.notes.map((line) => [line])] }] : []),
          ]}
          onDone={() => setPrinting(false)}
        />
      ) : null}
    </div>
  );
}
