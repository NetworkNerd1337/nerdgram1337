import { useId, useMemo, useState } from "react";
import { parsePrefix } from "../../../server/src/ipplans/address.ts";
import { lengthForHosts, nextFreePrefixes, NEXT_FREE_MAX } from "../../../server/src/ipplans/freeSpace.ts";
import { planAllocations, vrfKey } from "../../../server/src/ipplans/grid.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { Modal } from "../components/Modal";

const OTHER = "__other__";

/** VRF names in the plan, case ignored, the global table first. */
export function planVrfs(doc: Pick<IpPlanDocument, "subnets" | "vlans">): string[] {
  const seen = new Map<string, string>();
  for (const row of [...doc.subnets, ...doc.vlans]) {
    const name = row.vrf.trim();
    if (name && !seen.has(vrfKey(name))) seen.set(vrfKey(name), name);
  }
  return ["", ...[...seen.values()].sort((a, b) => a.localeCompare(b))];
}

/**
 * Next free subnet. Pick a parent block, a VRF, and a size, as a prefix
 * length or a host count, and add the lowest free prefixes of that size.
 * Every subnet in that VRF counts as taken, so the new rows never overlap.
 */
export function NextFreeSubnetDialog({
  doc,
  initialBlock,
  initialVrf = "",
  onClose,
  onAdd,
}: {
  doc: IpPlanDocument;
  /** A block to start with, such as one picked on the usage map. */
  initialBlock?: string;
  initialVrf?: string;
  onClose: () => void;
  onAdd: (prefixes: string[], vrf: string) => void;
}) {
  const statusId = useId();
  const allocations = useMemo(() => [...planAllocations(doc, 4), ...planAllocations(doc, 6)].map((prefix) => prefix.text), [doc]);
  const vrfs = useMemo(() => planVrfs(doc), [doc]);
  const startBlock = initialBlock ?? allocations[0] ?? "";
  const [choice, setChoice] = useState(allocations.includes(startBlock) ? startBlock : OTHER);
  const [typed, setTyped] = useState(allocations.includes(startBlock) ? "" : startBlock);
  const [vrf, setVrf] = useState(vrfs.find((name) => vrfKey(name) === vrfKey(initialVrf)) ?? "");
  const [sizeBy, setSizeBy] = useState<"length" | "hosts">("length");
  const block = choice === OTHER ? typed : choice;
  const family = parsePrefix(block)?.family ?? 4;
  const [lengthText, setLengthText] = useState(family === 6 ? "64" : "24");
  const [hostsText, setHostsText] = useState("50");
  const [countText, setCountText] = useState("1");

  const length = sizeBy === "length" ? Number(lengthText.replace(/^\//, "")) : lengthForHosts(family, Number(hostsText));
  const count = Math.max(1, Math.min(NEXT_FREE_MAX, Math.floor(Number(countText)) || 1));
  const result = useMemo(() => {
    if (!block.trim()) return { ok: false as const, error: "Choose or type a parent block, such as 10.20.0.0/16." };
    if (length == null || !lengthText.trim() || Number.isNaN(length)) {
      return { ok: false as const, error: sizeBy === "hosts" ? "Enter a host count of 1 or more." : "Enter a prefix length, such as 24." };
    }
    return nextFreePrefixes(doc, { block, vrf, length, count });
  }, [block, count, doc, length, lengthText, sizeBy, vrf]);
  const found = result.ok ? result.prefixes : [];

  return (
    <Modal
      title="Next free subnet"
      confirmLabel={found.length > 1 ? `Add ${found.length} subnets` : "Add subnet"}
      confirmDisabled={found.length === 0}
      confirmDescribedBy={statusId}
      className="ipplan-next-free"
      onClose={onClose}
      onConfirm={() => {
        if (!result.ok || found.length === 0) return;
        onAdd(
          found.map((item) => item.prefix),
          vrf,
        );
      }}
    >
      <p className="dialog-note">
        Finds the lowest free prefixes of this size inside the block. Every subnet in the VRF counts as taken, whatever its status, so a new
        subnet never overlaps one.
      </p>
      <label className="cable-field">
        Parent block
        <select value={choice} onChange={(event) => setChoice(event.target.value)} data-autofocus>
          {allocations.map((text) => (
            <option key={text} value={text}>
              {text}
            </option>
          ))}
          <option value={OTHER}>Another prefix</option>
        </select>
      </label>
      {choice === OTHER ? (
        <label className="cable-field">
          Block
          <input value={typed} placeholder="10.20.0.0/16" spellCheck={false} onChange={(event) => setTyped(event.target.value)} />
        </label>
      ) : null}
      <label className="cable-field">
        VRF
        <select value={vrf} onChange={(event) => setVrf(event.target.value)}>
          {vrfs.map((name) => (
            <option key={name || "__global__"} value={name}>
              {name || "Global table"}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="ipplan-next-free-size">
        <legend>Size</legend>
        <label className="ipplan-next-free-choice">
          <input type="radio" name={`${statusId}-size`} checked={sizeBy === "length"} onChange={() => setSizeBy("length")} />
          Prefix length
        </label>
        <label className="ipplan-next-free-choice">
          <input type="radio" name={`${statusId}-size`} checked={sizeBy === "hosts"} onChange={() => setSizeBy("hosts")} />
          Hosts
        </label>
        {sizeBy === "length" ? (
          <label className="cable-field">
            Prefix length
            <input inputMode="numeric" value={lengthText} onChange={(event) => setLengthText(event.target.value.replace(/[^\d/]/g, "").slice(0, 4))} />
          </label>
        ) : (
          <label className="cable-field">
            Usable hosts
            <input inputMode="numeric" value={hostsText} onChange={(event) => setHostsText(event.target.value.replace(/\D/g, "").slice(0, 12))} />
            {length != null ? <span className="cable-hint">A /{length} holds them.</span> : null}
          </label>
        )}
      </fieldset>
      <label className="cable-field">
        How many
        <input inputMode="numeric" value={countText} onChange={(event) => setCountText(event.target.value.replace(/\D/g, "").slice(0, 2))} />
      </label>
      <div id={statusId} role="status" className="ipplan-next-free-result">
        {!result.ok ? (
          <p className="info-error">{result.error}</p>
        ) : (
          <>
            {result.message ? <p className="cable-hint">{result.message}</p> : null}
            {found.length > 0 ? (
              <ul className="ipplan-next-free-list" aria-label="Free prefixes">
                {found.map((item) => (
                  <li key={item.prefix}>
                    <span className="ipplan-mono">{item.prefix}</span>
                    <span className="ipplan-tree-detail">
                      {item.firstUsable} to {item.lastUsable} · {item.usable} usable
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
