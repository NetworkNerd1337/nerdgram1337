import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { clearInstanceIdentityCache, instanceFilePath } from "../src/instanceConfig.js";
import { closeServers, startServer } from "../src/listen.js";
import { readSavedListenHost } from "../src/listenHost.js";
import { listenFailureHelp, localListenPort, parseListenPortInput, readSavedListenPort, resolveListenPort } from "../src/listenPort.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const saved = (port: number | null) => ({ persisted: port !== null, port, invalid: false });

let home = "";
let cleanup = async () => {};
const kept = ["NERDGRAM_INSTANCE_FILE", "NERDGRAM_INSTALL", "HOST", "PORT"] as const;
let earlier: Record<string, string | undefined> = {};
const open: net.Server[] = [];

async function hold(): Promise<number> {
  const server = net.createServer();
  open.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}
const release = () => Promise.all(open.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
async function freePort(): Promise<number> {
  const port = await hold();
  await release();
  return port;
}

beforeEach(async () => {
  earlier = Object.fromEntries(kept.map((name) => [name, process.env[name]]));
  home = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-port-"));
  process.env.NERDGRAM_INSTANCE_FILE = path.join(home, "instance.json");
  // The test machine can be a container itself.
  process.env.NERDGRAM_INSTALL = "zip";
  delete process.env.HOST;
  delete process.env.PORT;
  clearInstanceIdentityCache();
  const temp = await makeTempDataDir();
  cleanup = temp.cleanup;
});

afterEach(async () => {
  await release();
  await cleanup();
  for (const name of kept) {
    if (earlier[name] === undefined) delete process.env[name];
    else process.env[name] = earlier[name];
  }
  clearInstanceIdentityCache();
  await fs.rm(home, { recursive: true, force: true });
});

const post = (app: ReturnType<typeof createApp>, body: object) =>
  request(app).post("/api/host").set("Host", "127.0.0.1:8787").set("Content-Type", "application/json").send(body);

describe("the Port setting", () => {
  it("accepts 1024 to 65535 only", () => {
    expect(parseListenPortInput(" 8790 ")).toEqual({ ok: true, port: 8790 });
    expect(parseListenPortInput(65535)).toEqual({ ok: true, port: 65535 });
    for (const bad of [80, 1023, 65536, "", "87.5", "0x2000", "-9000", null, [8790]]) expect(parseListenPortInput(bad).ok).toBe(false);
  });

  it("lets PORT win, and leaves Docker and development on their own port", () => {
    const base = { envPort: undefined, saved: saved(8790), docker: false, mode: "production" as const };
    expect(resolveListenPort(base)).toEqual({ port: 8790, source: "saved" });
    expect(resolveListenPort({ ...base, envPort: "9000" })).toEqual({ port: 9000, source: "env" });
    expect(resolveListenPort({ ...base, docker: true }).port).toBe(8787);
    expect(resolveListenPort({ ...base, mode: "development" }).port).toBe(8787);
    expect(resolveListenPort({ ...base, saved: saved(null) })).toEqual({ port: 8787, source: "default" });
  });

  it("saves the address and port together, and either one alone", async () => {
    const app = createApp({ mode: "production", port: 8787 });
    const port = await freePort();
    const both = await post(app, { host: "127.0.0.2", port });
    expect(both.status).toBe(200);
    expect(both.body.port).toMatchObject({ saved: port, persisted: true, running: 8787, source: "saved", restartNotice: true });
    expect(both.body.network).toBeNull();
    await post(app, { host: "127.0.0.1" }).expect(200);
    expect(readSavedListenPort().port).toBe(port);
    await post(app, { port: 8787 }).expect(200);
    expect(await readSavedListenHost()).toMatchObject({ host: "127.0.0.1" });
    expect(JSON.parse(await fs.readFile(instanceFilePath(), "utf8"))).toMatchObject({ listenHost: "127.0.0.1", listenPort: 8787 });
    // Nothing is saved when one of the two is wrong.
    expect((await post(app, { host: "127.0.0.2", port: 80 })).body.code).toBe("invalid");
    expect((await post(app, {})).status).toBe(400);
    expect(await readSavedListenHost()).toMatchObject({ host: "127.0.0.1" });
  });

  it("refuses a port that another program uses, unless told to save it", async () => {
    const app = createApp({ mode: "production", port: 8787 });
    const port = await hold();
    const refused = await post(app, { host: "127.0.0.1", port });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("port_in_use");
    expect(readSavedListenPort().persisted).toBe(false);
    await post(app, { host: "127.0.0.1", port, allowTaken: true }).expect(200);
    expect(readSavedListenPort().port).toBe(port);
  });

  it("reports the names a container answers to, and saves nothing there", async () => {
    process.env.NERDGRAM_INSTALL = "docker";
    const app = createApp({ mode: "production", port: 8787, bindHosts: ["0.0.0.0"] });
    const answer = await request(app).get("/api/host").set("Host", "127.0.0.1:8787");
    expect(answer.body.container).toMatchObject({ allowedHosts: [] });
    expect((await post(app, { port: 8790 })).body.code).toBe("read_only");
  });

  it("starts on the saved port", async () => {
    const port = await freePort();
    await fs.writeFile(instanceFilePath(), JSON.stringify({ instanceId: "", listenPort: port }));
    const captured = captureConsole();
    const servers = await startServer({ mode: "production" }).finally(() => captured.restore());
    try {
      expect((servers[0]!.address() as AddressInfo).port).toBe(port);
      expect(captured.logs.join("\n")).toContain(`Listen port: ${port} (saved in Settings).`);
    } finally {
      await closeServers(servers);
    }
  });

  it("ignores a saved port that is not valid, and says so", async () => {
    await fs.writeFile(instanceFilePath(), JSON.stringify({ instanceId: "", listenPort: "eighty" }));
    expect(readSavedListenPort()).toEqual({ persisted: true, port: null, invalid: true });
    expect(localListenPort({ ...process.env })).toBe(8787);
  });

  it("gives the command line PORT, then the saved port, then 8787", async () => {
    expect(localListenPort(process.env)).toBe(8787);
    await fs.writeFile(instanceFilePath(), JSON.stringify({ listenPort: 8790 }));
    expect(localListenPort(process.env)).toBe(8790);
    expect(localListenPort({ ...process.env, PORT: "9000" })).toBe(9000);
    process.env.NERDGRAM_INSTALL = "docker";
    expect(localListenPort(process.env)).toBe(8787);
  });
});

describe("when NerdGram cannot listen", () => {
  const options = { env: {}, mode: "production" as const, docker: false };

  it("says how to start once on another port or address", () => {
    const taken = listenFailureHelp({ code: "EADDRINUSE", port: 8790, address: "127.0.0.1" }, options)!;
    expect(taken).toContain("Port 8790 on 127.0.0.1 is used by another program");
    expect(taken).toContain("PORT=8791 npm start");
    expect(listenFailureHelp({ code: "EADDRINUSE", port: 65535, address: "::1" }, options)).toContain("PORT=8787 npm start");
    expect(listenFailureHelp({ code: "EADDRNOTAVAIL", port: 8787, address: "192.0.2.10" }, options)).toContain("HOST=127.0.0.1 npm start");
    expect(listenFailureHelp({ code: "EADDRNOTAVAIL", port: 8787, address: "192.0.2.10" }, { ...options, env: { HOST: "192.0.2.10" } })).toContain("comes from HOST");
    expect(listenFailureHelp({ code: "EADDRINUSE", port: 8787, address: "127.0.0.1" }, { ...options, mode: "development" })).not.toContain("npm start");
    expect(listenFailureHelp(new Error("other"), options)).toBeNull();
  });

  it("prints it from the real start, for a saved port", async () => {
    const port = await hold();
    await fs.writeFile(instanceFilePath(), JSON.stringify({ listenPort: port }));
    const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
      cwd: SERVER,
      env: { ...process.env, VITEST: "", NODE_ENV: "production", NERDGRAM_UPDATE_CHECK: "off" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let text = "";
    child.stderr.on("data", (part) => (text += String(part)));
    const code = await new Promise((resolve) => child.once("exit", resolve));
    expect(code).toBe(1);
    expect(text).toContain("EADDRINUSE");
    expect(text).toContain("To start on another port, this once:");
  }, 30_000);
});
