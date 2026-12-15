/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cablePreviewSvg } from "../../server/src/cableMap/views.ts";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";
import { CableStart } from "../src/cable/CableStart";
import { cableFolderLabel, cableMapsInFolder, cableMapsMatching, cableMatchReason, sortCableMaps } from "../src/lib/cableLibrary";
import { CableMapCards } from "../src/pages/DashboardPage";
import type { CableMapIndex } from "../src/hooks/useWorkspace";

const maps: CableMapIndex[] = [
  { path: "Sites/Zebra.cablemap.json", name: "Zebra", mtimeMs: 10, runs: 0, labels: [], preview: cablePreviewSvg(emptyCableMap("Zebra")) },
  { path: "Sites/Alpha.cablemap.json", name: "Alpha", mtimeMs: 20, runs: 2, labels: ["A-1"], tags: ["fiber"], preview: cablePreviewSvg(emptyCableMap("Alpha")) },
  { path: "Other/Beta.cablemap.json", name: "Beta", mtimeMs: 30, runs: 1, labels: ["B-1"], preview: cablePreviewSvg(emptyCableMap("Beta")) },
];

describe("cable map cards", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("sorts by name, filters by folder and search, and renders cards and actions", async () => {
    expect(sortCableMaps(maps).map((map) => map.name)).toEqual(["Alpha", "Beta", "Zebra"]);
    expect(cableMapsInFolder(maps, "Sites").map((map) => map.name).sort()).toEqual(["Alpha", "Zebra"]);
    expect(cableMapsMatching(maps, "a-1").map((map) => map.name)).toEqual(["Alpha"]);
    expect(cableMapsMatching(maps, "fiber").map((map) => map.name)).toEqual(["Alpha"]);
    expect(cableMapsMatching(maps, "fiber", true)).toEqual([]);
    expect(cableMapsMatching(maps, "alpha", true).map((map) => map.name)).toEqual(["Alpha"]);
    expect(cableMatchReason(maps[1], "alpha", true)?.label).toBe("File name");
    const stored = { path: "lab-mdf.cablemap.json", name: "MDF and two IDFs", mtimeMs: 1, runs: 1, labels: ["closet-1"], tags: [] };
    expect(cableMapsMatching([stored], "two IDFs", true)).toEqual([]);
    expect(cableMapsMatching([stored], "Single IDF", true)).toEqual([]);
    expect(cableMapsMatching([stored], "lab-mdf", true).map((map) => map.path)).toEqual(["lab-mdf.cablemap.json"]);
    expect(cableMatchReason(stored, "lab-mdf", true)?.label).toBe("File name");
    expect(cableMatchReason(stored, "two IDFs")?.label).toBe("Name");
    expect(cableFolderLabel("Sites/Alpha.cablemap.json")).toBe("Sites");
    expect(cableFolderLabel("Alpha.cablemap.json")).toBe("");
    expect(cableMatchReason(maps[1], "fiber")?.label).toBe("Tag");
    expect(cableMatchReason(maps[1], "a-1")?.label).toBe("Cable ID");

    const onRename = vi.fn();
    const onDelete = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const noop = () => undefined;
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableMapCards
            maps={sortCableMaps(cableMapsInFolder(maps, "Sites"))}
            view="grid"
            favorited={() => false}
            dragPath={null}
            onDragStart={noop}
            onDragEnd={noop}
            onDragOver={noop}
            onDrop={noop}
            onFavorite={noop}
            onPresent={noop}
            onRename={onRename}
            onMove={noop}
            onDuplicate={noop}
            onDelete={onDelete}
            onShare={noop}
            onTag={noop}
          />
        </MemoryRouter>,
      );
    });
    const names = [...host.querySelectorAll("h3")].map((node) => node.textContent);
    expect(names).toEqual(["Alpha", "Zebra"]);
    expect(host.querySelector(".card-grid")).toBeTruthy();
    expect(host.textContent).not.toContain("Sites");
    expect(host.textContent).toContain("No cable runs yet");
    expect(host.querySelector("a[aria-label='Open Alpha']")?.getAttribute("href")).toBe("/tools/cables/edit/Sites/Alpha.cablemap.json");
    const rename = [...host.querySelectorAll("button")].find((button) => button.textContent === "Rename");
    const remove = [...host.querySelectorAll("button")].find((button) => button.textContent === "Delete");
    await act(async () => {
      rename?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      remove?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onRename).toHaveBeenCalledWith("Sites/Alpha.cablemap.json");
    expect(onDelete).toHaveBeenCalledWith("Sites/Alpha.cablemap.json");
    const share = [...host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "Share Alpha as HTML");
    expect(share?.textContent).toBe("Share");
    expect(share?.className).toContain("btn btn-ghost");
    expect(host.textContent).toContain("fiber");
  });

  it("uses the list layout and the empty state link", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const noop = () => undefined;
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableMapCards
            maps={[]}
            view="list"
            favorited={() => false}
            dragPath={null}
            onDragStart={noop}
            onDragEnd={noop}
            onDragOver={noop}
            onDrop={noop}
            onFavorite={noop}
            onPresent={noop}
            onRename={noop}
            onMove={noop}
            onDuplicate={noop}
            onDelete={noop}
            onShare={noop}
            onTag={noop}
          />
        </MemoryRouter>,
      );
    });
    expect(host.querySelector(".empty-state")?.textContent).toContain("No cable maps here yet");
    const link = host.querySelector(".empty-state a");
    expect(link?.textContent).toBe("templates");
    expect(link?.getAttribute("href")).toBe("/templates?category=Cable%20maps#template-cable-maps");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.slice(css.indexOf(".empty-state a {"), css.indexOf(".error-banner {"));
    expect(rule).toMatch(/color:\s*var\(--accent\)/);
    expect(rule).toMatch(/text-decoration:\s*underline/);
    expect(rule).toMatch(/a:hover,\s*\n\.empty-state a:focus-visible/);
    expect(rule).toMatch(/outline:\s*2px solid var\(--accent\)/);
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
  });

  it("puts Grid and List on the right and marks the pressed view", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableStart maps={[]} query="" onQuery={() => undefined} onDraft={() => undefined} tree={[]} onChanged={() => undefined} />
        </MemoryRouter>,
      );
    });
    const bar = host.querySelector(".cable-library-bar");
    const toggle = bar?.querySelector(".toolbar-end .view-toggle");
    expect(toggle).toBeTruthy();
    expect(bar?.querySelector(".cable-field")).toBeTruthy();
    const grid = [...(toggle?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Grid");
    const list = [...(toggle?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "List");
    expect(grid?.getAttribute("aria-pressed")).toBe("true");
    expect(list?.getAttribute("aria-pressed")).toBe("false");
    await act(async () => {
      list?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(grid?.getAttribute("aria-pressed")).toBe("false");
    expect(list?.getAttribute("aria-pressed")).toBe("true");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const layout = css.slice(css.indexOf(".cable-library-bar {"), css.indexOf(".cable-field,"));
    expect(layout).toMatch(/flex-wrap:\s*wrap/);
    expect(layout).toMatch(/gap:\s*var\(--dialog-gap\)/);
    expect(layout).toMatch(/margin-left:\s*auto/);
    expect(layout).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
  });

  it("uses the file name for a copy and does not repeat the stored name", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const noop = () => undefined;
    const copy: CableMapIndex = {
      path: "Sites/Echo (copy).cablemap.json",
      name: "Echo",
      mtimeMs: 1,
      runs: 0,
      labels: [],
      preview: cablePreviewSvg(emptyCableMap("Echo")),
    };
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableMapCards
            maps={[copy]}
            view="grid"
            favorited={() => false}
            dragPath={null}
            onDragStart={noop}
            onDragEnd={noop}
            onDragOver={noop}
            onDrop={noop}
            onFavorite={noop}
            onPresent={noop}
            onRename={noop}
            onMove={noop}
            onDuplicate={noop}
            onDelete={noop}
            onShare={noop}
          />
        </MemoryRouter>,
      );
    });
    expect(host.querySelector("h3")?.textContent).toBe("Echo (copy)");
    const lines = [...host.querySelectorAll(".card-title-line")].map((node) => node.textContent);
    expect(lines).not.toContain("Echo");
  });

  it("omits a folder line at the workspace root and shows why a search matched", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const noop = () => undefined;
    const rootMap: CableMapIndex = {
      path: "Alpha.cablemap.json",
      name: "Alpha",
      mtimeMs: 1,
      runs: 1,
      labels: ["A-1"],
      tags: ["fiber"],
      preview: cablePreviewSvg(emptyCableMap("Alpha")),
    };
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableMapCards
            maps={[rootMap]}
            view="grid"
            query="fiber"
            favorited={() => false}
            dragPath={null}
            onDragStart={noop}
            onDragEnd={noop}
            onDragOver={noop}
            onDrop={noop}
            onFavorite={noop}
            onPresent={noop}
            onRename={noop}
            onMove={noop}
            onDuplicate={noop}
            onDelete={noop}
            onShare={noop}
            onTag={noop}
          />
        </MemoryRouter>,
      );
    });
    expect(host.textContent).not.toContain("Library root");
    expect(host.textContent).not.toContain("Workspace root");
    expect(host.querySelector(".search-snippet")?.textContent).toContain("Tag");
    expect(host.querySelector(".search-snippet")?.textContent).toContain("fiber");
    const share = [...host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "Share Alpha as HTML");
    expect(share?.textContent).toBe("Share");
  });

  it("puts Share on a list row and calls it with the map path", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const onShare = vi.fn();
    const noop = () => undefined;
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableMapCards
            maps={maps.slice(0, 1)}
            view="list"
            favorited={() => false}
            dragPath={null}
            onDragStart={noop}
            onDragEnd={noop}
            onDragOver={noop}
            onDrop={noop}
            onFavorite={noop}
            onPresent={noop}
            onRename={noop}
            onMove={noop}
            onDuplicate={noop}
            onDelete={noop}
            onShare={onShare}
            onTag={noop}
          />
        </MemoryRouter>,
      );
    });
    expect(host.querySelector(".list-view")).toBeTruthy();
    const share = host.querySelector<HTMLButtonElement>("[aria-label='Share Zebra as HTML']");
    expect(share?.textContent).toBe("Share");
    await act(async () => {
      share?.click();
    });
    expect(onShare).toHaveBeenCalledWith("Sites/Zebra.cablemap.json");
  });
});
