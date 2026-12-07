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
});
