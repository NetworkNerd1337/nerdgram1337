/**
 * @vitest-environment happy-dom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RackTable } from "../../server/src/racks/model.ts";
import type { PortLink, PortUsage } from "../../server/src/racks/portLinks.ts";
import { templateBranchRack } from "../../server/src/racks/templates.ts";
import { AddPortsDialog } from "../src/racks/AddPortsDialog";
import { RackTableGrid } from "../src/racks/RackTableGrid";

function Harness() {
  const [doc, setDoc] = useState(templateBranchRack);
  const [table, setTable] = useState<RackTable>("devices");
  const [device, setDevice] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const show = (id: string) => {
    setDevice(id);
    setTable("ports");
  };
  return (
    <MemoryRouter>
      <RackTableGrid doc={doc} table={table} onChange={setDoc} portDevice={device} onPortDevice={show} onAddPorts={setAdding} />
      {adding === null ? null : (
        <AddPortsDialog
          doc={doc}
          deviceId={adding}
          onClose={() => setAdding(null)}
          onAdd={(next, id) => {
            setDoc(next);
            show(id);
            setAdding(null);
          }}
        />
      )}
    </MemoryRouter>
  );
}

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<Harness />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const byLabel = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const portCells = (device: string) => document.querySelectorAll(`input[aria-label^="Port for ${device} "]`).length;
const confirm = () => document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const RUN: PortLink = {
  kind: "cablemap",
  path: "Campus.cablemap.json",
  name: "Campus",
  where: "Cable C-1",
  far: "PP-01 1",
  target: { cable: "C-1" },
};

describe("device ports", () => {
  it("links each port's cable run, and each warning's document", async () => {
    const doc = templateBranchRack();
    const port = doc.ports[0]!;
    const portUse: PortUsage = {
      path: "Hall.racks.json",
      ports: [{ portId: port.id, rack: port.rack, device: port.device, name: port.name, links: [RUN, RUN, RUN] }],
      warnings: [{ rack: port.rack, device: port.device, message: "Campus uses a port that br01-sw1 does not list: Gi9.", link: RUN }],
    };
    await act(async () =>
      root.render(
        <MemoryRouter>
          <RackTableGrid doc={doc} table="ports" onChange={() => undefined} portUse={portUse} />
        </MemoryRouter>,
      ),
    );
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".port-links a")];
    expect(links.map((link) => link.textContent)).toEqual(["C-1 → PP-01 1", "C-1 → PP-01 1"]);
    expect(links[0]!.getAttribute("href")).toContain("Campus.cablemap.json?cable=C-1");
    expect(document.querySelector(".port-links")!.textContent).toContain("+1 more");
    expect(document.querySelector(".cable-warnings a")!.getAttribute("href")).toContain("cable=C-1");
  });

  it("opens one device's ports from the Devices grid", async () => {
    await act(async () => byLabel("Show 50 ports on br01-sw2")!.click());
    expect(portCells("br01-sw2")).toBe(50);
    expect(portCells("br01-sw1")).toBe(0);
  });

  it("adds ports from a pattern, and offers none for passive gear", async () => {
    expect(byLabel("Add ports to CM-01")).toBeNull();
    await act(async () => byLabel("Add ports to br01-fw1")!.click());
    const names = document.querySelector<HTMLInputElement>('[role="dialog"] input[data-autofocus]')!;
    await type(names, "ge-0/0/7-1");
    expect(document.querySelector('[role="dialog"] [role="status"]')!.textContent).toContain("is not a port range");
    expect(confirm().disabled).toBe(true);
    await type(names, "ge-0/0/0-7");
    expect(confirm().textContent).toBe("Add 8 ports");
    await act(async () => confirm().click());
    expect(portCells("br01-fw1")).toBe(8);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
