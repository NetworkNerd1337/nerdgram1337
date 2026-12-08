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
});
