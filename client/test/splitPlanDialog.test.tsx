/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { SplitPlanDialog } from "../src/components/SplitPlanDialog";
import type { SplitPlan } from "../../server/src/diagramSplit.ts";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");

const plan: SplitPlan = {
  mode: "data",
  threshold: 50,
  ready: true,
  childName: "",
  note: "The diagram column chooses the child file.",
  files: [
    { path: "Campus.mmd", role: "overview", title: "Campus", nodes: ["Core", "Access"] },
    { path: "Core.mmd", role: "child", title: "Core", nodes: ["core-rtr"] },
  ],
  links: [
    { nodeId: "Core", nodeLabel: "Core", from: "Campus.mmd", target: "Core.mmd", label: "Open Core" },
  ],
  problems: [],
};

describe("split plan dialog", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it("focuses Create these diagrams, and Escape closes without confirming", () => {
    const events: string[] = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        createElement(SplitPlanDialog, {
          plan,
          childName: "",
          acceptProposal: true,
          onChildName: () => undefined,
          onAcceptProposal: () => undefined,
          onClose: () => events.push("close"),
          onKeepOne: () => events.push("keep"),
          onConfirm: () => events.push("confirm"),
        }),
      );
    });
    expect(document.activeElement?.textContent).toBe("Create these diagrams");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(events).toEqual(["close"]);
  });

  it("uses theme variables for the plan, the problems, and the buttons", () => {
    const start = css.indexOf(".split-sample {");
    const block = css.slice(start, css.indexOf(".editor-panels {", start));
    expect(block).toMatch(/var\(--/);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba?\(/);
    expect(block).toContain(":hover");
    expect(block).toContain(":focus-visible");
  });
});
