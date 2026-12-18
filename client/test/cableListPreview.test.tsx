/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { CableMapIndex } from "../src/hooks/useWorkspace";
import { CableMapCards } from "../src/pages/DashboardPage";

const map: CableMapIndex = {
  path: "SingleIDF.cablemap.json",
  name: "SingleIDF",
  mtimeMs: 1_700_000_000_000,
  runs: 2,
  labels: ["IDF"],
  preview: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24">Single IDF</text></svg>`,
  tags: [],
};

const noop = () => undefined;

function render(view: "grid" | "list") {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <MemoryRouter>
        <CableMapCards
          maps={[map]}
          view={view}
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
  return { host, root };
}

describe("cable map list rows", () => {
  const roots: Root[] = [];

  afterEach(() => {
    for (const root of roots) act(() => root.unmount());
    roots.length = 0;
    document.body.innerHTML = "";
  });

  it("omits the preview in list view and keeps it on the grid card", () => {
    const list = render("list");
    roots.push(list.root);
    const row = list.host.querySelector(".list-row");
    expect(row?.querySelector(".cable-card-preview, .cable-list-preview, svg")).toBeNull();
    expect(row?.querySelector("a")?.textContent).toContain("SingleIDF");
    expect(row?.textContent).toContain("Bookmark");
    expect(row?.textContent).toContain("Present");
    expect(row?.textContent).toContain("Share");
    expect(row?.textContent).toContain("Rename");
    expect(row?.textContent).toContain("Move to folder");
    expect(row?.textContent).toContain("Duplicate");
    expect(row?.textContent).toContain("Delete");

    const grid = render("grid");
    roots.push(grid.root);
    const card = grid.host.querySelector(".card");
    expect(card?.querySelector(".cable-card-preview svg")).toBeTruthy();
    expect(card?.textContent).toContain("SingleIDF");
  });
});
