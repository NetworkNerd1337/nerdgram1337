/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blankRow, emptyIpPlan, type IpPlanSubnet, type IpPlanVlan } from "../../server/src/ipplans/model.ts";

const plan = emptyIpPlan("Lab campus");
plan.vlans = [{ ...(blankRow("vlans", "v1") as IpPlanVlan), vlanId: "10", name: "Users" }];
plan.subnets = [{ ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "192.0.2.0/24", name: "Users", vlan: "10" }];

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  const item = (path: string, name: string) => ({ path, name, mtimeMs: 1, subnets: 1, vlans: 1, site: "", owner: "", subnetNames: [], vlanNames: [] });
  return {
    ...actual,
    api: {
      ...actual.api,
      listIpPlans: async () => ({ plans: [item("Other.ipplan.json", "Alpha"), item("Sites/Lab.ipplan.json", "Lab campus")] }),
      readIpPlan: async (path: string) => ({ path, hash: "h", document: plan }),
    },
  };
});

vi.mock("../src/lib/mermaidRender", () => ({ inspectMermaid: async () => ({ ok: true, diagram: {} }) }));
vi.mock("../src/lib/mermaidFacts", () => ({
  readAstFacts: () => ({
    kind: "flowchart",
    nodes: [
      { id: "core", label: "Core" },
      { id: "access", label: null },
    ],
    edges: [{ from: "core", to: "access" }],
  }),
}));

const { IpPlanLinkDialog } = await import("../src/components/IpPlanLinkDialog");

const SOURCE = ["---", "nerdgram:", "  ipPlans:", "    - Sites/Lab.ipplan.json", "---", "flowchart LR", "  core --> access", ""].join("\n");

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) throw new Error("element missing");
  act(() => element.click());
}

function button(host: HTMLElement, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === text);
  if (!found) throw new Error(`button ${text} missing`);
  return found;
}

describe("Add from IP plan dialog", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it("offers Unlink on the plans this diagram links", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const unlinked: string[] = [];
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(IpPlanLinkDialog, {
            source: SOURCE,
            nodeId: "core",
            linkedPlans: ["Sites/Lab.ipplan.json"],
            onUnlink: (path: string) => unlinked.push(path),
            onClose: () => undefined,
            onApply: () => undefined,
          }),
        ),
      );
    });
    await flush();
    const unlinkButtons = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((entry) => entry.textContent?.trim() === "Unlink");
    expect(unlinkButtons).toHaveLength(1);
    expect(unlinkButtons[0]?.getAttribute("aria-label")).toBe("Unlink Lab campus");
    click(unlinkButtons[0]);
    expect(unlinked).toEqual(["Sites/Lab.ipplan.json"]);
  });

  it("picks a plan, goes back and forward, and adds the chosen tags", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const applied: { next: string; summary: string }[] = [];
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(IpPlanLinkDialog, {
            source: SOURCE,
            nodeId: "core",
            linkedPlans: ["Sites/Lab.ipplan.json"],
            onClose: () => undefined,
            onApply: (next: string, summary: string) => applied.push({ next, summary }),
          }),
        ),
      );
    });
    await flush();

    const options = [...host.querySelectorAll("[role='option']")];
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining("Lab campusLinked"),
      expect.stringContaining("Alpha"),
    ]);
    expect(host.textContent).toContain("Linked to this diagram");
    expect(host.querySelector("[aria-current='step']")?.textContent).toContain("Choose a plan");
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");

    click(button(host, "Next"));
    await flush();
    expect(host.querySelector("[aria-current='step']")?.textContent).toContain("Choose VLANs and subnets");
    expect(host.textContent).toContain("VLAN 10");
    expect(host.textContent).toContain("192.0.2.0/24");
    const addTags = button(host, "Add tags");
    expect(addTags.disabled).toBe(true);

    click(button(host, "Back"));
    expect(host.querySelector("[aria-current='step']")?.textContent).toContain("Choose a plan");
    click(button(host, "Next"));
    await flush();

    const boxes = [...host.querySelectorAll<HTMLInputElement>("input[type='checkbox']")];
    const vlanBox = boxes.find((box) => box.parentElement?.textContent?.includes("VLAN 10"));
    const subnetBox = boxes.find((box) => box.parentElement?.textContent?.includes("192.0.2.0/24"));
    const coreBox = boxes.find((box) => box.parentElement?.textContent?.includes("Core (core)"));
    const linkBox = boxes.find((box) => box.parentElement?.textContent?.includes("core → access"));
    expect(coreBox?.checked).toBe(true);
    click(vlanBox);
    click(subnetBox);
    click(linkBox);
    expect(button(host, "Add tags").disabled).toBe(false);
    click(button(host, "Add tags"));

    expect(applied).toHaveLength(1);
    expect(applied[0]?.next).toContain("layers: true");
    expect(applied[0]?.next).toContain("  %% nerdgram:tag core vlan:10 subnet:192.0.2.0/24");
    expect(applied[0]?.next).toContain("  %% nerdgram:tag core>access#0 vlan:10 subnet:192.0.2.0/24");
    expect(applied[0]?.next.match(/Sites\/Lab\.ipplan\.json/g)).toHaveLength(1);
    expect(applied[0]?.summary).toBe("Added 4 tags to 2 elements from Lab campus.");
  });

  it("tags the links between the chosen nodes and turns IP labels on for a first link", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const applied: string[] = [];
    const fresh = ["flowchart LR", "  core --> access", ""].join("\n");
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(IpPlanLinkDialog, {
            source: fresh,
            nodeId: "core",
            linkedPlans: [],
            onClose: () => undefined,
            onApply: (next: string) => applied.push(next),
          }),
        ),
      );
    });
    await flush();
    click([...host.querySelectorAll("[role='option']")].find((option) => option.textContent?.includes("Lab campus")));
    click(button(host, "Next"));
    await flush();

    const box = (text: string) =>
      [...host!.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find((entry) => entry.parentElement?.textContent?.includes(text));
    expect(box("Also tag the link")).toBeUndefined();
    click(box("VLAN 10"));
    click(box("access"));
    const between = box("Also tag the link between the chosen nodes");
    expect(between?.checked).toBe(false);
    click(between);
    expect(box("Show IP labels on the diagram")?.checked).toBe(true);
    click(box("Plan names"));
    click(button(host, "Add tags"));

    expect(applied).toHaveLength(1);
    expect(applied[0]).toContain("  %% nerdgram:tag core>access#0 vlan:10");
    expect(applied[0]).toMatch(/ipLabels:\n\s+names: true/);
  });

  it("leaves IP labels off for a diagram that links a plan without them", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const applied: string[] = [];
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(IpPlanLinkDialog, {
            source: SOURCE,
            nodeId: "core",
            linkedPlans: ["Sites/Lab.ipplan.json"],
            onClose: () => undefined,
            onApply: (next: string) => applied.push(next),
          }),
        ),
      );
    });
    await flush();
    click(button(host, "Next"));
    await flush();
    const labels = [...host.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find((entry) =>
      entry.parentElement?.textContent?.includes("Show IP labels"),
    );
    expect(labels?.checked).toBe(false);
    expect(host.textContent).not.toContain("Plan names");
    click([...host.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find((entry) => entry.parentElement?.textContent?.includes("VLAN 10")));
    click(button(host, "Add tags"));
    expect(applied[0]).not.toContain("ipLabels");
  });
});
