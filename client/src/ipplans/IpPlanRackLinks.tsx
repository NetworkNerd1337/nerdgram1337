import { useEffect, useMemo, useState } from "react";
import { api, type RacksListItem } from "../api";
import { Modal } from "../components/Modal";
import { MAX_RACK_LINKS } from "../../../server/src/ipplans/model.ts";
import type { LinkedRack } from "./IpPlanTableGrid";

/**
 * Load the rack elevations a plan links. `racks` is null while loading. A
 * link whose file cannot be read is listed in `missing` and gives no devices.
 */
export function useLinkedRacks(paths: readonly string[]): { racks: LinkedRack[] | null; missing: string[] } {
  const key = paths.join("\n");
  const [state, setState] = useState<{ key: string; racks: LinkedRack[]; missing: string[] } | null>(null);
  useEffect(() => {
    const list = key ? key.split("\n") : [];
    if (list.length === 0) return;
    let cancelled = false;
    void Promise.all(
      list.map((item) =>
        api.readRackElevation(item).then(
          (file) => ({ path: item, document: file.document }),
          () => null,
        ),
      ),
    ).then((results) => {
      if (cancelled) return;
      const racks = results.filter((item): item is LinkedRack => item !== null);
      setState({ key, racks, missing: list.filter((_, index) => results[index] === null) });
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  if (!key) return { racks: [], missing: [] };
  if (!state || state.key !== key) return { racks: null, missing: [] };
  return { racks: state.racks, missing: state.missing };
}

/**
 * Choose the rack elevations a plan links. Host device names are checked
 * against them, Add from rack devices reads their management addresses,
 * and each host row links to the rack that lists its device.
 */
export function IpPlanRackLinksDialog({
  linked,
  missing,
  onClose,
  onApply,
  owner = "plan",
  note = "Host device names are checked against the devices in these rack elevations, and each host links to the rack that lists its device. Linking reads the files; it does not change them.",
}: {
  linked: readonly string[];
  missing: readonly string[];
  onClose: () => void;
  onApply: (paths: string[]) => void;
  /** What links the rack elevations, for the limit line. */
  owner?: "plan" | "cable map";
  /** What the links are used for. */
  note?: string;
}) {
  const [items, setItems] = useState<RacksListItem[] | null>(null);
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<string[]>([...linked]);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    let cancelled = false;
    api.listRackElevations().then(
      (result) => {
        if (!cancelled) setItems(result.elevations);
      },
      (err: unknown) => {
        if (!cancelled) setError(err instanceof Error && err.message ? err.message : "The rack elevations could not be listed.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const rows = useMemo(() => {
    const known = new Set((items ?? []).map((item) => item.path));
    // Links to files the library no longer lists stay visible so they can be removed.
    const gone = linked.filter((item) => !known.has(item)).map((item) => ({ path: item, label: item, detail: "Not found in the library" }));
    const listed = (items ?? []).map((item) => ({
      path: item.path,
      label: item.path,
      detail: [item.name, `${item.devices} ${item.devices === 1 ? "device" : "devices"}`, item.site].filter(Boolean).join(" · "),
    }));
    const query = filter.trim().toLowerCase();
    return [...gone, ...listed].filter((row) => !query || `${row.label} ${row.detail}`.toLowerCase().includes(query));
  }, [filter, items, linked]);
  const full = chosen.length >= MAX_RACK_LINKS;
  const toggle = (item: string, on: boolean) => setChosen((current) => (on ? [...current, item] : current.filter((value) => value !== item)));
  return (
    <Modal title="Rack elevations" confirmLabel="Apply" onClose={onClose} onConfirm={() => onApply(chosen)}>
      <p className="dialog-note">{note}</p>
      {missing.length > 0 ? (
        <p className="cable-note" role="status">
          {missing.length === 1 ? `${missing[0]} could not be read.` : `${missing.length} linked rack elevations could not be read.`}
        </p>
      ) : null}
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      <label className="cable-field">
        Filter
        <input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter rack elevations" />
      </label>
      {items === null && !error ? <p className="cable-hint">Loading rack elevations…</p> : null}
      {items !== null && rows.length === 0 ? <p className="empty-state">No rack elevations match.</p> : null}
      <div className="cable-checks">
        {rows.map((row) => {
          const on = chosen.includes(row.path);
          return (
            <label key={row.path} className="sync-check">
              <input type="checkbox" checked={on} disabled={!on && full} onChange={(event) => toggle(row.path, event.target.checked)} />
              <span className="ipplan-mono">{row.label}</span>
              {row.detail ? <span className="cable-hint"> {row.detail}</span> : null}
            </label>
          );
        })}
      </div>
      {full ? <p className="cable-hint">A {owner} links at most {MAX_RACK_LINKS} rack elevations.</p> : null}
    </Modal>
  );
}
