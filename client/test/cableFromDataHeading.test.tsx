/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { CableFromData } from "../src/cable/CableFromData";
import { CableMapPage } from "../src/pages/CableMapPage";

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const listCableMaps = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: { ...actual.api, tree, bookmarks, listCableMaps },
  };
});

describe("cable generate from data heading", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("puts the intro and a dismissible note before the step trail, with no extra heading", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <CableFromData onDraft={() => undefined} />
        </MemoryRouter>,
      );
    });
    expect(host.querySelector("h1")).toBeNull();
    const hint = host.querySelector(".generate-hint");
    const steps = host.querySelector(".generate-steps");
    const banner = host.querySelector(".status-banner");
    expect(hint?.textContent).toContain("This list is only for cabling");
    expect(banner?.textContent).toContain("This schedule reflects the data you paste");
    expect(banner?.compareDocumentPosition(steps!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(hint?.compareDocumentPosition(steps!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(steps?.textContent).toContain("Source");
    expect(steps?.textContent).toContain("Paste");
    expect(steps?.textContent).toContain("Review");
    const dismiss = host.querySelector<HTMLButtonElement>('button[aria-label="Dismiss message"]');
    act(() => {
      dismiss?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelector(".status-banner")).toBeNull();
  });

  it("gives the from-data page a single heading", async () => {
    tree.mockResolvedValue({ tree: [] });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    listCableMaps.mockResolvedValue({ maps: [] });
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
          <MemoryRouter initialEntries={["/tools/cables/from-data"]}>
            <CableMapPage />
          </MemoryRouter>
        </PaletteContext.Provider>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const headings = [...document.querySelectorAll("h1")].map((heading) => heading.textContent);
    expect(headings).toEqual(["Generate a cable map from data"]);
  });
});
