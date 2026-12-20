import { describe, expect, it } from "vitest";
import { mermaidPreviewScrollLines } from "../src/lib/generateWizard";
import { recognizeImport } from "../src/lib/importRecognize";
import { DIAGRAM_START_LINE } from "../src/lib/mermaidKeywords";

const textFile = (name: string, text: string) => recognizeImport(name, new TextEncoder().encode(text));

describe("Mermaid 13 diagram keywords", () => {
  it.each([
    "block\n  columns 2\n  Core Edge\n",
    "block-beta\n  columns 2\n  Core Edge\n",
    "packet\n  0-15: \"Source port\"\n",
    "sankey\n  WAN,Core,10\n",
    "xychart\n  bar [1, 2]\n",
    "architecture\n  service core(server)[Core]\n",
    "radar\n  axis a, b, c\n",
    "treemap\n  \"Core\": 10\n",
    "venn\n  set A\n",
    "wardley\n  title Map\n",
    "treeView\n  root\n",
    "swimlane\n  lane A\n",
    "railroad-ebnf\n  rule = \"a\" ;\n",
    "zenuml\n  A.call()\n",
  ])("imports a .txt paste that starts with %j", (source) => {
    const result = textFile("paste.txt", source);
    expect(result.kind).toBe("mermaid");
    expect(result.action).toBe("diagram");
  });

  it("does not read a CSV header that starts with a diagram word as Mermaid", () => {
    const result = textFile("plan.txt", "block,vlan,site\n10.0.0.0/24,10,HQ\n10.0.1.0/24,20,HQ\n");
    expect(result.kind).toBe("csv");
  });

  it("needs the keyword as a whole word", () => {
    expect(DIAGRAM_START_LINE.test("blocks of addresses\n")).toBe(false);
    expect(DIAGRAM_START_LINE.test("Graph: uplinks\n")).toBe(false);
    expect(DIAGRAM_START_LINE.test("flowchart LR\r\n  A --> B\r\n")).toBe(true);
  });

  it("scrolls the Generate preview to a block diagram line", () => {
    expect(mermaidPreviewScrollLines("---\ntitle: Rack\n---\nblock\n  columns 1\n")).toBe(3);
  });
});
