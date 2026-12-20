import { describe, expect, it } from "vitest";
import { groupReferencePages } from "../src/lib/referenceToc";

describe("groupReferencePages", () => {
  it("groups pages under their section, in the order sections first appear", () => {
    const sections = groupReferencePages([
      { id: "syntax-reference", title: "Syntax Basics", group: "Getting started" },
      { id: "flowchart", title: "Flowchart", group: "Diagram syntax" },
      { id: "pie", title: "Pie Chart", group: "Diagram syntax" },
      { id: "config-theming", title: "Themes", group: "Customization" },
    ]);
    expect(sections.map((section) => [section.group, section.pages.map((page) => page.id)])).toEqual([
      ["Getting started", ["syntax-reference"]],
      ["Diagram syntax", ["flowchart", "pie"]],
      ["Customization", ["config-theming"]],
    ]);
  });

  it("keeps an older mirror with no sections as one list with no heading", () => {
    const sections = groupReferencePages([
      { id: "flowchart", title: "Flowchart" },
      { id: "pie", title: "Pie Chart", group: "  " },
    ]);
    expect(sections).toEqual([{ group: null, pages: [{ id: "flowchart", title: "Flowchart" }, { id: "pie", title: "Pie Chart", group: "  " }] }]);
  });

  it("returns no sections for no pages, such as a search with no match", () => {
    expect(groupReferencePages([])).toEqual([]);
  });
});
