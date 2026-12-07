/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { DocsGuidePage } from "../src/pages/DocsGuidePage";
import { mockHappyFetch } from "./mockHappyFetch";

vi.mock("../src/api", () => ({
  api: {
    docPage: vi.fn(async () => ({
      path: "docs/features.md",
      markdown: "# Guide\n\n## Tokens\n\nA long page.\n",
    })),
    version: vi.fn(async () => ({ version: "2.7.8", codename: "Chronometer" })),
  },
}));

function Harness() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate("/docs/docs/features.md#tokens")}>
        Section
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <DocsGuidePage />
    </>
  );
}

describe("docs guide scroll", () => {
  let root: Root | null = null;
  const scrolled: number[] = [];

  beforeEach(() => {
    mockHappyFetch();
    scrolled.length = 0;
    window.scrollTo = ((x?: number, y?: number) => {
      scrolled.push(typeof y === "number" ? y : 0);
      void x;
    }) as typeof window.scrollTo;
    Element.prototype.scrollIntoView = () => undefined;
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("scrolls a new page to the top and leaves Back on the restored position", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/docs/docs/features.md"]}>
          <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
            <Harness />
          </PaletteContext.Provider>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(scrolled).toEqual([0]);

    const section = [...document.querySelectorAll("button")].find((item) => item.textContent === "Section");
    await act(async () => {
      section?.click();
    });
    expect(scrolled).toEqual([0]);

    const back = [...document.querySelectorAll("button")].find((item) => item.textContent === "Back");
    await act(async () => {
      back?.click();
    });
    expect(scrolled).toEqual([0]);
  });
});
