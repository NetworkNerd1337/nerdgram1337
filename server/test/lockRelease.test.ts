import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { acquireLock, cancelLockRequest, heartbeatLock, releaseLock, takeoverLock } from "../src/locks.js";
import { writeJsonInPlace } from "../src/storage.js";
import { makeTempDataDir } from "./helpers.js";

const FILE = "Lab.mmd";

describe("releasing a lock when a window closes", () => {
  let dir = "";
  let cleanup = async () => {};

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    await fs.writeFile(path.join(dir, FILE), "flowchart LR\n  A-->B\n");
  });
  afterEach(() => cleanup());

  const lockFiles = async () => (await fs.readdir(path.join(dir, ".meta/locks"))).filter((name) => name.endsWith(".json"));

  it("does not bring a lock back when a heartbeat and the release arrive together", async () => {
    for (let round = 0; round < 40; round += 1) {
      const lock = await acquireLock(FILE, `tab-${round}`);
      await Promise.allSettled([heartbeatLock(FILE, lock.token), releaseLock(FILE, lock.token)]);
      expect(await lockFiles(), `round ${round}`).toEqual([]);
    }
  });

  it("does not create a file that is gone when told not to", async () => {
    const gone = path.join(dir, ".meta/locks/gone.json");
    await expect(writeJsonInPlace(gone, {}, false)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(gone)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("drops the lock of a cancelled request, whichever arrives first", async () => {
    await acquireLock(FILE, "tab-a", "request-1");
    await cancelLockRequest(FILE, "request-1");
    expect(await lockFiles()).toEqual([]);

    await cancelLockRequest(FILE, "request-2");
    await expect(acquireLock(FILE, "tab-a", "request-2")).rejects.toMatchObject({ status: 423, code: "locked" });
    await cancelLockRequest(FILE, "request-3");
    await expect(takeoverLock(FILE, "tab-a", "request-3")).rejects.toMatchObject({ status: 423 });
    expect(await lockFiles()).toEqual([]);
    expect((await acquireLock(FILE, "tab-b", "request-4")).token).toBeTruthy();
  });

  it("keeps the lock of a reload, and of another window", async () => {
    const first = await acquireLock(FILE, "tab-a", "later-1");
    const reloaded = await acquireLock(FILE, "tab-a", "later-2");
    expect(reloaded.token).toBe(first.token);
    await cancelLockRequest(FILE, "later-1");
    await expect(acquireLock(FILE, "tab-b", "later-3")).rejects.toMatchObject({ status: 423 });
    await cancelLockRequest(FILE, "later-3");
    expect((await heartbeatLock(FILE, first.token)).token).toBe(first.token);
  });

  it("cancels over the browser route, and still asks for a token or a request id", async () => {
    const api = createApp();
    const post = (route: string, body: object) => request(api).post(route).set("Content-Type", "application/json").send(body);
    expect((await post("/api/lock", { path: FILE, sessionId: "tab-a", requestId: "route-1" })).status).toBe(200);
    expect((await post("/api/lock/release", { path: FILE })).status).toBe(400);
    expect((await post("/api/lock/release", { path: FILE, requestId: "../x" })).status).toBe(400);
    expect(await lockFiles()).toHaveLength(1);
    expect((await post("/api/lock/release", { path: FILE, requestId: "route-1" })).status).toBe(204);
    expect(await lockFiles()).toEqual([]);
  });
});
