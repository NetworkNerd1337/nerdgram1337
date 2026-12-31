import type { NextFunction, Request, Response } from "express";
import { renderForbiddenHostPage, wantsForbiddenHostPage } from "./forbiddenHostPage.js";
import net from "node:net";
import cors from "cors";

const V1_TOOL_DELETE = /^\/api\/v1\/(cablemaps|circuits|runbooks|racks|ipplans|sites)$/;

export type RuntimeMode = "development" | "production";

/** Vite's dev server port. Not a fallback range — see NERDGRAM_CORS_ORIGINS. */
export const VITE_DEV_PORT = 5173;

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SAFE_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

/**
 * Loopback names always accepted in the Host header.
 * `0.0.0.0` and `::` are bind addresses, not Host values browsers send.
 */
const BUILTIN_HOSTNAMES = ["localhost", "127.0.0.1", "::1"];

export function inferRuntimeMode(moduleUrl = import.meta.url): RuntimeMode {
  if (process.env.NODE_ENV === "production") return "production";
  if (process.env.NODE_ENV === "development") return "development";
  // `tsx` runs the TypeScript entry; `npm start` runs compiled `dist/index.js`.
  return moduleUrl.endsWith(".ts") ? "development" : "production";
}

export function parseCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Unset or blank HOST binds IPv4 and IPv6 loopback so `localhost` works
 * whether it resolves to 127.0.0.1 or ::1. An explicit HOST is used alone,
 * which is what a container needs for HOST=0.0.0.0.
 */
export function resolveBindHosts(hostEnv: string | undefined): string[] {
  const trimmed = hostEnv?.trim() ?? "";
  if (!trimmed) return ["127.0.0.1", "::1"];
  return [trimmed];
}

export function parseHostHeader(
  value: string,
): { hostname: string; port: string | null } | null {
  const host = value.trim().toLowerCase();
  if (!host || host.includes("/") || host.includes("\\") || /\s/.test(host)) {
    return null;
  }
  if (host.includes("\0") || host.includes("*")) return null;

  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    if (end <= 1) return null;
    const hostname = host.slice(1, end);
    if (!hostname || hostname.includes("[") || hostname.includes("]")) return null;
    const rest = host.slice(end + 1);
    if (rest === "") return { hostname, port: null };
    if (!rest.startsWith(":")) return null;
    const port = rest.slice(1);
    if (!port) return null;
    return { hostname, port };
  }

  if (host === "::1" || host === "::") {
    return { hostname: host, port: null };
  }

  const firstColon = host.indexOf(":");
  const lastColon = host.lastIndexOf(":");
  if (firstColon !== -1 && firstColon !== lastColon) return null;
  if (firstColon === -1) return { hostname: host, port: null };

  const hostname = host.slice(0, firstColon);
  const port = host.slice(firstColon + 1);
  if (!hostname || !port) return null;
  return { hostname, port };
}

/**
 * Hostname only. Accepts a bracketed IPv6 literal, `host:port`, and a bare
 * IPv6 address such as `fe80::1` (interface discovery stores those without
 * brackets). A Host header still has to use brackets when the address has
 * more than one colon and a port.
 */
export function normalizeHostname(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || /\s/.test(trimmed) || trimmed.includes("%")) {
    return null;
  }
  if (net.isIP(trimmed) === 6) return trimmed;
  return parseHostHeader(trimmed)?.hostname ?? null;
}

export function isLoopbackPeerAddress(address: string | undefined): boolean {
  if (!address) return false;
  let host = address.trim().toLowerCase();
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice("::ffff:".length);
    if (net.isIP(mapped) === 4) host = mapped;
  }
  return isLoopbackBindHost(host);
}

/**
 * The TCP peer, not the Host header. X-Forwarded-For is ignored unless this
 * app has turned trust proxy on. It has not.
 */
export function requestPeerAddress(req: Request): string | undefined {
  const trust = req.app?.get?.("trust proxy");
  const trusted =
    trust === true ||
    (typeof trust === "number" && trust > 0) ||
    (typeof trust === "string" && trust !== "" && trust !== "false");
  if (trusted && req.ip) return req.ip;
  return req.socket?.remoteAddress;
}

const FORWARDED_HEADERS = [
  "forwarded",
  "via",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-server",
  "x-real-ip",
];

/**
 * True for a person at the machine that runs NerdGram. A loopback connection
 * is not enough: a reverse proxy on this machine connects from loopback for
 * everyone it serves. Forwarding headers, or a Host or Origin that names
 * another address, mean the request came through one.
 */
export function isLocalRequest(req: Request): boolean {
  return isLoopbackPeerAddress(requestPeerAddress(req)) && namesThisMachine(req);
}

/**
 * True when this container says its port is published on the host's loopback
 * address only. Docker passes those requests on from its own address, so the
 * peer cannot show it, and the container cannot see how the port is published.
 * `NERDGRAM_ALLOWED_HOSTS` is for a port that a network can reach, so it wins.
 */
export function isLoopbackPublish(input: { setting: string | undefined; docker: boolean; allowedHosts: readonly string[] }): boolean {
  return input.setting?.trim() === "1" && input.docker && input.allowedHosts.length === 0;
}

/**
 * `isLocalRequest` for the Git sync sign-in steps and the trusted servers, which
 * also accept a browser that reached a loopback publish. Nothing else that is
 * local only uses this.
 */
export function isLocalOrPublishedRequest(req: Request, loopbackPublish: boolean): boolean {
  return isLocalRequest(req) || (loopbackPublish && namesThisMachine(req));
}

/**
 * True for a browser on this computer that opened NerdGram by the computer's
 * own network address. The system then connects from the address it connects
 * to, which no other computer can do and still get an answer. `Host` and
 * `Origin` have to be that same address and port, so what another program
 * forwards here under its own address does not pass. Only HTTPS and trusted
 * servers use this.
 */
export function isOwnAddressRequest(req: Request, options: { docker: boolean; extraOrigins: readonly string[] }): boolean {
  // A container cannot tell its host from the network.
  if (options.docker) return false;
  const { remoteAddress, localAddress, localPort } = req.socket ?? {};
  const own = plainAddress(localAddress);
  if (!own || !localPort || isLoopbackBindHost(own) || plainAddress(remoteAddress) !== own) return false;
  if (FORWARDED_HEADERS.some((name) => req.headers[name] !== undefined)) return false;
  // An allowed origin on another port means that a proxy serves this app, and it may be on this computer.
  if (options.extraOrigins.some((origin) => usesAnotherPort(origin, localPort))) return false;
  const here = new URL(`${requestScheme(req)}://${own.includes(":") ? `[${own}]` : own}:${localPort}`);
  const names = (value: string) => {
    try {
      return new URL(value).origin === here.origin;
    } catch {
      return false;
    }
  };
  if (!parseHostHeader(req.headers.host ?? "") || !names(`${requestScheme(req)}://${req.headers.host}`)) return false;
  return req.headers.origin === undefined || names(req.headers.origin);
}

/** IPv4 without the IPv6 wrapper, and IPv6 in its short form. Null for a link-local zone, which no Host header carries. */
function plainAddress(address: string | undefined): string | null {
  const text = address?.toLowerCase().replace(/^::ffff:(?=\d+\.)/, "") ?? "";
  if (net.isIPv4(text)) return text;
  return net.isIPv6(text) && !text.includes("%") ? new URL(`http://[${text}]`).hostname.slice(1, -1) : null;
}

function usesAnotherPort(origin: string, port: number): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  const url = new URL(normalized);
  return Number(url.port || (url.protocol === "https:" ? 443 : 80)) !== port;
}

/** No forwarding headers, and a Host and Origin that are loopback names. */
function namesThisMachine(req: Request): boolean {
  if (FORWARDED_HEADERS.some((name) => req.headers[name] !== undefined)) return false;
  const host = parseHostHeader(req.headers.host ?? "");
  if (!host || !isLoopbackBindHost(host.hostname)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return isLoopbackBindHost(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function requestScheme(req: Request): "http" | "https" {
  return req.secure ? "https" : "http";
}

export function localCredentialMessage(req: Request, kind: "token" | "github"): string {
  const port = req.socket?.localPort;
  const shown = typeof port === "number" && port > 0 ? String(port) : "8787";
  if (kind === "token") {
    return `Create tokens on the machine that runs NerdGram. On that machine, open ${requestScheme(req)}://127.0.0.1:${shown}/settings#tokens. In Docker, run docker exec nerdgram1337 nerdgram token create --name <name> --scope read|read-write. A Host header does not make another machine local.`;
  }
  return `Sync sign-in is only available on the machine that runs NerdGram. On Node.js, open ${requestScheme(req)}://127.0.0.1:${shown}/settings#github-sync on that machine. In Docker, run docker exec nerdgram1337 nerdgram sync login --client-id <id> for GitHub, or docker exec -it nerdgram1337 nerdgram sync server <address> for another Git server. A container published only on 127.0.0.1 can set NERDGRAM_LOOPBACK_PUBLISH=1 to sign in there with a browser. A Host header does not make another machine local.`;
}

/**
 * A non-local caller may create the first private repository, or reconnect
 * the repository already configured, without changing its visibility. A
 * different name or `private: false` stays on the machine that runs NerdGram.
 * Call this inside the sync lock so a second concurrent first-repository
 * connect sees the repository the first one saved.
 */
export function remoteSyncConnectError(input: {
  local: boolean;
  configuredOwner: string | null | undefined;
  configuredRepo: string | null | undefined;
  /** The owner the request reaches: the one it names, or else the signed-in account. */
  requestedOwner: string | null | undefined;
  requestedName: string;
  requestedPrivate: boolean | undefined;
}): string | null {
  if (input.local) return null;
  if (input.requestedPrivate === false) {
    return "A browser on another machine can only use a private repository. Open Settings on the NerdGram machine, or run docker exec nerdgram1337 nerdgram sync connect --public, to choose a public repository.";
  }
  const repo = input.configuredRepo?.trim() ?? "";
  if (!repo) return null;
  const owner = input.configuredOwner?.trim() ?? "";
  const current = owner ? `${owner}/${repo}` : repo;
  const requested = owner ? `${input.requestedOwner?.trim() ?? ""}/${input.requestedName.trim()}` : input.requestedName.trim();
  if (requested.toLowerCase() !== current.toLowerCase()) {
    return `A browser on another machine can only reconnect ${current}. Open Settings on the NerdGram machine, or run docker exec nerdgram1337 nerdgram sync connect --name <repo>, to use a different repository.`;
  }
  return null;
}

export function requireLocalPeer(
  kind: "token" | "github",
  isLocal: (req: Request) => boolean = isLocalRequest,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    if (isLocal(req)) {
      next();
      return;
    }
    res.status(403).json({ error: localCredentialMessage(req, kind), code: "local_only" });
  };
}

export function isLoopbackBindHost(host: string): boolean {
  const hostname = normalizeHostname(host);
  if (!hostname) return false;
  if (hostname === "localhost" || hostname === "::1") return true;
  const match = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  return match.slice(1).every((part) => Number(part) <= 255);
}

export function buildAllowedHostnames(
  bindHosts: readonly string[],
  extraHosts: readonly string[],
): Set<string> {
  const allowed = new Set<string>(BUILTIN_HOSTNAMES);
  for (const host of bindHosts) {
    if (!isLoopbackBindHost(host)) continue;
    const hostname = normalizeHostname(host);
    if (hostname) allowed.add(hostname);
  }
  for (const host of extraHosts) {
    const hostname = normalizeHostname(host);
    if (!hostname || hostname === "*" || hostname === "0.0.0.0" || hostname === "::") {
      continue;
    }
    allowed.add(hostname);
  }
  return allowed;
}

export function isAllowedHostHeader(
  hostHeader: string | undefined,
  allowedHostnames: ReadonlySet<string>,
  allowedPorts: ReadonlySet<string>,
): boolean {
  if (hostHeader == null) return false;
  const parsed = parseHostHeader(hostHeader);
  if (!parsed) return false;
  if (!allowedHostnames.has(parsed.hostname)) return false;
  if (parsed.port === null) return true;
  if (!/^[0-9]+$/.test(parsed.port)) return false;
  const portNum = Number(parsed.port);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return false;
  return allowedPorts.has(String(portNum));
}

export function normalizeOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  return url.origin;
}

export function buildAllowedOrigins(options: {
  mode: RuntimeMode;
  port: number;
  extraOrigins?: readonly string[];
  /** Host names that should be allowed as `http://host:port` on the API port. */
  extraHosts?: readonly string[];
  /**
   * The server accepts HTTPS only. Its own addresses are then https://, and an
   * http:// address on its port is not an origin of this server any more.
   */
  secure?: boolean;
}): Set<string> {
  const origins = new Set<string>();
  const scheme = options.secure ? "https" : "http";
  const add = (host: string, port: number) => {
    if (!Number.isInteger(port) || port < 1 || port > 65535) return;
    // Vite serves the development UI over http. new URL drops a default port the way a browser does.
    origins.add(new URL(`${port === VITE_DEV_PORT ? "http" : scheme}://${host}:${port}`).origin);
  };

  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    add(host, options.port);
  }

  if (options.mode === "development") {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      add(host, VITE_DEV_PORT);
    }
  }

  for (const host of options.extraHosts ?? []) {
    const name = normalizeHostname(host);
    if (!name || name === "*" || name === "0.0.0.0" || name === "::") continue;
    add(name.includes(":") ? `[${name}]` : name, options.port);
  }

  for (const extra of options.extraOrigins ?? []) {
    const normalized = normalizeOrigin(extra);
    if (!normalized) continue;
    // NERDGRAM_CORS_ORIGINS written before HTTPS was turned on still names this server.
    const own = options.secure && normalized.startsWith("http://") && new URL(normalized).port === String(options.port);
    origins.add(own ? new URL(normalized.replace("http://", "https://")).origin : normalized);
  }
  return origins;
}

export function formatExposedBindWarning(listenAddresses: readonly string[], secure = false): string | null {
  const exposed = listenAddresses.filter((address) => !isLoopbackListenAddress(address));
  if (exposed.length === 0) return null;
  return [
    "********************************************************************************",
    `Note: NerdGram1337 is listening on ${exposed.join(", ")}, which is not loopback.`,
    "This is a single-user app. The API is a tool port: an on-demand conduit for",
    "programs on a network you trust, not an always-on multi-user server.",
    "The browser routes under /api have NO authentication. Anyone who can reach",
    "this port can read, create, overwrite, and delete your diagrams. A bearer",
    "token on /api/v1 does not protect those browser routes.",
    "Limit the port to machines you trust with a firewall rule or a reverse proxy.",
    "Do not forward this port from an ISP router.",
    ...(secure
      ? ["HTTPS is on, so traffic is encrypted. HTTPS is not a login."]
      : ["Traffic is plain HTTP, so tokens and diagrams can be read on the network.", "HTTPS is optional. See docs/https.md."]),
    "Inside Docker, HOST=0.0.0.0 lets the runtime publish the port. Publishing",
    "127.0.0.1:8787:8787 keeps the tool port on the host loopback. Publishing a",
    "LAN address is how other machines on that network reach it. The container",
    "does not see the host's LAN addresses, so set NERDGRAM_ALLOWED_HOSTS to the",
    "address callers use.",
    "********************************************************************************",
  ].join("\n");
}

function isLoopbackListenAddress(address: string): boolean {
  const withoutScheme = address.replace(/^https?:\/\//, "");
  const hostname = parseHostHeader(withoutScheme)?.hostname;
  if (!hostname) return false;
  return isLoopbackBindHost(hostname);
}

export function formatListenUrl(address: string, port: number, scheme: "http" | "https" = "http"): string {
  const host = address.includes(":") ? `[${address}]` : address;
  return `${scheme}://${host}:${port}`;
}

function singleHeader(value: string | string[] | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  return value;
}

function allowedPortsFor(req: Request, configuredPort: number): Set<string> {
  const ports = new Set<string>();
  if (Number.isInteger(configuredPort) && configuredPort >= 1 && configuredPort <= 65535) {
    ports.add(String(configuredPort));
  }
  const socketPort = req.socket?.localPort;
  if (typeof socketPort === "number" && socketPort >= 1 && socketPort <= 65535) {
    ports.add(String(socketPort));
  }
  return ports;
}

function mimeType(value: string | undefined): string {
  return value?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

function isJsonContentType(value: string | undefined): boolean {
  return mimeType(value) === "application/json";
}

function isOctetStream(value: string | undefined): boolean {
  return mimeType(value) === "application/octet-stream";
}

export function createHostGuard(options: {
  getPort: () => number;
  bindHosts: readonly string[];
  extraHosts: readonly string[];
  /** Docker install copy on the browser 403. Read per request so tests can flip it. */
  isDocker?: () => boolean;
}): (req: Request, res: Response, next: NextFunction) => void {
  const allowedHostnames = buildAllowedHostnames(options.bindHosts, options.extraHosts);
  return (req, res, next) => {
    const host = singleHeader(req.headers.host);
    if (!isAllowedHostHeader(host, allowedHostnames, allowedPortsFor(req, options.getPort()))) {
      if (wantsForbiddenHostPage(req)) {
        res
          .status(403)
          .type("html")
          .set("Cache-Control", "no-store")
          .send(
            renderForbiddenHostPage({
              hostHeader: host ?? "",
              port: options.getPort(),
              scheme: requestScheme(req),
              docker: options.isDocker?.() ?? false,
            }),
          );
        return;
      }
      res.status(403).json({ error: "Forbidden host" });
      return;
    }
    next();
  };
}

export function createDevCors(options: {
  getPort: () => number;
  extraOrigins: readonly string[];
  extraHosts?: readonly string[];
}): ReturnType<typeof cors> {
  return cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, false);
        return;
      }
      const allowed = buildAllowedOrigins({
        mode: "development",
        port: options.getPort(),
        extraOrigins: options.extraOrigins,
        extraHosts: options.extraHosts,
      });
      const normalized = normalizeOrigin(origin);
      callback(null, normalized != null && allowed.has(normalized));
    },
  });
}

/**
 * Browsers send Origin on state-changing fetches. A foreign Origin is rejected
 * even if Sec-Fetch-Site is spoofed by a non-browser client. Sec-Fetch-Site
 * `cross-site` is rejected unless that Origin is on the allow-list (the dev UI
 * calling the API directly). Missing both headers is allowed: curl and other
 * local tools do not send them, and they are already on loopback.
 */
export function createMutationGuard(options: {
  getPort: () => number;
  /** True while the server accepts HTTPS only. */
  isSecure?: () => boolean;
  mode: RuntimeMode;
  extraOrigins: readonly string[];
  extraHosts?: readonly string[];
}): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    const method = req.method.toUpperCase();
    const mutating = MUTATING_METHODS.has(method);
    const mcp = req.path === "/mcp";
    if (!mutating && !mcp) {
      next();
      return;
    }

    const allowed = buildAllowedOrigins({
      mode: options.mode,
      port: options.getPort(),
      extraOrigins: options.extraOrigins,
      extraHosts: options.extraHosts,
      secure: options.isSecure?.(),
    });

    const originHeader = req.headers.origin;
    if (Array.isArray(originHeader)) {
      res.status(403).json({ error: "Forbidden origin", code: "forbidden" });
      return;
    }

    let originAllowed = false;
    if (typeof originHeader === "string" && originHeader.trim()) {
      const normalized = normalizeOrigin(originHeader);
      if (!normalized || !allowed.has(normalized)) {
        res.status(403).json({ error: "Forbidden origin", code: "forbidden" });
        return;
      }
      originAllowed = true;
    }

    const fetchSite = req.headers["sec-fetch-site"];
    if (Array.isArray(fetchSite)) {
      res.status(403).json({ error: "Forbidden origin", code: "forbidden" });
      return;
    }
    if (typeof fetchSite === "string" && fetchSite.trim()) {
      const site = fetchSite.trim().toLowerCase();
      if (!SAFE_FETCH_SITES.has(site) && !(site === "cross-site" && originAllowed)) {
        res.status(403).json({ error: "Forbidden origin", code: "forbidden" });
        return;
      }
    }

    if (!mutating) {
      next();
      return;
    }

    // Streamable HTTP ends a session with DELETE and no body. POST /mcp still
    // requires JSON. GET /mcp uses the Origin check above.
    // Lucid and Visio import sends the file bytes. Origin checks above still apply.
    const contentType = singleHeader(req.headers["content-type"]);
    const mcpDelete = req.path === "/mcp" && req.method.toUpperCase() === "DELETE";
    // DELETE with only ?path= has no body. Tool documents and document unlinks under /api/v1 follow the diagram route.
    const deleteDiagram =
      req.method.toUpperCase() === "DELETE" &&
      (req.path === "/api/v1/diagrams" || req.path === "/api/diagrams" || req.path === "/api/v1/diagrams/links" || V1_TOOL_DELETE.test(req.path));
    const foreignFile = req.path === "/api/import/foreign" && req.method.toUpperCase() === "POST";
    if (foreignFile) {
      if (!isOctetStream(contentType)) {
        res.status(415).json({ error: "Content-Type must be application/octet-stream", code: "unsupported_media" });
        return;
      }
    } else if (!mcpDelete && !deleteDiagram && !isJsonContentType(contentType)) {
      res.status(415).json({ error: "Content-Type must be application/json", code: "unsupported_media" });
      return;
    }

    next();
  };
}
