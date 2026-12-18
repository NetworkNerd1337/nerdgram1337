import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(path.join(here, file), "utf8");

describe("dialog footer gap", () => {
  it("keeps the dialog gap above the buttons in Link to diagram and Add from IP plan", () => {
    const css = read("../src/index.css");
    const rule = /\.link-node-dialog > \.modal-actions,\s*\.ipplan-link-dialog > \.modal-actions \{\s*margin-top: var\(--dialog-gap\);\s*\}/;
    expect(css).toMatch(rule);
    expect(read("../src/components/LinkNodeDialog.tsx")).toContain('className="modal wide link-node-dialog"');
    expect(read("../src/components/IpPlanLinkDialog.tsx")).toContain('className="modal wide ipplan-link-dialog"');
  });
});
