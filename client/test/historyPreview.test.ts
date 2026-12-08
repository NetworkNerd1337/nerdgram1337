import { describe, expect, it } from "vitest";
import { diffPreviewLines, formatHistoryPreview } from "../src/lib/historyPreview";

function lines(left: string, right: string) {
  const prettyLeft = formatHistoryPreview("Lab.cablemap.json", left);
  const prettyRight = formatHistoryPreview("Lab.cablemap.json", right);
  return diffPreviewLines(prettyLeft, prettyRight);
}

describe("cable history preview lines", () => {
  it("marks an added tag on the newer side", () => {
    const diff = lines('{"tags":["shared","site"]}', '{"tags":["shared","site","v-two"]}');
    expect(diff.right.find((line) => line.text.includes("v-two"))?.kind).toBe("add");
    expect(diff.left.find((line) => line.text.includes("v-two"))).toBeUndefined();
    expect(diff.left.find((line) => line.text.includes("site"))?.kind).toBe("same");
  });

  it("marks a removed tag on the older side", () => {
    const diff = lines('{"tags":["shared","site"]}', '{"tags":["shared"]}');
    expect(diff.left.find((line) => line.text.includes("site"))?.kind).toBe("remove");
    expect(diff.right.find((line) => line.text.includes("site"))).toBeUndefined();
  });

  it("marks the last tag as removed when the newer file has none", () => {
    const diff = lines('{"tags":["site"]}', "{}");
    expect(diff.left.find((line) => line.text.includes("site"))?.kind).toBe("remove");
    expect(diff.right.every((line) => line.kind === "same" || !line.text.includes("site"))).toBe(true);
  });

  it("highlights a copied run, not the unchanged trunk that repeats its lines", () => {
    const block = (id: string) => `    {\n      "id": "${id}",\n      "media": "OM4",\n      "connector": "LC"\n    }`;
    const left = `{\n  "runs": [\n${block("run-2")}\n  ],\n  "trunks": [\n${block("trunk-2")}\n  ]\n}`;
    const right = `{\n  "runs": [\n${block("run-2")},\n${block("run-9")}\n  ],\n  "trunks": [\n${block("trunk-2")}\n  ]\n}`;
    const diff = diffPreviewLines(left, right);
    const media = diff.right.map((line, index) => ({ index, ...line })).filter((line) => line.text.includes('"media"'));
    expect(media.map((line) => line.kind)).toEqual(["same", "add", "same"]);
    const trunk = diff.right.findIndex((line) => line.text.includes("trunk-2"));
    expect(diff.right.slice(trunk, trunk + 4).every((line) => line.kind === "same")).toBe(true);
  });
});
