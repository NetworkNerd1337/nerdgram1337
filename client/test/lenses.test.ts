/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { layerChoices, parseElementTags } from "../../server/src/diagramLayers.ts";
import { effectiveLens, lensAvailable, lensById, lensLabelHint, LENSES, readLens, writeLens } from "../src/lib/lenses";
import { labeledSource } from "../src/lib/ipLabels";

const catalog = (tags: string) => layerChoices(parseElementTags(`flowchart LR\n  A --> B\n${tags}`));

describe("lenses", () => {
  afterEach(() => localStorage.clear());

  it("lists the five lenses in order, each with its view and labels", () => {
    expect(LENSES.map((lens) => lens.id)).toEqual(["physical", "switching", "routing", "wan", "everything"]);
    expect(lensById("physical").view).toEqual({ kind: "layer", id: "l1" });
    expect(lensById("switching").labels).toEqual({ ip: "vlans", cable: false, circuit: false });
    expect(lensById("routing").labels).toEqual({ ip: true, cable: false, circuit: false });
    expect(lensById("wan").view).toEqual({ kind: "circuit" });
    expect(lensById("everything").labels).toBeNull();
  });

  it("offers a lens only when the diagram has something it shows", () => {
    const tagged = catalog("%% nerdgram:tag A>B#0 l1 circuit:EXA-1\n");
    expect(lensAvailable("physical", tagged)).toBe(true);
    expect(lensAvailable("wan", tagged)).toBe(true);
    expect(lensAvailable("switching", tagged)).toBe(false);
    expect(lensAvailable("routing", tagged)).toBe(false);
    expect(lensAvailable("everything", catalog(""))).toBe(true);
    expect(lensAvailable("physical", catalog(""))).toBe(false);
  });

  it("falls back to Everything with layers off or when the stored lens no longer fits", () => {
    const tagged = catalog("%% nerdgram:tag A l2\n");
    expect(effectiveLens("switching", tagged, true)).toBe("switching");
    expect(effectiveLens("switching", tagged, false)).toBe("everything");
    expect(effectiveLens("routing", tagged, true)).toBe("everything");
  });

  it("names the labels the preview draws", () => {
    const all = { ip: true, cable: true, circuit: true };
    expect(lensLabelHint("physical", all)).toBe("Cable labels");
    expect(lensLabelHint("switching", all)).toBe("VLAN labels");
    expect(lensLabelHint("wan", { ...all, circuit: false })).toBe("Circuit labels are off");
    expect(lensLabelHint("everything", all)).toBe("IP, cable, and circuit labels");
    expect(lensLabelHint("everything", { ip: false, cable: true, circuit: true })).toBe("Cable and circuit labels");
    expect(lensLabelHint("everything", { ip: false, cable: false, circuit: false })).toBe("No labels");
  });

  it("keeps the lens per diagram in this browser, and reads a bad entry as Everything", () => {
    expect(readLens("Lab/One.mmd")).toBe("everything");
    writeLens("Lab/One.mmd", "wan");
    writeLens("Lab/Two.mmd", "physical");
    expect(readLens("Lab/One.mmd")).toBe("wan");
    expect(readLens("Lab/Two.mmd")).toBe("physical");
    localStorage.setItem("nerdgram.lens", JSON.stringify({ "Lab/One.mmd": "sideways" }));
    expect(readLens("Lab/One.mmd")).toBe("everything");
    localStorage.setItem("nerdgram.lens", "{not json");
    expect(readLens("Lab/One.mmd")).toBe("everything");
  });

  it("narrows the drawn labels without touching the file's text", () => {
    const source = "---\nnerdgram:\n  layers: true\n  ipLabels: true\n---\nflowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 l2 vlan:10 subnet:10.9.0.0/30\n";
    expect(labeledSource(source, {})).toContain('A -->|"VLAN 10 · 10.9.0.0/30"| B');
    expect(labeledSource(source, {}, lensById("switching").labels ?? undefined)).toContain('A -->|"VLAN 10"| B');
    expect(labeledSource(source, {}, lensById("physical").labels ?? undefined)).not.toContain("-->|");
  });
});
