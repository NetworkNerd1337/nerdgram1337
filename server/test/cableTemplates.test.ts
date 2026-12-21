import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { toCsv } from "../src/cableMap/csv.js";
import { normalizeDocument } from "../src/cableMap/model.js";
import { documentCsvRows, labelRows, parseScheduleCsv } from "../src/cableMap/parse.js";
import { CABLE_TEMPLATE_CATEGORY, CABLE_TEMPLATES } from "../src/cableMap/templates.js";
import { listUserCableTemplates } from "../src/cableMap/userTemplates.js";
import { validateMap } from "../src/cableMap/grid.js";
import {
  connectionFastSvg,
  connectionMermaid,
  hierarchySvg,
  hierarchyTree,
  rackLayout,
  traceCable,
  traceSvg,
} from "../src/cableMap/views.js";
import { TEMPLATE_CATEGORIES as serverCategories } from "../src/templates.js";
import { TEMPLATE_CATEGORIES as clientCategories } from "../../client/src/lib/templateGallery.ts";
import { USER_TEMPLATE_CATEGORY } from "../src/templates.js";

describe("cable map templates", () => {
  it("keeps Cable maps in the same gallery slot on the client and the server", () => {
    expect([...clientCategories]).toEqual([...serverCategories]);
    expect(serverCategories).toContain(CABLE_TEMPLATE_CATEGORY);
    expect(serverCategories.at(-1)).toBe("User created");
  });

  it("validates, round-trips, and builds every view and export", () => {
    expect(CABLE_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    const ids = CABLE_TEMPLATES.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of CABLE_TEMPLATES) {
      const doc = item.build();
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(10);
      expect(item.tags.length).toBeGreaterThan(0);
      expect(item.summary.length).toBeGreaterThan(0);
      expect(doc.name).toBe(item.title);
      expect(doc.runs.length).toBeGreaterThan(0);
      expect(item.summary).toEqual([
        `${doc.runs.length} runs`,
        [...new Set(doc.runs.map((run) => run.media.trim()).filter(Boolean))].join(" and "),
        [...new Set(doc.runs.flatMap((run) => [run.source.building, run.destination.building].map((part) => part.trim()).filter(Boolean)))].join(", "),
      ]);
      if (item.id === "cable-mdf-two-idfs" || item.id === "cable-campus" || item.id === "cable-multi-floor") {
        const fiber = doc.runs.filter((run) => run.trunkId);
        expect(fiber.length).toBeGreaterThan(0);
        expect(fiber.every((run) => run.length.trim() && run.jacket.trim())).toBe(true);
      }
      expect(validateMap(doc)).toEqual([]);
      expect(normalizeDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

      const csv = toCsv(documentCsvRows(doc));
      const parsed = parseScheduleCsv(csv);
      expect(parsed.errors).toEqual([]);
      expect(parsed.runs.map((run) => run.label)).toEqual(doc.runs.map((run) => run.label));
      expect(parsed.trunks.map((trunk) => trunk.label)).toEqual(doc.trunks.map((trunk) => trunk.label));
      expect(toCsv(labelRows(doc))).toContain(doc.runs[0]!.label);

      expect(connectionMermaid(doc, "light")).toContain("theme: neutral");
      expect(connectionMermaid(doc, "dark")).toContain("theme: dark");
      expect(connectionFastSvg(doc)).toContain("<svg");
      expect(hierarchyTree(doc).children.length).toBeGreaterThan(0);
      expect(hierarchySvg(doc)).toContain("<svg");
      const traced = traceCable(doc, doc.runs[0]!.label);
      expect(traced.warning).toBe("");
      expect(traced.steps.length).toBeGreaterThan(0);
      expect(traceSvg(doc, doc.runs[0]!.label)).toContain("<svg");
      expect(rackLayout(doc).some((panel) => panel.ports.some((port) => port.runId))).toBe(true);
      expect(JSON.stringify(doc)).not.toMatch(/colpipe|colonial/i);
    }
  });

  it("reports user cable templates as category User created", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-cable-test-"));
    try {
      process.env.NERDGRAM_DATA_DIR = root;
      const cablesDir = path.join(root, ".templates", "cables");
      fs.mkdirSync(cablesDir, { recursive: true });
      const doc = CABLE_TEMPLATES[0].build();
      fs.writeFileSync(
        path.join(cablesDir, "my-closet.json"),
        JSON.stringify({
          title: "My closet",
          description: "A closet patch panel",
          tags: ["closet"],
          document: doc,
        }),
      );
      const templates = await listUserCableTemplates();
      expect(templates.length).toBe(1);
      expect(templates[0].category).toBe(USER_TEMPLATE_CATEGORY);
      expect(templates[0].category).toBe("User created");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      delete process.env.NERDGRAM_DATA_DIR;
    }
  });
});
