/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { MouseEvent as ReactMouseEvent } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ExportFormatMenu } from "../src/components/LabExportGroup";

const exporters = [
  { id: "ansible", name: "Ansible inventory", description: "Inventory" },
  { id: "cml", name: "CML lab", description: "Lab" },
  { id: "containerlab", name: "containerlab topology", description: "Lab file" },
  { id: "eve-ng", name: "EVE-NG lab", description: "Lab" },
  { id: "gns3", name: "GNS3 project", description: "Project" },
  { id: "nornir", name: "Nornir inventory", description: "Inventory" },
  { id: "pyats", name: "pyATS testbed", description: "Testbed YAML" },
];

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function renderMenu(
  enabled: boolean,
  onLab: (id: string) => void = () => undefined,
  onImage: (format: string, transparent?: boolean) => void = () => undefined,
  list: typeof exporters | [] = exporters,
  onOpenGenerate?: (event: ReactMouseEvent<HTMLAnchorElement>) => void,
) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <MemoryRouter>
        <ExportFormatMenu
          exporters={list}
          enabled={enabled}
          onImage={onImage}
          onLab={onLab}
          onOpenGenerate={onOpenGenerate}
        />
      </MemoryRouter>,
    );
  });
}

function openMenu() {
  const button = host?.querySelector("button");
  if (!(button instanceof HTMLButtonElement)) throw new Error("missing Export");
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

describe("editor Export menu", () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
  });

  it("lists image formats and enabled lab files when the diagram has network data", () => {
    const labs: string[] = [];
    const images: string[] = [];
    renderMenu(true, (id) => labs.push(id), (format, transparent) => images.push(transparent ? `${format}-transparent` : format));
    expect(host?.textContent).toBe("Export");
    expect(host?.querySelector("select")).toBeNull();
    const button = openMenu();
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(host?.textContent).toContain("Image and document");
    expect(host?.textContent).toContain("Lab and automation");
    expect(host?.textContent).not.toContain("Available for diagrams built from network data.");
    expect(host?.textContent).not.toContain("Needs network data");
    for (const name of ["SVG", "PNG", "PNG (transparent)", "JPG", "PDF", "HTML"]) {
      expect(item(name).getAttribute("aria-disabled")).toBeNull();
    }
    for (const exporter of exporters) {
      expect(item(exporter.name).getAttribute("aria-disabled")).toBeNull();
    }
    act(() => {
      item("containerlab topology").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(labs).toEqual(["containerlab"]);
    openMenu();
    act(() => {
      item("SVG").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    openMenu();
    act(() => {
      item("HTML").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(images).toEqual(["svg", "html"]);
  });

  it("disables lab files and offers Generate from data when the diagram has no network data", () => {
    const labs: string[] = [];
    const images: string[] = [];
    const clicks: number[] = [];
    renderMenu(
      false,
      (id) => labs.push(id),
      (format, transparent) => images.push(transparent ? `${format}-transparent` : format),
      exporters,
      (event) => {
        clicks.push(event.button);
        event.preventDefault();
      },
    );
    openMenu();
    const note = host?.querySelector(".export-menu-note");
    expect(note?.textContent).toContain("Available for diagrams built from network data.");
    const link = note?.querySelector("a");
    expect(link?.textContent).toBe("Generate from data…");
    expect(link?.getAttribute("href")).toBe("/generate");
    act(() => {
      link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(clicks).toEqual([0]);
    expect(item("pyATS testbed").getAttribute("aria-disabled")).toBe("true");
    act(() => {
      item("pyATS testbed").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(labs).toEqual([]);
    act(() => {
      item("pyATS testbed").focus();
      host?.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    expect(labs).toEqual([]);
    expect(host?.querySelector('[role="menu"]')).not.toBeNull();
    act(() => {
      item("PNG (transparent)").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(images).toEqual(["png-transparent"]);
  });

  it("closes on a pointer outside the menu and leaves focus there", () => {
    renderMenu(true);
    openMenu();
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    act(() => {
      outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("moves with the arrow keys and closes on Escape", () => {
    renderMenu(true);
    const button = host?.querySelector("button");
    if (!(button instanceof HTMLButtonElement)) throw new Error("missing Export");
    act(() => {
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(host?.querySelector('[role="menu"]')).not.toBeNull();
    expect(document.activeElement).toBe(item("SVG"));
    const menu = host?.querySelector('[role="menu"]');
    act(() => {
      menu?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(document.activeElement).toBe(item("PNG"));
    act(() => {
      menu?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    openMenu();
    act(() => {
      host?.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host?.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("leaves Lab and automation out when no exporters are installed", () => {
    renderMenu(false, () => undefined, () => undefined, []);
    openMenu();
    expect(host?.textContent).toContain("Image and document");
    expect(host?.textContent).not.toContain("Lab and automation");
    expect(host?.querySelector(".export-menu-note")).toBeNull();
  });
});
