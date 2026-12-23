import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { backupIfDue, isBackedUp, resetBackupsForTests, runBackup } from "../src/backup/backups.js";
import { isOnMount } from "../src/backup/mounts.js";
import { tarEnd, tarHeader, tarPadding } from "../src/backup/tar.js";
import { main } from "../src/cli.js";
import { dataHealthReport } from "../src/dataHealth.js";
import { clearInstanceIdentityCache, readInstanceBackup } from "../src/instanceConfig.js";
import { acquireLock } from "../src/locks.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import { json, lanAddress, makeApp, postLan } from "./syncHelpers.js";

const DAY = 24 * 60 * 60 * 1000;
const mountInfo = await fs.readFile("/proc/self/mountinfo", "utf8").catch(() => "");
const LONG = `Sites/${"Région ".repeat(16).trim()}/Core — été.mmd`;

describe("backups", () => {
  let dir = "";
  let folder = "";
  let instanceFile = "";
  let cleanup = async () => {};
  const app = makeApp();
  const logs = captureConsole();
  const previousInstance = process.env.NERDGRAM_INSTANCE_FILE;

  const put = async (relative: string, content: string) => {
    const file = path.join(dir, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  };
  const read = (relative: string) => fs.readFile(path.join(dir, relative), "utf8");
  const archives = async () => (await fs.readdir(folder)).filter((name) => name.endsWith(".tar.gz")).sort();
  const post = (route: string, body: object = {}) => request(app).post(`/api/backups/${route}`).set(json).send(body);
  const listing = (name: string) => execFileSync("tar", ["-tzf", path.join(folder, name)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C.UTF-8" } });

  beforeEach(async () => {
    resetBackupsForTests();
    ({ dir, cleanup } = await makeTempDataDir());
    folder = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-backups-"));
    instanceFile = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-instance-")), "instance.json");
    process.env.NERDGRAM_INSTANCE_FILE = instanceFile;
    clearInstanceIdentityCache();
  });

  afterEach(async () => {
    resetBackupsForTests();
    delete process.env.NERDGRAM_BACKUP_DIR;
    if (previousInstance === undefined) delete process.env.NERDGRAM_INSTANCE_FILE;
    else process.env.NERDGRAM_INSTANCE_FILE = previousInstance;
    clearInstanceIdentityCache();
    await cleanup();
    await fs.rm(folder, { recursive: true, force: true });
    await fs.rm(path.dirname(instanceFile), { recursive: true, force: true });
  });

  afterAll(() => logs.restore());

  it("writes an archive that tar opens, with the whole library and no sign-ins", async () => {
    await put("WAN.mmd", "flowchart LR\n  A-->B\n");
    await put(LONG, "flowchart LR\n  C-->D\n");
    await put("Room.racks.json", "{}\n");
    await put("empty.csv", "");
    await put(".templates/mine.mmd", "flowchart LR\n");
    await put(".meta/favorites.json", "{}\n");
    await put(".meta/versions/key/index.json", "{}\n");
    await put(".meta/trash/items/t1/manifest.json", "{}\n");
    for (const secret of ["github-token", "api-tokens.json", "api-tokens.json.bak", "github-sync.json", "quarantine/1/api-tokens.json", "locks/a.json", "search/index.json"]) {
      await put(`.meta/${secret}`, "PRIVATE");
    }
    await put(".nerdgram-git/HEAD", "PRIVATE");
    await fs.symlink("/etc/hostname", path.join(dir, "link.mmd"));

    const saved = await post("settings", { folder });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ folder, folderSource: "saved", every: "daily", keep: 14, backups: [] });
    const done = await post("run");
    expect(done.status).toBe(200);
    expect(done.body.last).toMatchObject({ ok: true, message: "Backed up 3 documents." });
    const [name] = await archives();
    expect(done.body.backups).toMatchObject([{ name, own: true, manifest: { documents: 3, files: 8 } }]);
    expect(listing(name!).trim().split("\n").sort()).toEqual([
      "library/.meta/favorites.json",
      "library/.meta/trash/items/t1/manifest.json",
      "library/.meta/versions/key/index.json",
      "library/.templates/mine.mmd",
      "library/Room.racks.json",
      `library/${LONG}`,
      "library/WAN.mmd",
      "library/empty.csv",
      "nerdgram-backup.json",
    ].sort());
    expect(gunzipSync(await fs.readFile(path.join(folder, name!))).includes("PRIVATE")).toBe(false);
    expect((await fs.stat(path.join(folder, name!))).mode & 0o777).toBe(0o600);
    expect((await fs.readdir(folder)).length).toBe(1);
  });

  it("refuses a folder inside the library, a relative path, and a remote browser", async () => {
    await fs.mkdir(path.join(dir, "Backups"));
    await fs.symlink(dir, path.join(folder, "alias"));
    for (const bad of [dir, path.join(dir, "Backups"), path.join(dir, "New"), path.join(folder, "alias", "x"), "backups"]) {
      expect((await post("settings", { folder: bad })).status).toBe(400);
    }
    expect((await post("settings", { every: "hourly" })).status).toBe(400);
    expect((await post("settings", { keep: 0 })).status).toBe(400);
    expect((await post("run")).body.code).toBe("no_folder");

    const host = lanAddress();
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    const port = (server.address() as { port: number }).port;
    expect(await postLan(host, port, "/api/backups/settings", JSON.stringify({ folder }))).toMatchObject({ status: 403, json: { code: "local_only" } });
    expect((await postLan(host, port, "/api/backups/settings", JSON.stringify({ keep: 5 }))).status).toBe(200);
    await new Promise((resolve) => server.close(resolve));
    expect(readInstanceBackup()).toEqual({ keep: 5 });
  });

  it("does not create a missing folder, and data folder checks show the failure", async () => {
    await put("WAN.mmd", "flowchart LR\n");
    await post("settings", { folder });
    await fs.rm(folder, { recursive: true });
    const failed = await post("run");
    expect(failed.status).toBe(409);
    expect(failed.body.error).toContain("Check that the drive or share is connected");
    expect(await fs.stat(folder).catch(() => null)).toBeNull();
    expect(dataHealthReport().issues.map((issue) => issue.code)).toContain("backup-failed");
    await fs.mkdir(folder);
    expect((await post("run")).status).toBe(200);
    expect(dataHealthReport().issues.map((issue) => issue.code)).not.toContain("backup-failed");
  });

  it("removes only its own oldest backups, and none after an empty library", async () => {
    await put("WAN.mmd", "flowchart LR\n");
    await post("settings", { folder, keep: 2 });
    const others = ["nerdgram-backup-00000000-20200101-000000.tar.gz", "holiday.tar.gz"];
    for (const other of others) await fs.writeFile(path.join(folder, other), "x");
    for (let index = 0; index < 4; index += 1) await runBackup();
    const own = async () => (await archives()).filter((name) => !others.includes(name));
    const kept = await own();
    expect(kept).toHaveLength(2);
    expect(await archives()).toEqual(expect.arrayContaining(others));

    await fs.rm(path.join(dir, "WAN.mmd"));
    await runBackup();
    expect(await own()).toHaveLength(3);
    expect(await own()).toEqual(expect.arrayContaining(kept));
  });

  it("runs when a backup is due, waits after a failure, and stays off when turned off", async () => {
    await put("WAN.mmd", "flowchart LR\n");
    expect(await backupIfDue()).toBe(false);
    await post("settings", { folder });
    expect(await backupIfDue()).toBe(true);
    const now = Date.now();
    expect(await backupIfDue(now + DAY / 2)).toBe(false);
    expect(await backupIfDue(now + DAY + 60_000)).toBe(true);
    await post("settings", { every: "weekly" });
    expect(await backupIfDue(now + 2 * DAY)).toBe(false);
    await post("settings", { every: "off" });
    expect(await backupIfDue(now + 30 * DAY)).toBe(false);
    expect((await request(app).get("/api/backups").set(json)).body.nextAt).toBeNull();

    await post("settings", { every: "daily" });
    await fs.rename(folder, `${folder}-away`);
    expect(await backupIfDue(now + 3 * DAY)).toBe(false);
    await fs.rename(`${folder}-away`, folder);
    expect(await backupIfDue(now + 3 * DAY + 60_000)).toBe(false);
    expect(await backupIfDue(now + 4 * DAY)).toBe(true);
  });

  it("uses NERDGRAM_BACKUP_DIR and does not let Settings change it", async () => {
    process.env.NERDGRAM_BACKUP_DIR = folder;
    await put("WAN.mmd", "flowchart LR\n");
    expect((await post("run")).body).toMatchObject({ folder, folderSource: "env" });
    expect((await post("settings", { folder: dir })).body.code).toBe("read_only");
  });

  it("refuses a folder that a container would lose", async () => {
    const mounts = [
      "600 500 0:50 / / rw - overlay overlay rw",
      "601 600 0:51 / /tmp rw - tmpfs tmpfs rw",
      "602 600 8:1 /vol/_data /data rw - ext4 /dev/sda1 rw",
      "603 600 8:1 /srv/b /my\\040backups rw - ext4 /dev/sda1 rw",
      "604 600 0:60 / /nas rw - cifs //nas/share rw",
      "605 604 0:61 / /nas/scratch rw - tmpfs tmpfs rw",
    ].join("\n");
    const kept = ["/data", "/my backups/a", "/nas", "/nas/nerdgram"];
    const lost = ["/", "/backups", "/tmp/backups", "/database", "/nas/scratch/a"];
    expect(kept.map((item) => isOnMount(item, mounts))).toEqual(kept.map(() => true));
    expect(lost.map((item) => isOnMount(item, mounts))).toEqual(lost.map(() => false));
  });

  it.skipIf(!mountInfo || isOnMount(os.tmpdir(), mountInfo))("does not save or use an unmounted folder in Docker", async () => {
    await put("WAN.mmd", "flowchart LR\n");
    const install = process.env.NERDGRAM_INSTALL;
    process.env.NERDGRAM_INSTALL = "docker";
    try {
      const fresh = path.join(folder, "new");
      expect((await post("settings", { folder: fresh })).body.code).toBe("not_mounted");
      expect(await fs.stat(fresh).catch(() => null)).toBeNull();
      process.env.NERDGRAM_BACKUP_DIR = folder;
      expect((await post("run")).body.code).toBe("not_mounted");
      expect(await archives()).toEqual([]);
    } finally {
      if (install === undefined) delete process.env.NERDGRAM_INSTALL;
      else process.env.NERDGRAM_INSTALL = install;
    }
  });

  it("suggests folders that continue a typed path, and never files", async () => {
    for (const name of ["Alpha", "alpine", "Beta", ".hidden"]) await fs.mkdir(path.join(folder, name));
    await fs.writeFile(path.join(folder, "alphabet.txt"), "x");
    await fs.symlink(path.join(folder, "Beta"), path.join(folder, "alias"));
    const names = async (typed: unknown) => {
      const reply = await post("folders", { typed });
      expect(reply.status).toBe(200);
      return reply.body.folders.map((item: { name: string }) => item.name);
    };
    expect(await names(`${folder}/`)).toEqual(["alias", "Alpha", "alpine", "Beta"]);
    expect(await names(`${folder}/AL`)).toEqual(["alias", "Alpha", "alpine"]);
    expect(await names(`${folder}/.h`)).toEqual([".hidden"]);
    expect(await names("")).toContain("/");
    for (const none of ["relative", `${folder}/none/x`, `${folder}/alphabet.txt/`, "/\0", 5]) expect(await names(none)).toEqual([]);
    expect(await names(dir)).not.toContain(path.basename(dir));

    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    const port = (server.address() as { port: number }).port;
    const remote = await postLan(lanAddress(), port, "/api/backups/folders", JSON.stringify({ typed: "/" }));
    await new Promise((resolve) => server.close(resolve));
    expect(remote).toMatchObject({ status: 403, json: { code: "local_only" } });
    expect(JSON.stringify(remote)).not.toContain("folders\":");
  });

  it("restores a copy into a new folder and changes nothing else", async () => {
    await put("Sites/WAN.mmd", "old\n");
    await put(".meta/favorites.json", "old\n");
    await post("settings", { folder });
    await runBackup();
    const [name] = await archives();
    await put("Sites/WAN.mmd", "new\n");
    await put(".meta/favorites.json", "new\n");
    const first = await post("restore", { name, mode: "copy" });
    expect(first.body).toMatchObject({ written: 1, safetyBackup: null });
    expect(first.body.folder).toMatch(/^Restored \d{4}-\d{2}-\d{2}$/);
    expect(await read(`${first.body.folder}/Sites/WAN.mmd`)).toBe("old\n");
    expect(await read("Sites/WAN.mmd")).toBe("new\n");
    expect(await read(".meta/favorites.json")).toBe("new\n");
    expect((await post("restore", { name, mode: "copy" })).body.folder).toBe(`${first.body.folder} 2`);
  });

  it("restores in place after a safety backup, and deletes nothing", async () => {
    await put("WAN.mmd", "old\n");
    await put("Gone.mmd", "gone\n");
    await put("Same.mmd", "same\n");
    await put(".meta/favorites.json", "old\n");
    await put(".meta/versions/keep/index.json", "old\n");
    await put(".meta/versions/lost/index.json", "old\n");
    const written = new Date("2025-01-02T03:04:05Z");
    await fs.utimes(path.join(dir, "Gone.mmd"), written, written);
    await post("settings", { folder });
    await runBackup();
    const [name] = await archives();

    await put("WAN.mmd", "new\n");
    await put("Later.mmd", "later\n");
    await put(".meta/favorites.json", "new\n");
    await put(".meta/versions/keep/index.json", "newer history\n");
    await fs.rm(path.join(dir, "Gone.mmd"));
    await fs.rm(path.join(dir, ".meta/versions/lost"), { recursive: true });

    const preview = await post("preview", { name });
    expect(preview.body).toMatchObject({ added: 1, changed: 1, same: 1, onlyHere: 1, settings: 2, open: [] });
    expect(preview.body.paths).toEqual([{ path: "Gone.mmd", change: "added" }, { path: "WAN.mmd", change: "changed" }]);
    expect(preview.body.file).toBeUndefined();

    const lock = await acquireLock("WAN.mmd", "tab-one");
    expect(lock).toBeTruthy();
    const blocked = await post("restore", { name, mode: "replace" });
    expect(blocked.status).toBe(423);
    expect(await read("WAN.mmd")).toBe("new\n");
    expect(await archives()).toHaveLength(1);
    await fs.rm(path.join(dir, ".meta/locks"), { recursive: true });

    const restored = await post("restore", { name, mode: "replace" });
    expect(restored.status).toBe(200);
    expect(restored.body.written).toBe(2);
    expect(await read("WAN.mmd")).toBe("old\n");
    expect(await read("Gone.mmd")).toBe("gone\n");
    expect((await fs.stat(path.join(dir, "Gone.mmd"))).mtime).toEqual(written);
    expect(await read("Later.mmd")).toBe("later\n");
    expect(await read(".meta/favorites.json")).toBe("old\n");
    expect(await read(".meta/versions/keep/index.json")).toBe("newer history\n");
    expect(await read(".meta/versions/lost/index.json")).toBe("old\n");

    const undone = await post("restore", { name: restored.body.safetyBackup, mode: "replace" });
    expect(undone.body.written).toBe(1);
    expect(await read("WAN.mmd")).toBe("new\n");
  });

  it("changes nothing for a damaged, foreign, or newer archive", async () => {
    await put("WAN.mmd", "old\n".repeat(5000));
    await put("Big.csv", Array.from({ length: 4000 }, (_, index) => `${index * 7919}`).join("\n"));
    await post("settings", { folder });
    await runBackup();
    const [name] = await archives();
    const file = path.join(folder, name!);
    const good = await fs.readFile(file);
    await put("WAN.mmd", "new\n");

    const flipped = Buffer.from(good);
    flipped[Math.floor(flipped.length / 2)]! ^= 0xff;
    const manifest = (format: number) => {
      const body = Buffer.from(JSON.stringify({ format }));
      return [tarHeader({ path: "nerdgram-backup.json", size: body.length, mtimeMs: 0 }), body, tarPadding(body.length)];
    };
    const newer = gzipSync(Buffer.concat([...manifest(99), tarEnd()]));
    for (const bytes of [good.subarray(0, good.length - 40), flipped, gzipSync("hello"), gzipSync(tarEnd()), Buffer.alloc(0), newer]) {
      await fs.writeFile(file, bytes);
      for (const mode of ["copy", "replace"]) {
        const result = await post("restore", { name, mode });
        expect(result.status).toBe(409);
        expect(result.body.error).not.toContain(folder);
      }
    }
    expect(await read("WAN.mmd")).toBe("new\n");
    expect((await fs.readdir(dir)).filter((item) => item.startsWith("Restored"))).toEqual([]);
    expect(await archives()).toEqual([name]);
    for (const bad of ["../x", "holiday.tar.gz", "", 5]) expect((await post("restore", { name: bad, mode: "copy" })).status).toBe(400);
  });

  it("does not write a path that leaves the library or a sign-in", async () => {
    await put("WAN.mmd", "old\n");
    await post("settings", { folder });
    await runBackup();
    const [name] = await archives();
    const bad = ["library/../escape.mmd", "library//abs.mmd", "../escape.mmd", "library/.meta/github-token", "library/.meta/api-tokens.json", "library/.ssh/key", "library/Sites/.hidden"];
    const parts: Buffer[] = [];
    for (const [entry, content] of [["nerdgram-backup.json", JSON.stringify({ format: 1 })], ...bad.map((item) => [item, "evil"]), ["library/Fine.mmd", "fine\n"]] as const) {
      const body = Buffer.from(content!);
      parts.push(tarHeader({ path: entry!, size: body.length, mtimeMs: 0 }), body, tarPadding(body.length));
    }
    await fs.writeFile(path.join(folder, name!), gzipSync(Buffer.concat([...parts, tarEnd()])));
    expect((await post("restore", { name, mode: "replace" })).body.written).toBe(1);
    const tree = execFileSync("find", [dir, "-type", "f"], { encoding: "utf8" });
    expect(tree).toContain("Fine.mmd");
    expect(tree).not.toMatch(/escape|abs\.mmd|github-token|api-tokens|\.ssh|\.hidden/);
    expect(await fs.stat(path.join(dir, "..", "escape.mmd")).catch(() => null)).toBeNull();
    expect(isBackedUp(".meta/some-new-secret.json")).toBe(false);
  });

  it("restores an archive that was unpacked and packed again with tar", async () => {
    await put(LONG, "long\n");
    await post("settings", { folder });
    await runBackup();
    const [name] = await archives();
    const work = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-repack-"));
    execFileSync("tar", ["-xzf", path.join(folder, name!), "-C", work]);
    expect(await fs.readFile(path.join(work, "library", LONG), "utf8")).toBe("long\n");
    execFileSync("tar", ["--format=gnu", "-czf", path.join(folder, name!), "-C", work, "nerdgram-backup.json", "library"]);
    await fs.rm(work, { recursive: true });
    await fs.rm(path.join(dir, LONG));
    expect((await post("restore", { name, mode: "replace" })).body.written).toBe(1);
    expect(await read(LONG)).toBe("long\n");
  });

  it("works from the command line", async () => {
    await put("WAN.mmd", "old\n");
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(8787, "127.0.0.1", resolve)).catch(() => undefined);
    let out = "";
    let err = "";
    const io = { stdout: (text: string) => void (out += text), stderr: (text: string) => void (err += text), env: {}, stdin: async () => "" } as never;
    const run = async (...args: string[]) => {
      out = "";
      err = "";
      return main(["backup", ...args], io);
    };
    try {
      expect(await run("status")).toBe(0);
      expect(out).toContain("Backups are off");
      expect(await run("set", "--folder", folder, "--every", "weekly", "--keep", "3")).toBe(0);
      expect(out).toContain("Schedule: weekly, keep 3");
      expect(await run("now")).toBe(0);
      expect(out).toContain("Backed up 1 document.");
      await put("WAN.mmd", "new\n");
      expect(await run("restore", "latest", "--in-place")).toBe(0);
      expect(out).toContain("Nothing was changed. Run it again with --yes");
      expect(await read("WAN.mmd")).toBe("new\n");
      expect(await run("restore", "latest", "--in-place", "--yes")).toBe(0);
      expect(await read("WAN.mmd")).toBe("old\n");
      expect(await run("restore", "latest")).toBe(0);
      expect(out).toMatch(/Restored 1 files? into Restored /);
      expect(await run("set")).toBe(1);
      expect(err).toContain("Usage: nerdgram backup set");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
