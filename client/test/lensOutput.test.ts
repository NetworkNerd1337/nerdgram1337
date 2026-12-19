/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { applyDiagramPatch } from "../src/lib/frontMatter";
import { writeLayerChoice } from "../src/lib/layerPreview";
import { currentLensOutput, DIM_OPACITY, lensCaption, lensDimmer, lensFileTitle, lensOutputKey } from "../src/lib/lensOutput";
import { renderMermaid } from "../src/lib/mermaidRender";
import { previewNode } from "../src/lib/previewMarks";

const body = "flowchart LR\n  core[Core] --> wan1[WAN edge]\n  core --> br1[Branch]\n";
const tags = "%% nerdgram:tag core>wan1#0 circuit:WAN-100\n%% nerdgram:tag core l2 vlan:10\n%% nerdgram:tag br1 l2 vlan:20\n";

function withLayers(extra = tags): string {
  const on = applyDiagramPatch(body, { layers: true });
  if (!on.ok) throw new Error(on.error);
  return `${on.source}${extra}`;
}

function installTextBox(): void {
  const box = function (this: Element) {
    const text = this.textContent ?? "";
    return new DOMRect(0, 0, Math.max(24, text.trim().length * 8), text.trim() ? 20 : 8);
  };
  for (const ctor of [globalThis.SVGElement, globalThis.SVGGraphicsElement, globalThis.Element]) {
    Object.defineProperty(ctor.prototype, "getBBox", { configurable: true, value: box });
    Object.defineProperty(ctor.prototype, "getBoundingClientRect", { configurable: true, value: box });
  }
}

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("the lens in effect", () => {
  it("is null by default: no layers, or Everything with the whole diagram", () => {
    expect(currentLensOutput("Core.mmd", body + tags, "wan")).toBeNull();
    expect(currentLensOutput("Core.mmd", withLayers(), "everything")).toBeNull();
  });

  it("names a whole-diagram lens and carries its labels", () => {
    const output = currentLensOutput("Core.mmd", withLayers(), "wan");
    expect(output?.name).toBe("WAN lens");
    expect(output?.choice).toEqual({ kind: "circuit" });
    expect(output?.labels).toEqual({ ip: false, cable: false, circuit: true });
    expect(lensOutputKey(output)).toBe("wan\0circuits");
  });

  it("falls back to Everything when nothing fits the stored lens", () => {
    expect(currentLensOutput("Core.mmd", withLayers("%% nerdgram:tag core l2 vlan:10\n"), "wan")).toBeNull();
  });

  it("uses a finer view picked in View, with the lens's labels", () => {
    writeLayerChoice("Core.mmd", { kind: "vlan", id: 10 });
    const output = currentLensOutput("Core.mmd", withLayers(), "everything");
    expect(output?.choice).toEqual({ kind: "vlan", id: 10 });
    expect(output?.name).toMatch(/^VLAN 10/);
    expect(output?.labels).toBeNull();
    // A view for another diagram does not apply.
    expect(currentLensOutput("Other.mmd", withLayers(), "everything")).toBeNull();
  });

  it("names the view in exported files", () => {
    const output = { name: "WAN lens" };
    expect(lensFileTitle("Core", output)).toBe("Core (WAN lens)");
    expect(lensCaption(output)).toBe("WAN lens. Parts outside it are dimmed.");
  });
});

describe("dimming a drawing for a lens", () => {
  it("dims what the view hides with an opacity attribute that works outside the app", async () => {
    installTextBox();
    const source = withLayers();
    const drawn = await renderMermaid(source);
    const host = document.createElement("div");
    const parsed = new DOMParser().parseFromString(drawn.svg, "image/svg+xml");
    host.appendChild(document.importNode(parsed.documentElement, true));
    document.body.appendChild(host);

    const dim = await lensDimmer(source, { kind: "circuit" });
    expect(dim).not.toBeNull();
    dim?.(host);
    expect(previewNode(host, "br1")?.getAttribute("opacity")).toBe(DIM_OPACITY);
    expect(previewNode(host, "core")?.hasAttribute("opacity")).toBe(false);
    expect(previewNode(host, "wan1")?.hasAttribute("opacity")).toBe(false);
    const paths = [...host.querySelectorAll("path")];
    expect(paths.find((path) => path.id.endsWith("-L_core_br1_0"))?.getAttribute("opacity")).toBe(DIM_OPACITY);
    expect(paths.find((path) => path.id.endsWith("-L_core_wan1_0"))?.hasAttribute("opacity")).toBe(false);
  });

  it("has nothing to dim for the whole diagram", async () => {
    expect(await lensDimmer(withLayers(), { kind: "all" })).toBeNull();
  });
});
