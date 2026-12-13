import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

describe("trash folder counts", () => {
  let dir = "";
  let cleanup = async () => {};
  const app = createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("adds itemCount only for a deleted folder", async () => {
    expect((await request(app).post("/api/folder").set(json).send({ path: "Sites" })).status).toBe(201);
    expect(
      (
        await request(app)
          .put("/api/file")
          .set(json)
          .send({ path: "Sites/A.mmd", content: "flowchart LR\n  A-->B\n" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .put("/api/file")
          .set(json)
          .send({ path: "Sites/B.mmd", content: "flowchart LR\n  C-->D\n" })
      ).status,
    ).toBe(200);
    await fs.writeFile(path.join(dir, "Sites", "Map.cablemap.json"), "{}\n");
    expect((await request(app).delete("/api/item").set(json).send({ path: "Sites", confirmLinks: true })).status).toBe(204);

    const listed = await request(app).get("/api/trash").set(json);
    expect(listed.status).toBe(200);
    const folder = listed.body.items.find((item: { type: string }) => item.type === "folder");
    expect(folder.itemCount).toBe(3);
    expect(folder.name).toBe("Sites");

    expect(
      (
        await request(app)
          .put("/api/file")
          .set(json)
          .send({ path: "Loose.mmd", content: "flowchart LR\n  E-->F\n" })
      ).status,
    ).toBe(200);
    expect((await request(app).delete("/api/item").set(json).send({ path: "Loose.mmd", confirmLinks: true })).status).toBe(204);
    const again = await request(app).get("/api/trash").set(json);
    const file = again.body.items.find((item: { originalPath: string }) => item.originalPath === "Loose.mmd");
    expect(file.type).toBe("file");
    expect(file.itemCount).toBeUndefined();
  });
});
