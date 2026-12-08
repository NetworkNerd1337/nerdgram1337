import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { acquireLock, listEditing, lockStorageKey, releaseLock, type LockRecord } from "../src/locks.js";
import { atomicWriteJson, getLocksRoot } from "../src/storage.js";
import { makeTempDataDir } from "./helpers.js";

describe("who's editing", () => {
  let cleanup = async () => {};

  afterEach(async () => {
    await cleanup();
    cleanup = async () => {};
  });

  it("lists locks from more than one instance and marks a stale heartbeat", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const held = await acquireLock("Sites/Core.mmd", "tab-here");
    const stale: LockRecord = {
      path: "Sites/Edge.mmd",
      token: "other-token",
      sessionId: "tab-there",
      pid: 424242,
      acquiredAt: "2026-12-01T00:00:00.000Z",
      heartbeatAt: "2026-12-01T00:00:00.000Z",
      instanceId: "22222222-2222-4222-8222-222222222222",
      instanceName: "Lab",
      hostname: "lab-host",
    };
    await fs.mkdir(getLocksRoot(), { recursive: true });
    await atomicWriteJson(path.join(getLocksRoot(), `${lockStorageKey(stale.path)}.json`), stale);
    const rows = await listEditing();
    const mine = rows.find((row) => row.path === "Sites/Core.mmd");
    const theirs = rows.find((row) => row.path === "Sites/Edge.mmd");
    expect(mine?.stale).toBe(false);
    expect(mine?.instanceName).toBeTruthy();
    expect(mine?.instanceName).not.toBe("This computer");
    expect(mine?.instanceName).not.toMatch(/you/i);
    const unnamed: LockRecord = {
      path: "Sites/Lab.cablemap.json",
      token: "cable-token",
      sessionId: "tab-cable",
      pid: process.pid,
      acquiredAt: "2026-12-07T00:00:00.000Z",
      heartbeatAt: new Date().toISOString(),
      instanceId: mine?.instanceId,
      hostname: "",
    };
    await atomicWriteJson(path.join(getLocksRoot(), `${lockStorageKey(unnamed.path)}.json`), unnamed);
    const cable = (await listEditing()).find((row) => row.path === "Sites/Lab.cablemap.json");
    expect(cable?.instanceName).toBe(mine?.instanceName);
    expect(cable?.instanceName).not.toBe("This computer");
    expect(theirs).toMatchObject({ instanceName: "Lab", hostname: "lab-host", stale: true });
    expect(JSON.stringify(rows)).not.toContain("other-token");
    await releaseLock("Sites/Core.mmd", held.token);
    const after = await listEditing();
    expect(after.some((row) => row.path === "Sites/Core.mmd")).toBe(false);
    expect(after.some((row) => row.path === "Sites/Edge.mmd")).toBe(true);
  });
});
