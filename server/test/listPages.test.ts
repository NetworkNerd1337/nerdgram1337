import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap } from "../src/cableMap/model.js";
import { REVISION_RETENTION } from "../src/storage.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };
const SOURCE = "flowchart LR\n  A[Router] --> B[Switch]\n";

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

describe("optional list pagination", () => {
  let cleanup = async () => {};
  const server = app();
  let token = "";

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
    const created = await request(server).post("/api/tokens").set(json).send({ name: "pages", scope: "read-write" });
    expect(created.status).toBe(201);
    token = created.body.token as string;
  });

  afterEach(async () => {
    await cleanup();
  });

  async function seed() {
    for (const name of ["Alpha", "Bravo", "Charlie", "Delta"]) {
      const saved = await request(server).put("/api/file").set(json).send({
        path: `${name}/Note.mmd`,
        content: `${SOURCE}  %% ${name}\n`,
      });
      expect(saved.status).toBe(200);
    }
  }

  it("keeps the full list unless limit is set, then pages diagrams, folders, search, and history", async () => {
    await seed();
    const auth = { Authorization: `Bearer ${token}`, Host: HOST };

    const full = await request(server).get("/api/v1/diagrams").set(auth);
    expect(full.status).toBe(200);
    expect(full.body.nextCursor).toBeUndefined();
    expect(full.body.total).toBeUndefined();
    expect(full.body.folders).toHaveLength(4);

    const first = await request(server).get("/api/v1/diagrams").query({ limit: "2" }).set(auth);
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(4);
    expect(first.body.folders).toHaveLength(2);
    expect(first.body.files).toHaveLength(0);
    expect(typeof first.body.nextCursor).toBe("string");

    const middle = await request(server).get("/api/v1/diagrams").query({ limit: "2", cursor: first.body.nextCursor }).set(auth);
    expect(middle.status).toBe(200);
    expect(middle.body.folders.length + middle.body.files.length).toBe(2);
    expect(middle.body.nextCursor).toBeNull();

    expect(middle.body.folders.map((folder: { path: string }) => folder.path)).not.toEqual(
      first.body.folders.map((folder: { path: string }) => folder.path),
    );

    const badLimit = await request(server).get("/api/v1/diagrams").query({ limit: "0" }).set(auth);
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.code).toBe("invalid");
    const badCursor = await request(server).get("/api/v1/diagrams").query({ limit: "2", cursor: "!!!" }).set(auth);
    expect(badCursor.status).toBe(400);
    expect(badCursor.body.code).toBe("invalid");

    const folders = await request(server).get("/api/v1/folders").set(auth);
    expect(folders.status).toBe(200);
    expect(folders.body.nextCursor).toBeUndefined();
    expect(folders.body.folders).toHaveLength(4);
    const folderPage = await request(server).get("/api/v1/folders").query({ limit: "1" }).set(auth);
    expect(folderPage.body.folders).toHaveLength(1);
    expect(folderPage.body.total).toBe(4);
    expect(folderPage.body.nextCursor).toBeTruthy();

    const search = await request(server).get("/api/v1/search").query({ q: "Router", limit: "1" }).set(auth);
    expect(search.status).toBe(200);
    expect(search.body.hits).toHaveLength(1);
    expect(search.body.total).toBeGreaterThan(1);
    const searchNext = await request(server)
      .get("/api/v1/search")
      .query({ q: "Router", limit: "1", cursor: search.body.nextCursor })
      .set(auth);
    expect(searchNext.status).toBe(200);
    expect(searchNext.body.hits[0].path).not.toBe(search.body.hits[0].path);

    const unpagedSearch = await request(server).get("/api/v1/search").query({ q: "Router" }).set(auth);
    expect(unpagedSearch.body.nextCursor).toBeUndefined();

    for (let n = 1; n <= 3; n += 1) {
      const saved = await request(server).put("/api/file").set(json).send({
        path: "Alpha/Note.mmd",
        content: `${SOURCE}  %% edit ${n}\n`,
        force: true,
      });
      expect(saved.status).toBe(200);
    }
    const history = await request(server).get("/api/v1/history").query({ path: "Alpha/Note.mmd" }).set(auth);
    expect(history.body.nextCursor).toBeUndefined();
    expect(history.body.revisions.length).toBeGreaterThan(2);
    const historyPage = await request(server).get("/api/v1/history").query({ path: "Alpha/Note.mmd", limit: "1" }).set(auth);
    expect(historyPage.body.revisions).toHaveLength(1);
    expect(historyPage.body.total).toBe(history.body.revisions.length);
    const historyLast = await request(server)
      .get("/api/v1/history")
      .query({ path: "Alpha/Note.mmd", limit: String(history.body.revisions.length) })
      .set(auth);
    expect(historyLast.body.nextCursor).toBeNull();
  });

  it("prunes unnamed cable map revisions at the retention limit", async () => {
    const path = "Sites/Lab.cablemap.json";
    const created = await request(server).put("/api/cablemaps/file").set(json).send({
      path,
      document: emptyCableMap("Lab"),
    });
    expect(created.status).toBe(200);
    const locked = await request(server).post("/api/lock").set(json).send({ path, sessionId: "pages" });
    expect(locked.status).toBe(200);
    let hash = created.body.hash as string;
    for (let n = 1; n <= REVISION_RETENTION + 1; n += 1) {
      const saved = await request(server).put("/api/cablemaps/file").set(json).send({
        path,
        document: emptyCableMap(`Lab ${n}`),
        expectedHash: hash,
        lockToken: locked.body.token,
      });
      expect(saved.status, String(n)).toBe(200);
      hash = saved.body.hash as string;
    }
    const history = await request(server).get("/api/history").query({ path }).set("Host", HOST);
    expect(history.body.retention).toBe(REVISION_RETENTION);
    expect(history.body.revisions).toHaveLength(REVISION_RETENTION);
    expect(REVISION_RETENTION).toBe(100);
  });
});
