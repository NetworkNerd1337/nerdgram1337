/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { CircuitGrid, CircuitSummary } from "../src/circuits/CircuitGrid";
import { blankCircuit, emptyCircuitInventory, withCircuitField, type CircuitInventoryDocument } from "../../server/src/circuits/model.ts";

function sample(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("WAN");
  let first = blankCircuit("c1");
  first = withCircuitField(first, "circuitId", "ACME-1");
  first = withCircuitField(first, "carrier", "Example Telecom");
  first = withCircuitField(first, "status", "active");
  first = withCircuitField(first, "mrc", "$1,000.50");
  let second = blankCircuit("c2");
  second = withCircuitField(second, "circuitId", "ACME-1");
  second = withCircuitField(second, "carrier", "Sample Fiber Co");
  second = withCircuitField(second, "contractEnd", "31/12/2027");
  return { ...doc, circuits: [first, second] };
}

describe("circuit grid", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  function render(doc: CircuitInventoryDocument, onChange: (next: CircuitInventoryDocument) => void = () => undefined, extra: { readOnly?: boolean; presenting?: boolean } = {}) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <>
          <CircuitSummary doc={doc} />
          <CircuitGrid doc={doc} onChange={onChange} {...extra} />
        </>,
      );
    });
    return host;
  }

  function click(host: HTMLElement, label: string) {
    const button = [...host.querySelectorAll("button")].find((item) => item.textContent === label);
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  it("shows the visible columns, totals, and warnings", () => {
    const host = render(sample());
    const headers = [...host.querySelectorAll("thead th button")].map((item) => item.textContent);
    expect(headers.slice(0, 6)).toEqual(["Circuit ID", "Carrier", "Account number", "Service type", "Bandwidth", "Status"]);
    expect(headers).not.toContain("A address");
    expect(host.querySelector(".circuit-summary")?.textContent).toBe("2 circuits, 1 active, 2 carriers. Monthly cost 1,000.50");
    const warnings = host.querySelector(".cable-warnings")?.textContent ?? "";
    expect(warnings).toContain("Circuit ID ACME-1 is on rows 1 and 2.");
    expect(warnings).toContain("Contract end for ACME-1 is not a date. Use YYYY-MM-DD.");
  });

  it("adds a row and suggests the standard status and service type values", () => {
    let next: CircuitInventoryDocument | null = null;
    const host = render(sample(), (doc) => {
      next = doc;
    });
    click(host, "Add row");
    expect(next!.circuits.map((circuit) => circuit.id)).toEqual(["c1", "c2", "c3"]);
    const statusList = host.querySelector<HTMLInputElement>("input[aria-label='Status for ACME-1']")?.getAttribute("list");
    const options = [...(document.getElementById(statusList ?? "")?.querySelectorAll("option") ?? [])].map((option) => option.value);
    expect(options).toEqual(expect.arrayContaining(["active", "planned", "pending disconnect", "disconnected"]));
    const serviceList = host.querySelector<HTMLInputElement>("input[aria-label='Service type for ACME-1']")?.getAttribute("list");
    const services = [...(document.getElementById(serviceList ?? "")?.querySelectorAll("option") ?? [])].map((option) => option.value);
    expect(services).toEqual(expect.arrayContaining(["DIA", "MPLS", "Dark fiber"]));
  });

  it("groups rows by carrier with a count", () => {
    const host = render(sample());
    const select = host.querySelector<HTMLSelectElement>("select[aria-label='Group circuits']");
    act(() => {
      if (select) select.value = "carrier";
      select?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect([...host.querySelectorAll("tr.cable-group th")].map((cell) => cell.textContent)).toEqual([
      "Example Telecom (1)",
      "Sample Fiber Co (1)",
    ]);
  });

  it("bulk edits only the fields that were filled in", () => {
    let next: CircuitInventoryDocument | null = null;
    const host = render(sample(), (doc) => {
      next = doc;
    });
    for (const box of host.querySelectorAll<HTMLInputElement>("tbody input[type='checkbox']")) {
      act(() => {
        box.click();
      });
    }
    click(host, "Bulk edit");
    const dialog = document.querySelector("[role='dialog']");
    const status = dialog?.querySelector<HTMLSelectElement>("select");
    act(() => {
      if (status) status.value = "disconnected";
      status?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const apply = [...(dialog?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Apply");
    act(() => {
      apply?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(next!.circuits.map((circuit) => circuit.status)).toEqual(["disconnected", "disconnected"]);
    expect(next!.circuits.map((circuit) => circuit.carrier)).toEqual(["Example Telecom", "Sample Fiber Co"]);
  });

  it("hides the edit toolbar and selection boxes while presenting", () => {
    const host = render(sample(), () => undefined, { presenting: true, readOnly: true });
    expect(host.querySelector("[role='toolbar']")).toBeNull();
    expect(host.querySelector("tbody input[type='checkbox']")).toBeNull();
    expect(host.querySelector<HTMLInputElement>("input[aria-label='Circuit ID for ACME-1']")?.readOnly).toBe(true);
  });
});
