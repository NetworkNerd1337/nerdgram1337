import fs from "node:fs";
import net from "node:net";
import { instanceFilePath, readInstanceListenPort } from "./instanceConfig.js";
import type { RuntimeMode } from "./security.js";
import { detectInstallKind } from "./updates/installKind.js";

/**
 * The Port setting. PORT wins when it is set. A container uses PORT only,
 * because the published port has to match it. Development stays on 8787,
 * because the dev page proxies to that port.
 */
export const DEFAULT_LISTEN_PORT = 8787;
export const MIN_LISTEN_PORT = 1024;
export const MAX_LISTEN_PORT = 65535;

export type ListenPortSource = "env" | "saved" | "default";
export type SavedListenPort = { persisted: boolean; port: number | null; invalid: boolean };
export type PortParse = { ok: true; port: number } | { ok: false; error: string };

/** Ports under 1024 need administrator rights on most systems, so they are not saved. PORT still accepts them. */
export function parseListenPortInput(value: unknown): PortParse {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  const port = /^\d{1,5}$/.test(text) ? Number(text) : Number.NaN;
  if (!(port >= MIN_LISTEN_PORT && port <= MAX_LISTEN_PORT)) {
    return { ok: false, error: `Port must be a number from ${MIN_LISTEN_PORT} to ${MAX_LISTEN_PORT}.` };
  }
  return { ok: true, port };
}

function interpretSavedPort(value: unknown): SavedListenPort {
  if (value === undefined) return { persisted: false, port: null, invalid: false };
  const parsed = parseListenPortInput(value);
  return parsed.ok ? { persisted: true, port: parsed.port, invalid: false } : { persisted: true, port: null, invalid: true };
}

export function readSavedListenPort(): SavedListenPort {
  return interpretSavedPort(readInstanceListenPort());
}

export function resolveListenPort(input: { envPort: string | undefined; saved: SavedListenPort; docker: boolean; mode: RuntimeMode }): {
  port: number;
  source: ListenPortSource;
} {
  const envPort = input.envPort?.trim();
  if (envPort) return { port: Number(envPort), source: "env" };
  if (input.saved.port !== null && !input.docker && input.mode !== "development") return { port: input.saved.port, source: "saved" };
  return { port: DEFAULT_LISTEN_PORT, source: "default" };
}

/**
 * The port of the NerdGram on this computer, for the command line and npm stop.
 * It only reads the file. The server is the one that repairs or moves it.
 */
export function localListenPort(env: NodeJS.ProcessEnv = process.env): number {
  const fromEnv = env.PORT?.trim();
  if (fromEnv && /^[0-9]+$/.test(fromEnv)) return Number(fromEnv);
  if (detectInstallKind() === "docker") return DEFAULT_LISTEN_PORT;
  try {
    const file = JSON.parse(fs.readFileSync(env.NERDGRAM_INSTANCE_FILE?.trim() || instanceFilePath(), "utf8")) as { listenPort?: unknown } | null;
    return interpretSavedPort(file?.listenPort).port ?? DEFAULT_LISTEN_PORT;
  } catch {
    return DEFAULT_LISTEN_PORT;
  }
}

export type ListenPortStatus = {
  /** Value in the box. 8787 when nothing is saved. */
  saved: number;
  persisted: boolean;
  invalid: boolean;
  /** The port this process listens on now. */
  running: number;
  source: ListenPortSource;
  /** PORT, when it is set. It wins over the saved port. */
  envPort: string | null;
  /** True under npm run dev, which does not use the saved port. */
  development: boolean;
  /** True while the next start would use another port. */
  restartNotice: boolean;
};

export function describeListenPort(input: {
  envPort: string | undefined;
  saved: SavedListenPort;
  running: number;
  docker: boolean;
  mode: RuntimeMode;
}): ListenPortStatus {
  const next = resolveListenPort(input);
  return {
    saved: input.saved.port ?? DEFAULT_LISTEN_PORT,
    persisted: input.saved.persisted,
    invalid: input.saved.invalid,
    running: input.running,
    source: next.source,
    envPort: input.envPort?.trim() || null,
    development: input.mode === "development",
    restartNotice: input.saved.port !== null && next.source === "saved" && next.port !== input.running,
  };
}

/** Whether another program holds the port on one of these addresses. Any other failure is not about the port. */
export async function portIsTaken(port: number, hosts: readonly string[]): Promise<boolean> {
  for (const host of hosts) {
    const code = await new Promise<string | null>((resolve) => {
      const probe = net.createServer();
      probe.once("error", (err: NodeJS.ErrnoException) => resolve(err.code ?? "error"));
      probe.listen({ port, host, exclusive: true }, () => probe.close(() => resolve(null)));
    });
    // Windows answers EACCES for a port that it, or another program, has reserved.
    if (code === "EADDRINUSE" || code === "EACCES") return true;
  }
  return false;
}

/**
 * What to do when NerdGram cannot listen, so a saved port or address never
 * locks anyone out of Settings. Null when the failure is something else.
 */
export function listenFailureHelp(err: unknown, options: { env: NodeJS.ProcessEnv; mode: RuntimeMode; docker: boolean }): string | null {
  const { code, port, address } = (err ?? {}) as { code?: unknown; port?: unknown; address?: unknown };
  if (options.docker || typeof port !== "number" || typeof address !== "string") return null;
  const once = (name: string, value: string) => [`  macOS or Linux:      ${name}=${value} npm start`, `  Windows PowerShell:  $env:${name} = "${value}"; npm start`];
  const after = "Then open Settings, Address and port, to save one that works.";
  if (code === "EADDRNOTAVAIL") {
    return [
      `NerdGram did not start. ${address} is not an address of this computer right now.`,
      ...(options.env.HOST?.trim() ? ["It comes from HOST. Change or remove that variable, then start again."] : ["It is the address saved in Settings. To start on this computer only, this once:", ...once("HOST", "127.0.0.1"), after]),
    ].join("\n");
  }
  if (code !== "EADDRINUSE" && code !== "EACCES") return null;
  const why = code === "EADDRINUSE" ? "is used by another program" : "is not allowed for this account";
  const lines = [`NerdGram did not start. Port ${port} on ${address} ${why}.`];
  if (code === "EADDRINUSE") lines.push("If that is another NerdGram, stop it with npm stop in its folder, or Ctrl+C in its window.");
  if (options.mode === "development") return [...lines, "npm run dev needs this port, because the dev page sends its requests there."].join("\n");
  const other = port >= MIN_LISTEN_PORT && port < MAX_LISTEN_PORT ? port + 1 : DEFAULT_LISTEN_PORT;
  return [...lines, "To start on another port, this once:", ...once("PORT", String(other)), after].join("\n");
}
