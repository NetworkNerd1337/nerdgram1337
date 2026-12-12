/**
 * @vitest-environment happy-dom
 */
import { act, useState, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { DiagramToolsMenu } from "../src/components/DiagramToolsMenu";
import { LayerControls } from "../src/components/LayerControls";
import { SuggestGroupsDialog } from "../src/components/SuggestGroupsDialog";
import { saveStatusLabel } from "../src/lib/saveStatus";

const flowchart = "flowchart LR\n  A[Core] --> B[Access]\n";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function Tools({
  source = flowchart,
  readOnly = false,
  loaded = true,
  onSuggest = () => undefined,
  onLink = () => undefined,
  onLinks = () => undefined,
  onSource = () => undefined,
  extra = null,
}: {
  source?: string;
  readOnly?: boolean;
  loaded?: boolean;
  onSuggest?: () => void;
  onLink?: () => void;
  onLinks?: () => void;
  onSource?: (next: string) => void;
  extra?: ReactNode;
}) {
  const previewRef = { current: host };
  return (
    <>
      <DiagramToolsMenu
        source={source}
        path="Welcome.mmd"
        readOnly={readOnly}
        loaded={loaded}
        previewRef={previewRef}
        svgMark=""
        onSource={onSource}
        onSuggest={onSuggest}
        onLink={onLink}
        onLinks={onLinks}
      />
      <LayerControls
        source={source}
        path="Welcome.mmd"
        readOnly={readOnly}
        previewRef={previewRef}
        svgMark=""
        onSource={onSource}
        showToggle={false}
      />
      {extra}
    </>
  );
}

function renderTools(props: Parameters<typeof Tools>[0] = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(<Tools {...props} />);
  });
}

function openMenu() {
  const button = [...(host?.querySelectorAll("button") ?? [])].find((entry) => entry.textContent === "Diagram tools");
  if (!(button instanceof HTMLButtonElement)) throw new Error("missing Diagram tools");
  act(() => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  return button;
}

function item(name: string): HTMLButtonElement {
  const found = [...(host?.querySelectorAll('[role="menuitem"]') ?? [])].find((entry) => entry.textContent === name);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`missing ${name}`);
  return found;
}

describe("save status", () => {
  it("names saving, saved, and error, and stays quiet when there is nothing to say", () => {
    expect(saveStatusLabel("saving", false)).toBe("Saving…");
    expect(saveStatusLabel("saved", false)).toBe("Saved to disk");
    expect(saveStatusLabel("error", false)).toBe("Save failed");
    expect(saveStatusLabel("paused", false)).toBe("Autosave paused");
    expect(saveStatusLabel("idle", true)).toBe("Read-only");
    expect(saveStatusLabel("error", true)).toBe("Read-only");
    expect(saveStatusLabel("idle", false)).toBe("");
    const page = readFileSync(path.resolve("src/pages/EditorPage.tsx"), "utf8");
    const header = page.slice(page.indexOf('<header className="editor-top">'), page.indexOf("</header>"));
    expect(header.indexOf("status-pill")).toBeGreaterThan(header.indexOf("<EditorBreadcrumb"));
    expect(header.indexOf("status-pill")).toBeLessThan(header.indexOf("editor-top-actions"));
    expect(header).toContain("aria-live=\"polite\"");
    expect(header).not.toMatch(/editor-top-actions[\s\S]*status-pill/);
    const fit = page.slice(page.indexOf("Fit diagram to view") - 200, page.indexOf("Fit diagram to view") + 80);
    expect(page).toContain('title="Fit diagram to view"');
    expect(page).toContain('aria-label="Fit diagram to view"');
    expect(page).toContain(">\n                Fit\n");
    expect(fit).not.toContain("Reset pan and zoom");
    expect(page).not.toContain("preview-tools");
  });
});

describe("Diagram tools menu", () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
  });

  it("lists Layers, Suggest groups, Trace path, and Link to diagram for a flowchart", () => {
    const sources: string[] = [];
    const suggestions: number[] = [];
    const links: number[] = [];
    renderTools({
      onSource: (next) => sources.push(next),
      onSuggest: () => suggestions.push(1),
      onLink: () => links.push(1),
    });
    const button = openMenu();
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(item("Layers").getAttribute("aria-pressed")).toBe("false");
    expect(item("Suggest groups").getAttribute("data-testid")).toBe("suggest-groups");
    expect(item("Link to diagram…").getAttribute("data-testid")).toBe("link-to-diagram");
    expect(item("Links").getAttribute("data-testid")).toBe("diagram-links");
    expect(item("Trace path")).toBeTruthy();
    act(() => {
      item("Layers").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(sources[0]).toContain("layers: true");
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    openMenu();
    act(() => {
      item("Suggest groups").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(suggestions).toEqual([1]);
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    openMenu();
    act(() => {
      item("Link to diagram…").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(links).toEqual([1]);
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    openMenu();
    act(() => {
      item("Trace path").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector('[aria-label="Trace path"]')).toBeTruthy();
    expect(host?.querySelector('[role="menu"]')).toBeNull();
  });

  it("closes on Escape from the window and returns focus to the trigger", () => {
    renderTools();
    const button = openMenu();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("moves with the arrow keys and closes on Escape", () => {
    renderTools();
    const button = openMenu();
    expect(document.activeElement).toBe(item("Layers"));
    act(() => {
      host?.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(document.activeElement).toBe(item("Link to diagram…"));
    act(() => {
      host?.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("returns Escape from Suggest groups to the Diagram tools button", () => {
    function Flow() {
      const [open, setOpen] = useState(false);
      return (
        <Tools
          onSuggest={() => setOpen(true)}
          extra={
            open ? (
              <SuggestGroupsDialog source={flowchart} onClose={() => setOpen(false)} onAccept={() => setOpen(false)} />
            ) : null
          }
        />
      );
    }
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<Flow />);
    });
    const button = openMenu();
    act(() => {
      item("Suggest groups").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector("#suggest-groups-title")).toBeTruthy();
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host?.querySelector("#suggest-groups-title")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("leaves Layers and Trace path out of a diagram that is not a flowchart", () => {
    renderTools({ source: "sequenceDiagram\n  Alice->>Bob: Hi\n" });
    openMenu();
    expect(host?.textContent).toContain("Suggest groups");
    expect(host?.textContent).toContain("Link to diagram…");
    expect(host?.textContent).not.toContain("Layers");
    expect(host?.textContent).not.toContain("Trace path");
  });

  it("does not open Suggest groups while the diagram is read-only", () => {
    const suggestions: number[] = [];
    renderTools({ readOnly: true, onSuggest: () => suggestions.push(1) });
    openMenu();
    expect(item("Suggest groups").disabled).toBe(true);
    act(() => {
      item("Suggest groups").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(suggestions).toEqual([]);
  });
});
