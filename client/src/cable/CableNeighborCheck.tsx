import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { NeighborCheckResult, NeighborFindingKind } from "../../../server/src/cableMap/neighborCheck.ts";
import { api } from "../api";
import { useProgressTask } from "../hooks/useProgressTask";
import { flushCableLeave } from "../lib/cableLeave";
import { cableMapEditHref } from "../lib/cablePaths";

const GROUPS: { kind: NeighborFindingKind; title: string }[] = [
  { kind: "different", title: "Goes to another device" },
  { kind: "port", title: "Goes to another port" },
  { kind: "missing", title: "Not in the map" },
  { kind: "no-port", title: "Port left blank in the map" },
  { kind: "incomplete", title: "Path stops at a panel" },
  { kind: "unnamed", title: "Neighbor gives no name" },
  { kind: "unseen", title: "Not seen" },
];

const UNSEEN_HINT = "The port may be down, or the device at the other end may not run CDP or LLDP. This does not mean the map is wrong.";

/**
 * Check neighbors: the differences between pasted CDP or LLDP output and the
 * saved map. The paste goes to the NerdGram server and is not saved there.
 * Nothing connects to a device, and the map is not changed.
 */
export function CableNeighborCheck({ path, onShowCable }: { path: string | null; onShowCable: (cable: string) => void }) {
  const [output, setOutput] = useState("");
  const [localDevice, setLocalDevice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<NeighborCheckResult | null>(null);
  const latest = useRef(0);
  const runProgress = useProgressTask();

  const edit = (set: (value: string) => void) => (value: string) => {
    // A result that no longer belongs to the paste is not left on screen.
    latest.current += 1;
    set(value);
    setBusy(false);
    setResult(null);
    setError("");
  };
  const changeOutput = edit(setOutput);
  const changeDevice = edit(setLocalDevice);

  const check = async () => {
    if (!path) return;
    const turn = (latest.current += 1);
    setBusy(true);
    setError("");
    try {
      // The check reads the saved map.
      if (!(await flushCableLeave())) throw new Error("Save or undo the open edits, then check again.");
      const outcome = await runProgress("Checking neighbors", (progress) => {
        progress.step("Comparing the output with the cable map");
        return api.checkCableNeighbors(path, output, localDevice, progress.signal);
      });
      if (latest.current === turn && outcome.status === "done") setResult(outcome.value);
    } catch (err) {
      if (latest.current !== turn) return;
      setResult(null);
      setError(err instanceof Error && err.message ? err.message : "The output could not be checked.");
    } finally {
      if (latest.current === turn) setBusy(false);
    }
  };

  return (
    <section className="config-plan-check neighbor-check" aria-label="Check neighbors">
      <p className="cable-hint">
        Run <code>show cdp neighbors detail</code> or <code>show lldp neighbors detail</code> on a device yourself, and paste the output with its
        prompt. NerdGram does not connect to the device, save the paste, or change the map.
      </p>
      <label className="cable-field">
        CDP or LLDP output
        <textarea className="config-paste" value={output} onChange={(event) => changeOutput(event.target.value)} spellCheck={false} />
      </label>
      <div className="neighbor-check-actions">
        <label className="cable-field">
          Device name, if the paste has no prompt
          <input value={localDevice} onChange={(event) => changeDevice(event.target.value)} placeholder="core-sw1" />
        </label>
        <button type="button" className="btn btn-primary" disabled={!path || !output.trim() || busy} onClick={() => void check()}>
          {busy ? "Checking…" : "Check"}
        </button>
      </div>
      {path ? null : <p className="cable-hint">Save this cable map first.</p>}
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {result ? (
        <>
          <p role="status" className="config-plan-summary">
            {result.devices.length > 0 ? <strong>{result.devices.join(", ")}: </strong> : null}
            {result.summary}
          </p>
          {result.notes.length > 0 ? (
            <ul className="cable-hint neighbor-check-notes" aria-label="Notes">
              {result.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          ) : null}
          {GROUPS.map(({ kind, title }) => {
            const items = result.findings.filter((item) => item.kind === kind);
            if (items.length === 0) return null;
            return (
              <section key={kind} className="runbook-group" aria-label={title}>
                <h3 className="runbook-group-title">
                  {title} ({items.length})
                </h3>
                {kind === "unseen" ? <p className="cable-hint">{UNSEEN_HINT}</p> : null}
                <ul className="config-plan-findings neighbor-check-findings">
                  {items.map((item, index) => (
                    <li key={`${item.line}:${item.cable}:${index}`} data-kind={kind}>
                      <span className="config-plan-message">{item.message}</span>
                      {!item.cable ? null : item.path === path ? (
                        <button type="button" className="btn btn-ghost" aria-label={`Show ${item.cable} in the schedule`} onClick={() => onShowCable(item.cable)}>
                          Show in schedule
                        </button>
                      ) : (
                        <Link className="rack-plan-open" to={cableMapEditHref(item.path)}>
                          Open {item.path}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {result.more > 0 ? <p className="cable-hint">{result.more} more not shown.</p> : null}
        </>
      ) : null}
    </section>
  );
}
