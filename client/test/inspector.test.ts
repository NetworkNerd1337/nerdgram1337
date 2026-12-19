/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import {
  addElementTags,
  elementTags,
  hitTarget,
  INSPECTED_CLASS,
  inspectorHeading,
  markInspected,
  parseTagInput,
  removeElementTag,
  tagLineRange,
  tagSuggestionsFor,
} from "../src/lib/inspector";
import type { TagTarget } from "../src/lib/ipPlanLink";

const SOURCE = [
  "flowchart LR",
  "  core[Core switch] --> idf1[IDF 1]",
  "  core --> idf1",
  "  %% nerdgram:tag core l3 site:HQ",
  "  %% nerdgram:tag core>idf1#0 l1 cable:B1-07",
  "  %% nerdgram:tag core>idf1 vlan:10",
  "",
].join("\n");

const TARGETS: TagTarget[] = [
  { ref: "core", kind: "node", label: "Core switch (core)" },
  { ref: "idf1", kind: "node", label: "IDF 1 (idf1)" },
  { ref: "core>idf1#0", kind: "link", label: "core → idf1" },
  { ref: "core>idf1#1", kind: "link", label: "core → idf1 (link 2)" },
];

describe("inspector tag edits", () => {
  it("reads one element's tags from every line, a bare link ref meaning #0", () => {
    expect(elementTags(SOURCE, { ref: "core", kind: "node" })).toEqual(["l3", "site:HQ"]);
    expect(elementTags(SOURCE, { ref: "core>idf1#0", kind: "link" })).toEqual(["l1", "cable:B1-07", "vlan:10"]);
    expect(elementTags(SOURCE, { ref: "idf1", kind: "node" })).toEqual([]);
  });

  it("adds a tag to the element's first line and skips one it has", () => {
    const result = addElementTags(SOURCE, "core", ["uplink", "l3"]);
    expect(result.added).toBe(1);
    expect(result.source).toContain("  %% nerdgram:tag core l3 site:HQ uplink\n");
    expect(addElementTags(SOURCE, "core", ["l3"])).toEqual({ source: SOURCE, added: 0 });
  });

  it("adds a new tag line after the last one for an element with none", () => {
    const result = addElementTags(SOURCE, "idf1", ["l2"]);
    expect(result.source.split("\n")[6]).toBe("  %% nerdgram:tag idf1 l2");
  });

  it("removes a tag from every line for the element and drops an emptied line", () => {
    const result = removeElementTag(SOURCE, "core>idf1#0", "vlan:10");
    expect(result.removed).toBe(1);
    expect(result.source).not.toContain("vlan:10");
    expect(result.source).toContain("  %% nerdgram:tag core>idf1#0 l1 cable:B1-07\n");
    expect(result.source.split("\n")).toHaveLength(SOURCE.split("\n").length - 1);
  });

  it("leaves other elements and other lines byte-for-byte", () => {
    const crlf = SOURCE.replace(/\n/g, "\r\n");
    const result = removeElementTag(crlf, "core", "site:HQ");
    expect(result.source).toBe(crlf.replace("core l3 site:HQ", "core l3"));
    expect(removeElementTag(SOURCE, "idf1", "l3")).toEqual({ source: SOURCE, removed: 0 });
  });

  it("finds the element's first tag line for Show in code", () => {
    const range = tagLineRange(SOURCE, "core>idf1#0");
    expect(range && SOURCE.slice(range.from, range.to)).toBe("%% nerdgram:tag core>idf1#0 l1 cable:B1-07");
    expect(tagLineRange(SOURCE, "idf1")).toBeNull();
  });

  it("splits typed tags at white space", () => {
    expect(parseTagInput("  l2  vlan:10 l2 ")).toEqual(["l2", "vlan:10"]);
    expect(parseTagInput("   ")).toEqual([]);
  });

  it("suggests the diagram's tags and the layer tags the element lacks", () => {
    expect(tagSuggestionsFor(SOURCE, ["l3", "site:HQ"])).toEqual(["cable:B1-07", "l1", "l2", "vlan:10"]);
  });
});

describe("inspector heading", () => {
  it("names a node by its label and a link by its two ends", () => {
    expect(inspectorHeading(TARGETS[0]!, TARGETS)).toBe("Core switch");
    expect(inspectorHeading(TARGETS[2]!, TARGETS)).toBe("Core switch → IDF 1");
    expect(inspectorHeading(TARGETS[3]!, TARGETS)).toBe("Core switch → IDF 1 (link 2)");
  });
});

describe("inspector preview hits", () => {
  function preview(): HTMLDivElement {
    const root = document.createElement("div");
    root.innerHTML = `
      <svg>
        <g class="node" id="r1-flowchart-core-0"><rect></rect><g class="label"><span id="core-text">Core</span></g></g>
        <g class="node" id="r1-flowchart-idf1-1"><rect></rect></g>
        <path id="r1-L_core_idf1_0"></path>
        <path id="r1-L_core_idf1_2"></path>
        <g class="edgeLabel"><g class="label" data-id="r1-L_core_idf1_0"><span id="link-text">VLAN 10</span></g></g>
        <rect id="background"></rect>
      </svg>`;
    return root;
  }

  it("finds the node or link a click landed on", () => {
    const root = preview();
    expect(hitTarget(root, root.querySelector("#core-text"), TARGETS)?.ref).toBe("core");
    expect(hitTarget(root, root.querySelector("#r1-L_core_idf1_2"), TARGETS)?.ref).toBe("core>idf1#1");
    expect(hitTarget(root, root.querySelector("#link-text"), TARGETS)?.ref).toBe("core>idf1#0");
    expect(hitTarget(root, root.querySelector("#background"), TARGETS)).toBeNull();
    expect(hitTarget(root, null, TARGETS)).toBeNull();
  });

  it("outlines the inspected element and clears the outline", () => {
    const root = preview();
    markInspected(root, TARGETS[2]!);
    expect([...root.querySelectorAll(`.${INSPECTED_CLASS}`)].map((element) => element.id || element.getAttribute("class"))).toEqual([
      "r1-L_core_idf1_0",
      `edgeLabel ${INSPECTED_CLASS}`,
    ]);
    markInspected(root, TARGETS[0]!);
    expect([...root.querySelectorAll(`.${INSPECTED_CLASS}`)].map((element) => element.id)).toEqual(["r1-flowchart-core-0"]);
    markInspected(root, null);
    expect(root.querySelectorAll(`.${INSPECTED_CLASS}`)).toHaveLength(0);
  });
});
