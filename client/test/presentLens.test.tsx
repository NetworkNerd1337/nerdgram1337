/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PresentationView } from "../src/components/PresentationView";
import { lensDimmer } from "../src/lib/lensOutput";

vi.mock("../src/api", () => ({
  api: {
    tree: async () => ({ tree: [] }),
  },
}));

vi.mock("../src/lib/mermaidRender", () => ({
  renderMermaid: async () => ({
    id: "mock",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><g class="node" id="flowchart-br1-1"></g></svg>`,
  }),
}));

vi.mock("../src/lib/lensOutput", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/lensOutput")>("../src/lib/lensOutput");
  return {
    ...actual,
    lensDimmer: vi.fn(async () => (svg: ParentNode) => svg.querySelector("#flowchart-br1-1")?.setAttribute("opacity", actual.DIM_OPACITY)),
  };
});

const SOURCE = "flowchart LR\n  core --> br1\n";
const WAN = { name: "WAN lens", labels: { ip: false, cable: false, circuit: true }, choice: { kind: "circuit" as const } };

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.mocked(lensDimmer).mockClear();
});

async function present(lens: typeof WAN | null) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(<PresentationView source={SOURCE} path="Core.mmd" lens={lens} onExit={() => undefined} />);
  });
  for (let index = 0; index < 4; index += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

describe("Present this lens", () => {
  it("names the lens and dims what it hides", async () => {
    await present(WAN);
    expect(document.querySelector("[data-testid='present-lens']")?.textContent).toBe("WAN lens. Parts outside it are dimmed.");
    expect(lensDimmer).toHaveBeenCalledWith(SOURCE, { kind: "circuit" });
    expect(document.querySelector(".presentation-canvas #flowchart-br1-1")?.getAttribute("opacity")).toBe("0.22");
  });

  it("is the full diagram with no caption by default", async () => {
    await present(null);
    expect(document.querySelector("[data-testid='present-lens']")).toBeNull();
    expect(lensDimmer).not.toHaveBeenCalled();
    expect(document.querySelector(".presentation-canvas #flowchart-br1-1")?.hasAttribute("opacity")).toBe(false);
  });
});
