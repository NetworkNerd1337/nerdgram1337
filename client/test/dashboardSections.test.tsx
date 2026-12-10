/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DASHBOARD_CABLES_OPEN_KEY, DASHBOARD_DIAGRAMS_OPEN_KEY, DASHBOARD_FOLDERS_OPEN_KEY, DashboardSection } from "../src/components/DashboardSection";
import { ImportButton } from "../src/components/ImportButton";
import { SUPPORTED_IMPORT_LINE } from "../src/lib/importRecognize";

function tip(): HTMLElement | null {
  return document.querySelector("[role='tooltip']");
}

describe("dashboard sections", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    localStorage.clear();
  });

  function render(count = 3) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <DashboardSection id="dashboard-folders" title="Folders" count={count} storageKey={DASHBOARD_FOLDERS_OPEN_KEY}>
          <p>Lab</p>
        </DashboardSection>,
      );
    });
  }

  it("starts open, shows the count, and remembers a collapse in this browser", () => {
    render();
    const button = document.querySelector("button.section-toggle");
    expect(button?.textContent).toContain("Folders (3)");
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    expect(button?.getAttribute("aria-controls")).toBe("dashboard-folders");
    expect(document.getElementById("dashboard-folders")?.textContent).toContain("Lab");
    expect(button?.querySelector(".tree-chevron")).toBeTruthy();
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.querySelector("button.section-toggle")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("dashboard-folders")).toBeNull();
    expect(localStorage.getItem(DASHBOARD_FOLDERS_OPEN_KEY)).toBe("0");
    act(() => root?.unmount());
    render(1);
    expect(document.querySelector("button.section-toggle")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("button.section-toggle")?.textContent).toContain("Folders (1)");
  });

  it("is controlled by the open prop: open true shows children", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <DashboardSection id="dashboard-diagrams" title="Diagrams" count={2} storageKey={DASHBOARD_DIAGRAMS_OPEN_KEY} open={true}>
          <p>Diagram</p>
        </DashboardSection>,
      );
    });
    expect(document.getElementById("dashboard-diagrams")?.textContent).toContain("Diagram");
    expect(document.querySelector("button.section-toggle")?.getAttribute("aria-expanded")).toBe("true");
    act(() => root?.unmount());
    document.body.innerHTML = "";
  });

  it("is controlled by the open prop: open false hides children", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <DashboardSection id="dashboard-cables" title="Cable maps" count={1} storageKey={DASHBOARD_CABLES_OPEN_KEY} open={false}>
          <p>Cable</p>
        </DashboardSection>,
      );
    });
    expect(document.getElementById("dashboard-cables")).toBeNull();
    expect(document.querySelector("button.section-toggle")?.getAttribute("aria-expanded")).toBe("false");
    act(() => root?.unmount());
    document.body.innerHTML = "";
  });

  it("toggling a controlled section calls onToggle with the next value", () => {
    const onToggle = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <DashboardSection id="dashboard-folders" title="Folders" count={3} storageKey={DASHBOARD_FOLDERS_OPEN_KEY} open={true} onToggle={onToggle}>
          <p>Lab</p>
        </DashboardSection>,
      );
    });
    expect(onToggle).not.toHaveBeenCalled();
    const button = document.querySelector("button.section-toggle");
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onToggle).toHaveBeenCalledWith(false);
    // Controlled: the parent must update openProp for the DOM to change.
    expect(document.getElementById("dashboard-folders")?.textContent).toContain("Lab");
    act(() => root?.unmount());
    document.body.innerHTML = "";
  });

  it("open prop drives visibility: false hides, true shows", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <DashboardSection id="dashboard-diagrams" title="Diagrams" count={2} storageKey={DASHBOARD_DIAGRAMS_OPEN_KEY} open={false}>
          <p>Diagram</p>
        </DashboardSection>,
      );
    });
    expect(document.getElementById("dashboard-diagrams")).toBeNull();
    act(() => {
      root?.render(
        <DashboardSection id="dashboard-diagrams" title="Diagrams" count={2} storageKey={DASHBOARD_DIAGRAMS_OPEN_KEY} open={true}>
          <p>Diagram</p>
        </DashboardSection>,
      );
    });
    expect(document.getElementById("dashboard-diagrams")?.textContent).toContain("Diagram");
    act(() => root?.unmount());
    document.body.innerHTML = "";
  });
});

describe("Import button tooltip", () => {
  let root: Root | null = null;
  const onClick = vi.fn();

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    onClick.mockReset();
  });

  function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<ImportButton onClick={onClick} />);
    });
  }

  function button(): HTMLButtonElement {
    const node = document.querySelector("button");
    if (!(node instanceof HTMLButtonElement)) throw new Error("missing Import");
    return node;
  }

  it("shows the import note only while the button is hovered or focused", () => {
    render();
    expect(button().getAttribute("title")).toBeNull();
    expect(document.body.textContent).not.toContain("Import supports Mermaid");
    expect(tip()).toBeNull();
    act(() => {
      button().dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(tip()?.textContent).toBe(SUPPORTED_IMPORT_LINE);
    expect(button().getAttribute("aria-describedby")).toBe("import-supports-tip");
    act(() => {
      button().dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    });
    expect(tip()).toBeNull();
    expect(document.body.textContent).not.toContain("Import supports Mermaid");
    act(() => {
      button().focus();
    });
    expect(tip()?.textContent).toContain("Import supports Mermaid");
    act(() => {
      button().blur();
    });
    expect(tip()).toBeNull();
    expect(document.body.textContent).not.toContain("Import supports Mermaid");
  });

  it("hides the note on scroll and on click", () => {
    render();
    act(() => {
      button().dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(tip()).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(tip()).toBeNull();
    act(() => {
      button().focus();
    });
    expect(tip()).toBeTruthy();
    act(() => {
      button().click();
    });
    expect(tip()).toBeNull();
    expect(onClick).toHaveBeenCalledOnce();
    expect(document.body.textContent).not.toContain("Import supports Mermaid");
  });

  it("does not print the import sentence on the dashboard", () => {
    const source = readFileSync(resolve("src/pages/DashboardPage.tsx"), "utf8");
    expect(source).not.toContain("import-hint");
    expect(source).not.toContain("SUPPORTED_IMPORT_LINE");
  });
});
