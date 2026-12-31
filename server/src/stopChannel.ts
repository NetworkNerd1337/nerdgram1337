import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { instanceFilePath } from "./instanceConfig.js";
import { localFetch } from "./https/localFetch.js";
import { localListenPort } from "./listenPort.js";
import { REPO_ROOT } from "./paths.js";
import type { RuntimeMode } from "./security.js";
import { detectInstallKind } from "./updates/installKind.js";

/**
 * How `npm stop` reaches a running NerdGram. The server opens a socket file, or
 * a named pipe on Windows, that only this user can use, and writes a record of
 * it beside this install's instance file. Nothing listens on the network. No
 * process is ended by its number, so another program is never hit.
 */
type RunRecord = { root: string; port: number; mode: RuntimeMode; address: string; key: string };

/** The server ends itself after 8 seconds. */
const STOP_WAIT_MS = 15_000;
const CONNECT_MS = 5_000;
const MAX_MESSAGE = 1024;
/** macOS allows 103 bytes for a socket path. */
const MAX_SOCKET_PATH = 100;

function recordFolder(): string {
  return path.join(path.dirname(instanceFilePath()), "running");
}

function sameKey(given: unknown, key: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Open the channel. Returns the cleanup, which also runs when the process exits. */
export async function openStopChannel(options: { port: number; mode: RuntimeMode; onStop: () => void; root?: string }): Promise<() => void> {
  // A container is stopped from outside.
  if (detectInstallKind() === "docker") return () => undefined;
  const id = randomBytes(8).toString("hex");
  const key = randomBytes(24).toString("hex");
  const folder = recordFolder();
  const recordFile = path.join(folder, `${id}.json`);
  let ownFolder: string | null = null;
  let server: net.Server | null = null;
  let address = "";
  const close = () => {
    process.off("exit", close);
    server?.close();
    fs.rmSync(recordFile, { force: true });
    if (process.platform !== "win32" && address) fs.rmSync(address, { force: true });
    if (ownFolder) fs.rmSync(ownFolder, { recursive: true, force: true });
  };
  try {
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    if (process.platform === "win32") {
      address = `\\\\.\\pipe\\nerdgram-${id}`;
    } else {
      fs.chmodSync(folder, 0o700);
      address = path.join(folder, `${id}.sock`);
      if (Buffer.byteLength(address) > MAX_SOCKET_PATH) {
        ownFolder = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-"));
        address = path.join(ownFolder, "s");
      }
    }
    server = net.createServer((socket) => {
      let text = "";
      socket.setTimeout(CONNECT_MS, () => socket.destroy());
      socket.on("error", () => undefined);
      socket.setEncoding("utf8");
      socket.on("data", (part: string) => {
        text += part;
        if (text.length > MAX_MESSAGE) return void socket.destroy();
        if (!text.includes("\n")) return;
        if (!sameKey(text.trim(), key)) return void socket.destroy();
        // The other side waits for this socket to close, which happens when the process has ended.
        socket.setTimeout(0);
        socket.removeAllListeners("data");
        socket.write("stopping\n");
        options.onStop();
      });
    });
    const listening = server;
    await new Promise<void>((resolve, reject) => {
      listening.once("error", reject);
      listening.listen(address, () => {
        listening.off("error", reject);
        listening.on("error", () => undefined);
        resolve();
      });
    });
    server.unref();
    const record: RunRecord = { root: options.root ?? REPO_ROOT, port: options.port, mode: options.mode, address, key };
    fs.writeFileSync(recordFile, JSON.stringify(record), { mode: 0o600, flag: "wx" });
    process.on("exit", close);
    return close;
  } catch (err) {
    close();
    console.warn(`npm stop cannot reach this NerdGram (${(err as NodeJS.ErrnoException).code ?? "error"}). Stop it with Ctrl+C.`);
    return () => undefined;
  }
}

function readRecords(root: string): { file: string; record: RunRecord }[] {
  const folder = recordFolder();
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const found: { file: string; record: RunRecord }[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const file = path.join(folder, name);
    try {
      const value = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<RunRecord>;
      if (value.root !== root || typeof value.address !== "string" || typeof value.key !== "string" || typeof value.port !== "number") continue;
      found.push({ file, record: value as RunRecord });
    } catch {
      // It ended a moment ago, or the file is torn. Either way there is nothing to ask.
    }
  }
  return found;
}

/** A crash leaves the record behind. Then nobody answers, and the record goes. */
function connect(record: RunRecord): Promise<net.Socket | null> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(record.address);
    const timer = setTimeout(() => socket.destroy(Object.assign(new Error("no answer"), { code: "ETIMEDOUT" })), CONNECT_MS);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once("error", (err: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (err.code === "ENOENT" || err.code === "ECONNREFUSED") resolve(null);
      else reject(err);
    });
  });
}

/** Ask, then wait until the process has ended. */
function askToStop(socket: net.Socket, key: string, waitMs: number): Promise<"ended" | "refused" | "timeout"> {
  return new Promise((resolve) => {
    let heard = false;
    const timer = setTimeout(() => {
      resolve("timeout");
      socket.destroy();
    }, waitMs);
    socket.on("data", () => {
      heard = true;
    });
    socket.on("error", () => undefined);
    socket.on("close", () => {
      clearTimeout(timer);
      resolve(heard ? "ended" : "refused");
    });
    socket.write(`${key}\n`);
  });
}

/** What answers on the port, when this command cannot reach it. */
async function otherOnPort(port: number): Promise<"docker" | "nerdgram" | null> {
  try {
    const response = await localFetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2500) });
    const body = (await response.json()) as { name?: unknown; installKind?: unknown; code?: unknown };
    // One that uses HTTPS and belongs to another user answers only this much.
    if (body.code === "https_required") return "nerdgram";
    if (body.name !== "NerdGram1337") return null;
    return body.installKind === "docker" ? "docker" : "nerdgram";
  } catch {
    return null;
  }
}

export type StopOptions = { say: (line: string) => void; port?: number | null; root?: string; waitMs?: number };

/** `npm stop`. 0 when no NerdGram from this folder runs any more, 1 when one still does or may. */
export async function stopNerdgram(options: StopOptions): Promise<number> {
  const { say, port = null, root = REPO_ROOT, waitMs = STOP_WAIT_MS } = options;
  if (detectInstallKind() === "docker") {
    say("This is a container. Stop it from the host, with docker compose stop or docker stop.");
    return 1;
  }
  const running: { record: RunRecord; socket: net.Socket }[] = [];
  const release = () => running.forEach((item) => item.socket.destroy());
  try {
    for (const { file, record } of readRecords(root)) {
      if (port !== null && record.port !== port) continue;
      const socket = await connect(record);
      if (socket) running.push({ record, socket });
      else fs.rmSync(file, { force: true });
    }
  } catch (err) {
    release();
    say(`NerdGram could not be asked to stop (${(err as NodeJS.ErrnoException).code ?? "error"}). Press Ctrl+C in the window it runs in.`);
    return 1;
  }

  const [first] = running;
  if (!first) {
    const wanted = port ?? localListenPort();
    const other = await otherOnPort(wanted);
    if (other === "docker") {
      say(`NerdGram on port ${wanted} runs in a container. Stop it with docker compose stop or docker stop.`);
      return 1;
    }
    if (other) {
      say(`A NerdGram answers on port ${wanted}, but it was started from another folder, by another user, or before this version. Press Ctrl+C in the window it runs in.`);
      return 1;
    }
    say(`NerdGram is not running from this folder${port === null ? "" : ` on port ${port}`}.`);
    return 0;
  }
  if (running.length > 1) {
    release();
    const ports = running.map((item) => item.record.port).sort((a, b) => a - b);
    say(`More than one NerdGram runs from this folder, on ports ${ports.join(", ")}. Set PORT to the one to stop. Nothing was stopped.`);
    return 1;
  }
  if (first.record.mode === "development") {
    release();
    say("NerdGram runs in development here (npm run dev). Press Ctrl+C in that window, which stops the page server too.");
    return 1;
  }
  say(`Stopping NerdGram on port ${first.record.port}. Open saves finish first.`);
  const result = await askToStop(first.socket, first.record.key, waitMs);
  if (result === "ended") {
    say("NerdGram has stopped.");
    return 0;
  }
  say("NerdGram did not stop. Press Ctrl+C in the window it runs in.");
  return 1;
}
