/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { blankStep, emptyRunbook, type RunbookDocument } from "../../server/src/runbooks/model.ts";
import { RunbookTargetUses } from "../src/components/RunbookTargetUses";
import { stepTargetDocument, stepTargetHref, stepTargetSuggestions } from "../src/lib/runbookTargets";
import { StepGrid } from "../src/runbooks/StepGrid";

const LIBRARY = ["Sites/Campus.cablemap.json", "Sites/Core.mmd", "Sites/Hall.racks.json", "Sites/Lab.ipplan.json", "WAN.circuits.json"];

function runbook(targets: string[]): RunbookDocument {
  const doc = emptyRunbook("Core swap");
  doc.steps = targets.map((target, index) => ({ ...blankStep(`s${index + 1}`), task: `Task ${index + 1}`, target }));
  return doc;
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(node: React.ReactNode): HTMLDivElement {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<MemoryRouter>{node}</MemoryRouter>));
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("runbook step target links", () => {
  it("matches a target to a library document, with case ignored", () => {
    expect(stepTargetDocument("sites/core.MMD", LIBRARY)).toBe("Sites/Core.mmd");
    expect(stepTargetDocument("Sites\\Hall.racks.json", LIBRARY)).toBe("Sites/Hall.racks.json");
    expect(stepTargetDocument("Sites/Missing.mmd", LIBRARY)).toBeNull();
    expect(stepTargetDocument("core-sw-01", LIBRARY)).toBeNull();
    expect(stepTargetHref("Sites/Core.mmd", LIBRARY)).toBe("/edit/Sites/Core.mmd");
    expect(stepTargetHref("Sites/Lab.ipplan.json", LIBRARY)).toBe("/tools/ipplans/edit/Sites/Lab.ipplan.json");
    expect(stepTargetHref("Sites/Campus.cablemap.json", LIBRARY)).toBe("/tools/cables/edit/Sites/Campus.cablemap.json");
  });

  it("suggests the runbook's own targets first, then library paths once", () => {
    expect(stepTargetSuggestions(["core-sw-01", "sites/core.mmd"], LIBRARY)).toEqual([
      "core-sw-01",
      "sites/core.mmd",
      "Sites/Campus.cablemap.json",
      "Sites/Hall.racks.json",
      "Sites/Lab.ipplan.json",
      "WAN.circuits.json",
    ]);
  });

  it("shows Open for a target in the library, and suggests library paths", () => {
    const el = render(
      <StepGrid doc={runbook(["Sites/Core.mmd", "core-sw-01", "Sites/Gone.mmd"])} onChange={() => undefined} targets={LIBRARY} />,
    );
    const links = [...el.querySelectorAll<HTMLAnchorElement>("a.runbook-target-open")];
    expect(links.map((link) => [link.textContent, link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual([
      ["Open", "Open Sites/Core.mmd", "/edit/Sites/Core.mmd"],
    ]);
    const list = [...el.querySelectorAll("datalist")].find((item) => item.id.endsWith("-target"));
    const options = [...(list?.querySelectorAll("option") ?? [])].map((option) => option.getAttribute("value"));
    expect(options).toEqual(expect.arrayContaining(["core-sw-01", "Sites/Hall.racks.json", "WAN.circuits.json"]));
  });

  it("shows no Open link while presenting", () => {
    const el = render(<StepGrid doc={runbook(["Sites/Core.mmd"])} onChange={() => undefined} presenting readOnly targets={LIBRARY} />);
    expect(el.querySelector("a.runbook-target-open")).toBeNull();
  });

  it("lists the runbooks that target a document, and nothing when none do", () => {
    const el = render(
      <RunbookTargetUses
        runbooks={[
          {
            path: "Changes/Swap.runbook.json",
            name: "Core swap",
            steps: [
              { stepId: "s1", number: 1, label: "Pre-check 1", task: "Drain uplinks" },
              { stepId: "s4", number: 1, label: "Rollback 1", task: "" },
            ],
          },
        ]}
      />,
    );
    const table = el.querySelector("[data-testid='runbook-target-uses']");
    expect(table?.textContent).toContain("Pre-check 1: Drain uplinks; Rollback 1");
    const link = el.querySelector<HTMLAnchorElement>("a[aria-label='Open Core swap in runbook']");
    expect(link?.getAttribute("href")).toBe("/tools/runbooks/edit/Changes/Swap.runbook.json");

    act(() => root!.render(<MemoryRouter><RunbookTargetUses runbooks={[]} /></MemoryRouter>));
    expect(el.querySelector("[data-testid='runbook-target-uses']")).toBeNull();
  });
});
