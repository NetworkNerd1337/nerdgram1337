import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptyCableMap, normalizeDocument } from "../src/cableMap/model.js";
import { listCableMaps } from "../src/cableMap/store.js";
import { clearWorkspaceTagCache, listWorkspaceTags } from "../src/tags.js";
import { makeTempDataDir } from "./helpers.js";

describe("cable map tags", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
    clearWorkspaceTagCache();
  });

  afterEach(async () => {
    await cleanup();
    clearWorkspaceTagCache();
  });

  it("leaves a file without tags unchanged and counts a tagged map with diagrams", async () => {
    const plain = emptyCableMap("Closet");
    const loaded = normalizeDocument(JSON.parse(JSON.stringify(plain)));
    expect(loaded).toEqual(plain);
    expect(loaded && "tags" in loaded).toBe(false);

    const tagged = { ...plain, tags: ["fiber", " fiber ", "IDF"] };
    const kept = normalizeDocument(tagged);
    expect(kept?.tags).toEqual(["fiber", "IDF"]);

    const dir = process.env.NERDGRAM_DATA_DIR as string;
    await fs.mkdir(path.join(dir, "Sites"), { recursive: true });
    await fs.writeFile(path.join(dir, "Sites/Closet.cablemap.json"), `${JSON.stringify(kept)}\n`);
    const maps = await listCableMaps();
    expect(maps.map((map) => map.tags)).toEqual([["fiber", "IDF"]]);
    const listed = await listWorkspaceTags();
    expect(listed.tags.map((item) => item.tag)).toEqual(expect.arrayContaining(["fiber", "IDF"]));
  });

  it("keeps every tag, a long tag, and a numeric tag as text", () => {
    const many = Array.from({ length: 41 }, (_, index) => `t${index}`);
    const long = "x".repeat(90);
    const kept = normalizeDocument({ ...emptyCableMap("Row"), tags: [2024, true, " fiber ", long, ...many, 2024] });
    expect(kept?.tags?.[0]).toBe("2024");
    expect(kept?.tags).toContain("true");
    expect(kept?.tags).toContain(long);
    expect(kept?.tags).toHaveLength(45);
    expect(kept?.tags?.filter((tag) => tag === "2024")).toHaveLength(1);
  });

  it("counts a tag on diagrams and cable maps separately", async () => {
    const dir = process.env.NERDGRAM_DATA_DIR as string;
    await fs.writeFile(
      path.join(dir, "Edge.mmd"),
      "---\nnerdgram:\n  tags:\n    - fiber\n---\nflowchart LR\n  A-->B\n",
    );
    await fs.writeFile(
      path.join(dir, "Core.mmd"),
      "---\nnerdgram:\n  tags:\n    - fiber\n---\nflowchart LR\n  A-->B\n",
    );
    await fs.writeFile(
      path.join(dir, "Closet.cablemap.json"),
      `${JSON.stringify({ ...emptyCableMap("Closet"), tags: ["fiber"] })}\n`,
    );
    const listed = await listWorkspaceTags();
    expect(listed.tags.find((item) => item.tag === "fiber")).toEqual({
      tag: "fiber",
      count: 3,
      diagrams: 2,
      cableMaps: 1,
      circuitInventories: 0,
      runbooks: 0,
      rackElevations: 0,
      ipPlans: 0,
      sites: 0,
    });
  });
});
