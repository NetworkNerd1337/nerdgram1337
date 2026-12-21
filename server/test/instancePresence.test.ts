import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { resetDataHealthForTests } from "../src/dataHealth.js";
import { clearInstanceIdentityCache, getInstanceIdentity } from "../src/instanceConfig.js";
import {
  PRESENCE_STALE_MS,
  presenceIdentityChanged,
  refreshPresence,
  resetPresenceForTests,
  stopPresence,
  versionIssues,
  writeOwnPresence,
  type PresencePeer,
} from "../src/instancePresence.js";
import { acquireLock, listEditing } from "../src/locks.js";
import { encodeStorageKey } from "../src/storage.js";
import { getVersionInfo } from "../src/updates/versionInfo.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const PEER_ID = "22222222-2222-4222-8222-222222222222";
const LEGACY_ID = "33333333-3333-4333-8333-333333333333";

let cleanup = async () => {};

afterEach(async () => {
  await stopPresence();
  resetPresenceForTests();
  resetDataHealthForTests();
  await cleanup();
  cleanup = async () => {};
  clearInstanceIdentityCache();
});

async function setup() {
  const temp = await makeTempDataDir();
  cleanup = temp.cleanup;
  clearInstanceIdentityCache();
  resetDataHealthForTests();
  const instances = path.join(temp.dir, ".meta", "instances");
  await fs.mkdir(instances, { recursive: true });
  return { dir: temp.dir, instances };
}

async function writePeer(instances: string, overrides: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  await fs.writeFile(
    path.join(instances, `${(overrides.instanceId as string) ?? PEER_ID}.json`),
    JSON.stringify({
      instanceId: PEER_ID,
      instanceName: "Lab bench",
      hostname: "lab-bench-01",
      appVersion: "9.9.9",
      startedAt: now,
      seenAt: now,
      ...overrides,
    }),
  );
}

function peer(overrides: Partial<PresencePeer> = {}): PresencePeer {
  return { instanceId: PEER_ID, instanceName: "Lab bench", hostname: "lab-bench-01", appVersion: "3.5.0", ...overrides };
}

describe("instance presence", () => {
  it("writes this install's release and name, refreshes in place, and keeps no backup", async () => {
    const { instances } = await setup();
    const identity = await getInstanceIdentity();
    await writeOwnPresence();
    await writeOwnPresence();
    const names = await fs.readdir(instances);
    expect(names).toEqual([`${identity.instanceId}.json`]);
    const saved = JSON.parse(await fs.readFile(path.join(instances, names[0]!), "utf8"));
    expect(saved).toMatchObject({
      instanceId: identity.instanceId,
      instanceName: identity.instanceName,
      hostname: identity.hostname,
      appVersion: getVersionInfo().version,
    });
  });

  it("follows Settings > Instance name as soon as it is saved", async () => {
    const { instances } = await setup();
    const identity = await getInstanceIdentity();
    await writeOwnPresence();
    const saved = await request(createApp())
      .post("/api/instance")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ name: "Core lab" });
    expect(saved.status).toBe(200);
    const record = JSON.parse(await fs.readFile(path.join(instances, `${identity.instanceId}.json`), "utf8"));
    expect(record.instanceName).toBe("Core lab");
  });

  it("does not write a presence file for a rename before presence starts", async () => {
    const { instances } = await setup();
    await presenceIdentityChanged();
    expect(await fs.readdir(instances)).toEqual([]);
  });

  it("removes its own file when it stops", async () => {
    const { instances } = await setup();
    await writeOwnPresence();
    await stopPresence();
    expect(await fs.readdir(instances)).toEqual([]);
  });

  it("lists fresh peers and leaves out itself, stale files, and unreadable files", async () => {
    const { instances } = await setup();
    await writeOwnPresence();
    await writePeer(instances);
    await writePeer(instances, {
      instanceId: "44444444-4444-4444-8444-444444444444",
      seenAt: new Date(Date.now() - PRESENCE_STALE_MS - 1000).toISOString(),
    });
    await fs.writeFile(path.join(instances, "55555555-5555-4555-8555-555555555555.json"), "{torn");
    await fs.writeFile(path.join(instances, "notes.json"), "{}");
    const peers = await refreshPresence();
    expect(peers).toEqual([{ instanceId: PEER_ID, instanceName: "Lab bench", hostname: "lab-bench-01", appVersion: "9.9.9" }]);
  });

  it("reports an install with no presence file that holds the instance lock as an older release", async () => {
    const { dir } = await setup();
    const now = Date.now();
    const lock = {
      instanceId: LEGACY_ID,
      hostname: "old-desk",
      pid: 4242,
      startedAt: new Date(now - 10 * 60_000).toISOString(),
      heartbeatAt: new Date(now).toISOString(),
      port: null,
    };
    await fs.writeFile(path.join(dir, ".meta", "instance-lock.json"), JSON.stringify(lock));
    expect(await refreshPresence(now)).toEqual([
      { instanceId: LEGACY_ID, instanceName: "old-desk", hostname: "old-desk", appVersion: null },
    ]);

    // A newer install that just started has not written its presence file yet.
    await fs.writeFile(
      path.join(dir, ".meta", "instance-lock.json"),
      JSON.stringify({ ...lock, startedAt: new Date(now - 5_000).toISOString() }),
    );
    expect(await refreshPresence(now)).toEqual([]);
  });

  it("reports an editor lock with no release from another install as an older release", async () => {
    const { dir } = await setup();
    const now = Date.now();
    const lockPath = path.join(dir, ".meta", "locks", `${encodeStorageKey("Core.mmd")}.json`);
    await fs.mkdir(path.dirname(lockPath), { recursive: true });
    const base = {
      path: "Core.mmd",
      token: "older-token",
      sessionId: "older-tab",
      pid: 4242,
      acquiredAt: new Date(now - 10 * 60_000).toISOString(),
      heartbeatAt: new Date(now).toISOString(),
      instanceId: LEGACY_ID,
      instanceName: "Branch office",
      hostname: "branch-01",
    };
    await fs.writeFile(lockPath, JSON.stringify(base));
    expect(await refreshPresence(now)).toEqual([
      { instanceId: LEGACY_ID, instanceName: "Branch office", hostname: "branch-01", appVersion: null },
    ]);

    await fs.writeFile(lockPath, JSON.stringify({ ...base, appVersion: "3.5.0" }));
    expect(await refreshPresence(now)).toEqual([]);
  });

  it("stamps the release on editor locks and lists it in Who's editing", async () => {
    const { dir } = await setup();
    await fs.writeFile(path.join(dir, "Core.mmd"), "flowchart LR\n  A-->B\n");
    await acquireLock("Core.mmd", "tab-one");
    const stored = JSON.parse(
      await fs.readFile(path.join(dir, ".meta", "locks", `${encodeStorageKey("Core.mmd")}.json`), "utf8"),
    );
    expect(stored.appVersion).toBe(getVersionInfo().version);
    const rows = await listEditing();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.appVersion).toBe(getVersionInfo().version);
  });
});

describe("version issues", () => {
  it("says nothing when every install runs the same release", () => {
    expect(versionIssues("3.5.0", [peer()])).toEqual([]);
  });

  it("tells an older install to upgrade to the newer release", () => {
    const [issue] = versionIssues("3.5.0", [peer({ appVersion: "3.5.1" })]);
    expect(issue).toMatchObject({ code: "older-than-peer", severity: "warn" });
    expect(issue!.message).toBe(
      "This install runs 3.5.0. Lab bench (lab-bench-01) on this shared folder runs 3.5.1. Every install on a shared folder must run the same release. Upgrade this install to 3.5.1.",
    );
  });

  it("tells a newer install which install to upgrade", () => {
    const [issue] = versionIssues("3.5.1", [peer({ appVersion: "3.5.0" })]);
    expect(issue).toMatchObject({ code: "older-peer", severity: "warn" });
    expect(issue!.message).toContain("Lab bench (lab-bench-01) on this shared folder runs 3.5.0, older than this install (3.5.1).");
    expect(issue!.message).toContain("Upgrade Lab bench to 3.5.1.");
  });

  it("names an install that records no release", () => {
    const [issue] = versionIssues("3.5.0", [peer({ appVersion: null, instanceName: "old-desk", hostname: "old-desk" })]);
    expect(issue).toMatchObject({ code: "older-peer", severity: "warn" });
    expect(issue!.message).toContain("old-desk is using this shared folder with an older NerdGram release that does not record its version");
    expect(issue!.message).toContain("Upgrade old-desk to 3.5.0.");
  });

  it("puts the warning in the doctor report", async () => {
    const { instances } = await setup();
    await writePeer(instances, { appVersion: "99.0.0" });
    const res = await request(createApp()).get("/api/doctor").set("Host", HOST);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("warn");
    const issue = res.body.issues.find((item: { code: string }) => item.code === "older-than-peer");
    expect(issue.message).toContain("Upgrade this install to 99.0.0.");
  });
});
