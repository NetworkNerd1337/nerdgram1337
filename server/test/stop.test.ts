import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openStopChannel, stopNerdgram } from "../src/stopChannel.js";

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** The test machine can be a container itself, which npm stop refuses. */
const INSTALL = "zip";

let home = "";
let children: ChildProcess[] = [];
let closers: (() => void)[] = [];
let earlier: Record<string, string | undefined> = {};

const records = () => {
  try {
    return fs.readdirSync(path.join(home, "running"));
  } catch {
    return [];
  }
};

async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

const answers = (port: number) =>
  fetch(`http://127.0.0.1:${port}/api/health`).then(
    (response) => response.ok,
    () => false,
  );

function run(file: string, env: Record<string, string>): { child: ChildProcess; output: () => string; ended: Promise<number | null> } {
  const child = spawn(process.execPath, ["--import", "tsx", file], {
    cwd: SERVER,
    env: { ...process.env, VITEST: "", NODE_ENV: "production", NERDGRAM_UPDATE_CHECK: "off", HOST: "127.0.0.1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  let text = "";
  child.stdout!.on("data", (part) => (text += String(part)));
  child.stderr!.on("data", (part) => (text += String(part)));
  return { child, output: () => text, ended: new Promise((resolve) => child.once("exit", resolve)) };
}

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const end = Date.now() + 25_000;
  while (!(await check())) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "ng-stop-"));
  const env = { NERDGRAM_INSTANCE_FILE: path.join(home, "instance.json"), NERDGRAM_INSTALL: INSTALL };
  earlier = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
});

afterEach(() => {
  for (const child of children) child.kill("SIGKILL");
  for (const close of closers) close();
  children = [];
  closers = [];
  for (const [name, value] of Object.entries(earlier)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  fs.rmSync(home, { recursive: true, force: true });
});

describe("npm stop with a real server", () => {
  it("stops it from another process, waits until it has ended, and leaves nothing behind", async () => {
    const port = await freePort();
    const data = path.join(home, "data");
    const server = run("src/index.ts", { PORT: String(port), NERDGRAM_DATA_DIR: data });
    await until(() => records().some((name) => name.endsWith(".json")));
    expect(await answers(port)).toBe(true);
    if (process.platform !== "win32") {
      expect(fs.statSync(path.join(home, "running")).mode & 0o777).toBe(0o700);
      for (const name of records().filter((item) => item.endsWith(".json"))) expect(fs.statSync(path.join(home, "running", name)).mode & 0o777).toBe(0o600);
    }

    // Another port is another NerdGram.
    const wrong = run("src/stop.ts", { PORT: String(await freePort()) });
    expect(await wrong.ended).toBe(0);
    expect(wrong.output()).toContain("not running from this folder on port");
    expect(await answers(port)).toBe(true);

    const stop = run("src/stop.ts", { PORT: "" });
    expect(await stop.ended).toBe(0);
    expect(stop.output()).toContain("NerdGram has stopped.");
    // The command returns after the process is gone, so npm restart can use the port.
    expect(await answers(port)).toBe(false);
    expect(await server.ended).toBe(0);
    expect(server.output()).toContain("received npm stop. Finishing open writes");
    expect(records()).toEqual([]);
    // A clean end, so the next start does not see a second install.
    expect(fs.existsSync(path.join(data, ".meta", "instance-lock.json"))).toBe(false);

    const again = run("src/stop.ts", { PORT: String(port) });
    expect(await again.ended).toBe(0);
    expect(again.output()).toContain("not running");
  }, 60_000);

  it("clears up after a crash", async () => {
    const port = await freePort();
    const server = run("src/index.ts", { PORT: String(port), NERDGRAM_DATA_DIR: path.join(home, "data") });
    await until(() => records().some((name) => name.endsWith(".json")));
    server.child.kill("SIGKILL");
    await server.ended;
    expect(records().length).toBeGreaterThan(0);
    const said: string[] = [];
    expect(await stopNerdgram({ say: (line) => said.push(line), port })).toBe(0);
    expect(said.join()).toContain("not running");
    expect(records().filter((name) => name.endsWith(".json"))).toEqual([]);
  }, 60_000);
});

describe("npm stop leaves the rest alone", () => {
  const open = async (port: number, more: { root?: string; mode?: "development" | "production"; onStop?: () => void } = {}) => {
    let asked = 0;
    const close = await openStopChannel({
      port,
      mode: more.mode ?? "production",
      root: more.root ?? "/lab/nerdgram",
      onStop: () => {
        asked += 1;
        more.onStop?.();
      },
    });
    closers.push(close);
    return { asked: () => asked, close };
  };
  const stop = async (options: { port?: number; root?: string; waitMs?: number } = {}) => {
    const said: string[] = [];
    const code = await stopNerdgram({ say: (line) => said.push(line), root: "/lab/nerdgram", ...options });
    return { code, said: said.join("\n") };
  };

  it("does not stop another folder's NerdGram, or guess between two", async () => {
    const port = await freePort();
    const other = await open(port, { root: "/lab/other" });
    expect((await stop({ port })).code).toBe(0);
    const [a, b] = [await open(port + 1), await open(port + 2)];
    const answer = await stop();
    expect(answer.code).toBe(1);
    expect(answer.said).toContain(`on ports ${port + 1}, ${port + 2}. Set PORT`);
    expect([other.asked(), a.asked(), b.asked()]).toEqual([0, 0, 0]);
  });

  it("leaves a development server and a container to their own commands", async () => {
    const dev = await open(await freePort(), { mode: "development" });
    expect(await stop()).toMatchObject({ code: 1, said: expect.stringContaining("npm run dev") });
    expect(dev.asked()).toBe(0);
    process.env.NERDGRAM_INSTALL = "docker";
    expect(await stop()).toMatchObject({ code: 1, said: expect.stringContaining("docker compose stop") });
    const before = records().length;
    await open(await freePort());
    expect(records()).toHaveLength(before);
  });

  it("says so when the server does not end, and refuses a wrong key", async () => {
    const port = await freePort();
    const stuck = await open(port);
    expect(await stop({ waitMs: 200 })).toMatchObject({ code: 1, said: expect.stringContaining("did not stop") });
    expect(stuck.asked()).toBe(1);
    const file = path.join(home, "running", records().find((name) => name.endsWith(".json"))!);
    const record = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    fs.writeFileSync(file, JSON.stringify({ ...record, key: "0".repeat(48) }));
    expect((await stop()).code).toBe(1);
    expect(stuck.asked()).toBe(1);
  });

  it("names a NerdGram on the port that it cannot reach", async () => {
    let body: unknown = { name: "NerdGram1337", installKind: "git" };
    const web = http.createServer((_req, res) => res.end(JSON.stringify(body)));
    await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
    closers.push(() => web.close());
    const { port } = web.address() as AddressInfo;
    expect(await stop({ port })).toMatchObject({ code: 1, said: expect.stringContaining("another folder, by another user") });
    body = { name: "NerdGram1337", installKind: "docker" };
    expect(await stop({ port })).toMatchObject({ code: 1, said: expect.stringContaining("runs in a container") });
    body = { code: "https_required" };
    expect((await stop({ port })).code).toBe(1);
    body = { hello: "another program" };
    expect((await stop({ port })).code).toBe(0);
  });

  it("works from a home folder with a long path", async () => {
    process.env.NERDGRAM_INSTANCE_FILE = path.join(home, "a".repeat(120), "instance.json");
    const one = await open(await freePort());
    expect(await stop({ waitMs: 200 })).toMatchObject({ code: 1 });
    expect(one.asked()).toBe(1);
  });
});
