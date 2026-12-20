/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { TopologyPage } from "../src/pages/TopologyPage";

const topology = vi.hoisted(() => vi.fn());
const ouiStatus = vi.hoisted(() => vi.fn());
const syncOui = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      topology,
      readFile: vi.fn(async () => ({ path: "Lab.mmd", name: "Lab.mmd", content: "", mtimeMs: 0, size: 0, hash: "" })),
      ouiStatus,
      syncOui,
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ version: 1, items: [] })),
      templates: vi.fn(async () => ({ templates: [] })),
    },
  };
});

function render(node: ReactNode): { root: Root; host: HTMLDivElement } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { root, host };
}

describe("routing topology view", () => {
  const roots: Root[] = [];
  afterEach(() => {
    for (const root of roots) act(() => root.unmount());
    roots.length = 0;
    document.body.innerHTML = "";
    localStorage.clear();
  });

  it("shows coverage, the unknown style, and an optional trace highlight", async () => {
    topology.mockResolvedValue({
      path: "Lab.mmd",
      file: "Lab.topology.json",
      view: "2d",
      warning: "",
      fresh: true,
      model: {
        kind: "routing",
        summary: "Route tables for 1 of 2 routers seen",
        devices: [
          {
            id: "edge-rtr",
            name: "edge-rtr",
            platform: "",
            capability: "Router",
            capabilityClass: "router",
            managementIp: "10.1.0.1",
            software: "From edge-rtr routing table.",
            source: true,
          },
          {
            id: "unknown-1",
            name: "192.0.2.1",
            platform: "Unknown neighbor",
            capability: "Unknown neighbor 192.0.2.1. No routing table in this paste.",
            capabilityClass: "other",
            managementIp: "192.0.2.1",
            software: "Learned on edge-rtr GigabitEthernet0/0.",
            source: false,
            unknown: true,
          },
        ],
        links: [
          {
            id: "l1",
            localDevice: "edge-rtr",
            localPort: "BGP via 192.0.2.1",
            remoteDevice: "unknown-1",
            remotePort: "",
            mtu: "",
            note: "Seen from one side",
          },
        ],
      },
    });
    localStorage.setItem("nerdgram.tracePath", JSON.stringify({ path: "Lab.mmd", hops: ["edge-rtr", "unknown-1"] }));
    const view = render(
      <MemoryRouter initialEntries={["/topology/Lab.mmd"]}>
        <CommandPaletteRoot>
          <Routes>
            <Route path="/topology/*" element={<TopologyPage />} />
          </Routes>
        </CommandPaletteRoot>
      </MemoryRouter>,
    );
    roots.push(view.root);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(view.host.textContent).toContain("Route tables for 1 of 2 routers seen");
    expect(view.host.textContent).toContain("A dashed node is an unknown neighbor.");
    expect(view.host.querySelector(".topology-node.is-unknown")).toBeTruthy();
    expect(view.host.textContent).toContain("Highlight trace path");
    const highlight = [...view.host.querySelectorAll("label")].find((label) => label.textContent?.includes("Highlight trace path"));
    const input = highlight?.querySelector("input");
    act(() => {
      if (!(input instanceof HTMLInputElement)) throw new Error("missing highlight checkbox");
      input.click();
    });
    expect(view.host.querySelector(".topology-node.is-traced")).toBeTruthy();
    expect(view.host.querySelector(".topology-link.is-traced")).toBeTruthy();
    expect(view.host.textContent).not.toContain("Refresh vendor data");
  });

  it("shows the IEEE snapshot on a MAC inventory and rebuilds that view after refresh", async () => {
    ouiStatus.mockResolvedValue({
      source: "snapshot",
      generatedAt: "2026-12-05",
      counts: { "MA-L": 4, "MA-M": 1, "MA-S": 1, CID: 1 },
      rows: 7,
    });
    syncOui.mockResolvedValue({
      rows: 9,
      syncedAt: "2026-12-05T23:00:00.000Z",
      counts: { "MA-L": 5, "MA-M": 2, "MA-S": 1, CID: 1 },
    });
    topology.mockResolvedValue({
      path: "Lab.mmd",
      file: "Lab.topology.json",
      view: "2d",
      warning: "",
      fresh: true,
      model: {
        kind: "ports",
        summary: "",
        devices: [
          {
            id: "access-sw",
            name: "access-sw",
            platform: "",
            capability: "Switch",
            capabilityClass: "switch",
            managementIp: "",
            software: "",
            source: true,
          },
          {
            id: "mac-1",
            name: "0800.2800.0001",
            platform: "Unknown vendor",
            capability: "MAC 0800.2800.0001",
            capabilityClass: "other",
            managementIp: "",
            software: "Gi1/0/1",
            source: false,
            unknown: true,
          },
        ],
        links: [],
      },
    });
    const view = render(
      <MemoryRouter initialEntries={["/topology/Lab.mmd"]}>
        <CommandPaletteRoot>
          <Routes>
            <Route path="/topology/*" element={<TopologyPage />} />
          </Routes>
        </CommandPaletteRoot>
      </MemoryRouter>,
    );
    roots.push(view.root);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(view.host.textContent).toContain("Refresh vendor data");
    expect(view.host.textContent).toContain("IEEE snapshot 2026-12-05");
    expect(view.host.textContent).toContain("Unknown vendor");
    expect(view.host.textContent).not.toContain("Its router was not in this paste");
    expect(view.host.querySelector(".topology-node.is-unknown")).toBeTruthy();
    const button = [...view.host.querySelectorAll("button")].find((entry) => entry.textContent === "Refresh vendor data");
    topology.mockResolvedValueOnce({
      path: "Lab.mmd",
      file: "Lab.topology.json",
      view: "2d",
      warning: "",
      fresh: true,
      model: {
        kind: "ports",
        summary: "",
        devices: [
          {
            id: "mac-1",
            name: "0800.2800.0001 PCS Systemtechnik GmbH",
            platform: "PCS Systemtechnik GmbH",
            capability: "MAC 0800.2800.0001",
            capabilityClass: "station",
            managementIp: "",
            software: "Gi1/0/1",
            source: false,
          },
        ],
        links: [],
      },
    });
    await act(async () => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(syncOui).toHaveBeenCalled();
    expect(topology).toHaveBeenCalledWith("Lab.mmd", null, { rebuild: true });
    expect(view.host.textContent).toContain("PCS Systemtechnik GmbH");
    expect(view.host.textContent).toContain("The view was rebuilt.");
  });

  it("keeps the unknown style on theme tokens in light and dark", () => {
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/\.topology-node\.is-unknown\s*\{[^}]*fill:\s*var\(--bg-muted\)/);
    expect(css).toMatch(/\.topology-node\.is-unknown\s*\{[^}]*stroke:\s*var\(--ink-soft\)/);
    const light = css.match(/:root\s*\{([^}]+)\}/)?.[1] ?? "";
    const dark = css.match(/html\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1] ?? "";
    expect(light).toMatch(/--bg-muted:\s*#/);
    expect(light).toMatch(/--ink-soft:\s*#/);
    expect(dark).toMatch(/--bg-muted:\s*#/);
    expect(dark).toMatch(/--ink-soft:\s*#/);
  });
});
