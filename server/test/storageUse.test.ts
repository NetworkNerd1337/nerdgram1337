import fs from "node:fs/promises";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { identifyFileSystem, parseDf, parseMacMounts, parseMountInfo, spaceOf, withoutSignIn, type FileSystemTools } from "../src/disk/fileSystem.js";
import { forgetStorageReport, storageReport } from "../src/disk/measure.js";
import { writeFile } from "../src/fsStore.js";
import { listRevisions, nameRevision, snapshotPrevious } from "../src/history.js";
import { acquireLock } from "../src/locks.js";
import { hashContent } from "../src/storage.js";
import { makeTempDataDir } from "./helpers.js";

const MB = 1024 * 1024;

const MOUNTS = `28 1 254:0 / / rw,relatime - ext4 /dev/vda rw
40 28 0:50 / /mnt/maps rw,relatime shared:2 - cifs //nas.example/network\\040maps rw,vers=3.1.1,username=ann
41 28 0:51 / /mnt/nfs rw - nfs4 nas.example:/export rw
42 28 0:52 / /data rw - overlay overlay rw`;

function tools(platform: NodeJS.Platform, output = ""): FileSystemTools & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    platform,
    calls,
    readMountInfo: async () => MOUNTS,
    run: async (...args) => {
      calls.push(args);
      return output;
    },
  };
}

describe("file system names", () => {
  it("names the file system and the share on Linux, without the mount's user name", async () => {
    expect(await identifyFileSystem("/mnt/maps/library", tools("linux"))).toEqual({
      type: "cifs",
      name: "SMB",
      place: "network",
      source: "//nas.example/network maps",
      mountPoint: "/mnt/maps",
    });
    expect(await identifyFileSystem("/mnt/nfs", tools("linux"))).toMatchObject({ name: "NFS", place: "network", source: "nas.example:/export" });
    expect(await identifyFileSystem("/data/x", tools("linux"))).toMatchObject({ name: "OverlayFS", place: "container" });
    // A folder whose name only starts like a mount is not on it.
    expect(await identifyFileSystem("/mnt/maps-old", tools("linux"))).toMatchObject({ name: "ext4", place: "local", mountPoint: "/" });
    expect(parseMountInfo("not a mount\n")).toEqual([]);
  });

  it("never shows the user name or password that a mount holds", async () => {
    expect(withoutSignIn("//ann:p%40ss@nas.example/maps")).toBe("//nas.example/maps");
    expect(withoutSignIn("https://ann:secret@files.example/dav")).toBe("https://files.example/dav");
    expect(withoutSignIn("ann@files.example:/srv")).toBe("files.example:/srv");
    expect(withoutSignIn("//nas.example/maps@home")).toBe("//nas.example/maps@home");
    const mac = tools("darwin", "/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)\n//ann:secret@nas.example/Maps on /Volumes/Maps (1) (smbfs, nodev, nosuid, mounted by ann)\n");
    expect(await identifyFileSystem("/Volumes/Maps (1)/library", mac)).toEqual({
      type: "smbfs",
      name: "SMB",
      place: "network",
      source: "//nas.example/Maps",
      mountPoint: "/Volumes/Maps (1)",
    });
    expect(await identifyFileSystem("/Users/ann/library", mac)).toMatchObject({ name: "APFS", place: "local" });
    const dataVolume = tools("darwin", "/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)\n/dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled, nobrowse, protect, root data)\n");
    expect(await identifyFileSystem("/Users/ann/library", dataVolume)).toMatchObject({ name: "APFS", source: "/dev/disk3s5", mountPoint: "/System/Volumes/Data" });
    expect(parseMacMounts("")).toEqual([]);
  });

  it("names a Windows drive, a network drive, and a share by its path", async () => {
    const local = tools("win32", '{"FileSystem":"NTFS","DriveType":3,"ProviderName":null}');
    expect(await identifyFileSystem("c:\\NerdGram\\data", local)).toMatchObject({ name: "NTFS", place: "local", mountPoint: "C:" });
    // The path is never part of the command.
    expect(JSON.stringify(local.calls[0]?.[1])).not.toContain("NerdGram");
    expect(local.calls[0]?.[2]).toEqual({ NERDGRAM_DRIVE: "C:" });
    const mapped = tools("win32", '{"FileSystem":"NTFS","DriveType":4,"ProviderName":"\\\\\\\\nas.example\\\\maps"}');
    expect(await identifyFileSystem("Z:\\library", mapped)).toMatchObject({ name: "Network drive", place: "network", source: "\\\\nas.example\\maps" });
    const share = tools("win32");
    expect(await identifyFileSystem("\\\\nas.example\\maps\\library", share)).toMatchObject({ name: "SMB", place: "network", source: "\\\\nas.example\\maps" });
    expect(share.calls).toEqual([]);
    expect(await identifyFileSystem("D:\\x", tools("win32", ""))).toMatchObject({ type: null, place: "unknown" });
  });

  it("reads df when a name before the numbers holds spaces, and works out the space", () => {
    const text = "Filesystem 1024-blocks Used Available Capacity Mounted on\nmy share 2 1000 400 500 45% /mnt/my share\n";
    expect(parseDf(text)).toEqual({ total: 1000 * 1024, free: 600 * 1024, available: 500 * 1024 });
    expect(parseDf("")).toBeNull();
    expect(spaceOf({ total: 1000 * MB, free: 600 * MB, available: 500 * MB })).toEqual({
      totalBytes: 1000 * MB,
      usedBytes: 400 * MB,
      freeBytes: 500 * MB,
      reservedBytes: 100 * MB,
      level: "ok",
    });
    expect(spaceOf({ total: 1000 * MB, free: 100 * MB, available: 100 * MB })?.level).toBe("low");
    expect(spaceOf({ total: 1000 * MB, free: MB, available: MB })?.level).toBe("full");
    expect(spaceOf({ total: 0, free: 0, available: 0 })).toBeNull();
  });
});

describe("storage report and clean-up", () => {
  let temp: Awaited<ReturnType<typeof makeTempDataDir>>;
  let server: http.Server;
  let base = "";

  beforeEach(async () => {
    temp = await makeTempDataDir();
    forgetStorageReport();
    server = createApp().listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    forgetStorageReport();
    await temp.cleanup();
  });

  const put = async (file: string, bytes: number) => {
    const full = path.join(temp.dir, file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, "x".repeat(bytes));
  };
  const post = (route: string, body: unknown = {}) =>
    fetch(`${base}${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("counts each type of document apart from what NerdGram keeps", async () => {
    await put("Sites/Core.mmd", 100);
    await put("Edge.cablemap.json", 300);
    await put("DC1.racks.json", 50);
    await put("Core.network.json", 20);
    await put("notes.txt", 7);
    await put(".meta/versions/a/one.mmd", 40);
    await put(".meta/trash/items/t/payload.mmd", 30);
    await put(".meta/thumbs/a.json", 60);
    await put(".templates/mine.mmd", 5);
    // A NAS keeps snapshots of the share in a hidden folder. They are not the library.
    await put(".snapshot/daily/Core.mmd", 9000);
    await fs.symlink("/etc", path.join(temp.dir, "link"));
    const { library, sync, backups, disk, canCleanUp } = await storageReport(true);
    expect(library.documents).toMatchObject({
      diagrams: { bytes: 100, files: 1 },
      cablemaps: { bytes: 300, files: 1 },
      racks: { bytes: 50, files: 1 },
      data: { bytes: 20, files: 1 },
      other: { bytes: 7, files: 1 },
      circuits: { bytes: 0, files: 0 },
    });
    expect(library.kept).toMatchObject({ history: { bytes: 40, files: 1 }, trash: { bytes: 30, files: 1 }, previews: { bytes: 60, files: 1 } });
    const sum = [...Object.values(library.documents), ...Object.values(library.kept)].reduce((all, one) => all + one.bytes, 0);
    expect(library.total.bytes).toBe(sum);
    expect(sum).toBeLessThan(9000);
    expect(library.largest.map((file) => file.path)).toEqual(["Edge.cablemap.json", "Sites/Core.mmd", "DC1.racks.json"]);
    expect(sync).toBeNull();
    expect(backups).toBeNull();
    expect(canCleanUp).toBe(true);
    expect(disk.space!.totalBytes).toBeGreaterThan(disk.space!.freeBytes);
  });

  it("measures the Git sync copy only while Git sync is on", async () => {
    await put(".nerdgram-git/Core.mmd", 11);
    await put(".nerdgram-git/.git/objects/aa/bb", 22);
    expect((await storageReport(true)).sync).toBeNull();
    const config = { version: 1, enabled: true, owner: "lab", repo: "maps", htmlUrl: "https://github.com/lab/maps", remoteUrl: "https://github.com/lab/maps.git", branch: "main" };
    await fs.mkdir(path.join(temp.dir, ".meta"), { recursive: true });
    await fs.writeFile(path.join(temp.dir, ".meta/github-sync.json"), JSON.stringify(config));
    const report = await storageReport(true);
    expect(report.sync).toMatchObject({ place: "GitHub", repository: "lab/maps", files: { bytes: 11, files: 1 }, history: { bytes: 22, files: 1 }, disk: null });
    expect(report.library.kept.sync.bytes).toBe(33);
    // Nobody is signed in, so GitHub is not asked.
    expect(await (await fetch(`${base}/api/storage/remote`)).json()).toEqual({ bytes: null });
  });

  it("measures again when it is asked to", async () => {
    await put("A.mmd", 10);
    const read = async (query = "") => ((await (await fetch(`${base}/api/storage${query}`)).json()) as { library: { total: { files: number } } }).library.total.files;
    const before = await read();
    await put("B.mmd", 10);
    expect(await read("?fresh=1")).toBeGreaterThan(before);
  });

  it("clears cached previews and leaves the diagrams", async () => {
    await put("A.mmd", 10);
    await put(".meta/thumbs/a.json", 60);
    const answer = await post("/api/storage/previews/clear");
    expect(await answer.json()).toEqual({ removed: 1 });
    expect(await fs.readdir(path.join(temp.dir, ".meta/thumbs"))).toEqual([]);
    expect(await fs.readFile(path.join(temp.dir, "A.mmd"), "utf8")).toHaveLength(10);
  });

  async function versions(file: string, count: number): Promise<string[]> {
    await writeFile(file, "graph TD\n");
    const ids: string[] = [];
    for (let n = 0; n < count; n += 1) {
      const content = `graph TD\n  v${n}\n`;
      ids.push(await snapshotPrevious(file, { content, mtimeMs: n, size: content.length, hash: hashContent(content) }));
    }
    return ids;
  }

  it("thins out history but keeps the newest, the named, and any open document", async () => {
    const ids = await versions("Core.mmd", 6);
    await nameRevision("Core.mmd", ids[0]!, "Before the move", undefined, false);
    await versions("Open.mmd", 6);
    await acquireLock("Open.mmd", "session-1");
    const preview = await (await post("/api/storage/history/preview", { keep: 2 })).json();
    expect(preview).toMatchObject({ revisions: 3, documents: 1, skipped: 1 });
    expect(await listRevisions("Core.mmd")).toHaveLength(6);
    expect(await (await post("/api/storage/history/thin", { keep: 2 })).json()).toEqual(preview);
    const left = (await listRevisions("Core.mmd")).map((revision) => revision.id);
    expect(left.sort()).toEqual([ids[0], ids[4], ids[5]].sort());
    expect(await listRevisions("Open.mmd")).toHaveLength(6);
    const folders = await fs.readdir(path.join(temp.dir, ".meta/versions"), { recursive: true });
    expect(folders.filter((name) => /[\\/].*\.mmd$/.test(name))).toHaveLength(9);
  });

  it("refuses a keep value that would remove everything or nothing", async () => {
    for (const keep of [0, 100, 2.5, "5", undefined]) {
      const answer = await post("/api/storage/history/thin", { keep });
      expect(answer.status).toBe(400);
    }
  });
});
