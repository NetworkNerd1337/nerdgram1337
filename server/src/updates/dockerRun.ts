import { existsSync, readFileSync } from "node:fs";
import os from "node:os";

/** How this container was started, when that can be seen without the Docker socket. */
export type DockerStart = "compose" | "run" | "podman" | "unknown";

export type DockerRunFacts = {
  start: DockerStart;
  /** `latest`, a stable `vX.Y.Z`, or null when the tag was not set. */
  imageTag: "latest" | string | null;
  pinned: boolean;
  containerName: string | null;
  volumeName: string | null;
  dataDir: string;
  port: number;
  hostname: string;
  /** `podman` only when that runtime was detected. Commands use `docker` otherwise. */
  runtime: "docker" | "podman";
};

const SAFE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const HEX_ID = /^[0-9a-f]{12}$/i;
const PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;
const HOST_PART = /^[a-z0-9]+$/i;
const HOST_TAIL = /-\d+$/;

export function safeToken(value: string | null | undefined, fallback: string): string {
  const text = value?.trim() ?? "";
  return SAFE_TOKEN.test(text) ? text : fallback;
}

export function safeDataDir(value: string | null | undefined): string {
  const text = value?.trim() ?? "";
  if (text.length < 2 || text.length > 256 || !text.startsWith("/") || text.includes("//")) return "/data";
  const body = text.endsWith("/") ? text.slice(0, -1) : text;
  const parts = body.split("/").slice(1);
  if (parts.length === 0 || parts.some((part) => part === "." || part === ".." || !PATH_SEGMENT.test(part))) return "/data";
  return body;
}

export function safePort(value: string | number | null | undefined): number {
  const port = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 8787;
  return port;
}

/** `latest` or a stable `vX.Y.Z`. Anything else is ignored so it cannot land in a command. */
export function imageTagFrom(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";
  if (text === "latest") return "latest";
  if (/^v\d+\.\d+\.\d+$/.test(text)) return text;
  return null;
}

export function volumeFromMountinfo(mountinfo: string, dataDir: string): string | null {
  const target = safeDataDir(dataDir);
  for (const line of mountinfo.split("\n")) {
    const parts = line.split(" ");
    if (parts.length < 5) continue;
    const mountPoint = unescapeMount(parts[4] ?? "");
    if (mountPoint !== target) continue;
    const root = unescapeMount(parts[3] ?? "");
    const match = root.match(/\/volumes\/([A-Za-z0-9][A-Za-z0-9_.-]*)\/_data\/?$/);
    if (match?.[1] && SAFE_TOKEN.test(match[1])) return match[1];
  }
  return null;
}

function isComposeHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 128 || HEX_ID.test(hostname) || !HOST_TAIL.test(hostname)) return false;
  const body = hostname.slice(0, hostname.lastIndexOf("-"));
  const parts = body.split(/[._-]/);
  return parts.length > 0 && parts.every((part) => HOST_PART.test(part));
}

function unescapeMount(value: string): string {
  return value.replace(/\\040/g, " ").replace(/\\011/g, "\t").replace(/\\012/g, "\n").replace(/\\134/g, "\\");
}

function hintOf(value: string | undefined): DockerStart | null {
  const text = value?.trim().toLowerCase();
  if (text === "compose" || text === "run" || text === "podman") return text;
  return null;
}

/**
 * Read-only signals. This does not open the Docker socket and does not run a host command.
 * Compose labels are not visible inside the container, so Compose is a hint or a hostname pattern.
 */
export function detectDockerRun(input: {
  env?: NodeJS.ProcessEnv;
  hostname?: string;
  mountinfo?: string;
  dockerenv?: boolean;
  containerenv?: boolean;
  dataDir?: string;
  port?: string | number;
}): DockerRunFacts {
  const env = input.env ?? {};
  const hostname = (input.hostname ?? "").trim();
  const dataDir = safeDataDir(input.dataDir ?? env.NERDGRAM_DATA_DIR);
  const port = safePort(input.port ?? env.PORT);
  const imageTag = imageTagFrom(env.NERDGRAM_IMAGE_TAG);
  const hint = hintOf(env.NERDGRAM_INSTALL_HINT);
  const podman = input.containerenv === true || env.container?.trim().toLowerCase() === "podman";
  const inDocker = input.dockerenv === true || env.NERDGRAM_INSTALL?.trim().toLowerCase() === "docker" || podman;
  let start: DockerStart = "unknown";
  if (hint) start = hint;
  else if (podman) start = "podman";
  else if (inDocker && isComposeHostname(hostname)) start = "compose";
  else if (inDocker && HEX_ID.test(hostname)) start = "run";

  const runtime: DockerRunFacts["runtime"] = start === "podman" || podman ? "podman" : "docker";
  const namedHost = SAFE_TOKEN.test(hostname) && !HEX_ID.test(hostname) ? hostname : null;
  const containerName = start === "compose" || start === "run" || start === "podman" ? namedHost : null;
  return {
    start,
    imageTag,
    pinned: imageTag !== null && imageTag !== "latest",
    containerName,
    volumeName: volumeFromMountinfo(input.mountinfo ?? "", dataDir),
    dataDir,
    port,
    hostname,
    runtime,
  };
}

/** What this process can see. Missing files count as absent. */
export function readDockerRunFacts(): DockerRunFacts {
  let mountinfo = "";
  try {
    mountinfo = readFileSync("/proc/self/mountinfo", "utf8");
  } catch {
    mountinfo = "";
  }
  return detectDockerRun({
    env: process.env,
    hostname: os.hostname(),
    mountinfo,
    dockerenv: existsSync("/.dockerenv"),
    containerenv: existsSync("/run/.containerenv"),
    dataDir: process.env.NERDGRAM_DATA_DIR,
    port: process.env.PORT,
  });
}
