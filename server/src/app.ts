import express from "express";
import { rateLimit } from "express-rate-limit";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { apiErrorHandler, httpError, sendError } from "./httpError.js";
import * as store from "./fsStore.js";
import { importDiagrams } from "./import.js";
import * as history from "./history.js";
import * as historyApi from "./historyApi.js";
import * as locks from "./locks.js";
import { localDocUrl, readBundledDoc, resolveBundledDoc, sampleDirectoryMarkdown } from "./bundledDocs.js";
import { ensureDataRoot, REPO_ROOT, resolveSafePath, toRelativePath } from "./paths.js";
import { httpFail } from "./storage.js";
import * as trash from "./trash.js";
import { checkCableMapNeighbors } from "./cableMap/neighborCheckStore.js";
import { isCableMapPath } from "./cableMap/model.js";
import * as cableMaps from "./cableMap/store.js";
import * as cableUserTemplates from "./cableMap/userTemplates.js";
import * as circuitUserTemplates from "./circuits/userTemplates.js";
import { isCircuitInventoryPath } from "./circuits/model.js";
import { isRunbookPath } from "./runbooks/model.js";
import * as runbooks from "./runbooks/store.js";
import * as runbookUserTemplates from "./runbooks/userTemplates.js";
import { listStepTargets } from "./runbooks/targetLinks.js";
import { isRacksPath } from "./racks/model.js";
import * as rackElevations from "./racks/store.js";
import { readRackCableUse } from "./cableMap/rackLinks.js";
import { readPlansForRack } from "./ipplans/rackLinks.js";
import * as racksUserTemplates from "./racks/userTemplates.js";
import { isIpPlanPath } from "./ipplans/model.js";
import * as ipPlans from "./ipplans/store.js";
import * as ipPlanUsage from "./ipplans/usage.js";
import { isSitePath } from "./sites/model.js";
import { registerStorageRoutes } from "./disk/routes.js";
import { registerSiteRoutes } from "./sites/routes.js";
import { restoreSiteRevision } from "./sites/store.js";
import { readImpact, searchImpactSubjects } from "./impactStore.js";
import { readCircuitEnds } from "./circuits/endsStore.js";
import { parseDeviceRenames, readDeviceUsage, readPortUsage, renameDevices } from "./deviceUsageStore.js";
import * as linkedIdUsage from "./linkedIdUsageStore.js";
import * as ipPlanUserTemplates from "./ipplans/userTemplates.js";
import * as circuitInventories from "./circuits/store.js";
import { requireHttps } from "./https/gate.js";
import { readGenerateRequest } from "./https/generate.js";
import { createRequest, deleteRequest, installFromRequest, previewFromRequest, readRequestDetails, requestFile, requestStatus } from "./https/request.js";
import { folderIsPrivate, generateAndSave, httpsActive, httpsExpiry, httpsStatus, previewCertificate, publicCertificate, removeCertificate, saveCertificate, setAutoRenew } from "./https/state.js";
import { addTrusted, previewTrusted, readTrustedUpload, removeTrusted, trustedStatus } from "./https/trusted.js";
import { readCertificateUpload } from "./https/upload.js";
import {
  buildAllowedHostnames,
  buildAllowedOrigins,
  createDevCors,
  createHostGuard,
  createMutationGuard,
  inferRuntimeMode,
  isLocalRequest,
  isLocalOrPublishedRequest,
  isOwnAddressRequest,
  isLoopbackPublish,
  parseCsv,
  requireLocalPeer,
  resolveBindHosts,
  type RuntimeMode,
  isLoopbackBindHost,
} from "./security.js";
import { networkAccess } from "./networkAccess.js";
import { readListPage } from "./pageQuery.js";
import * as search from "./search.js";
import { applyReplace, previewReplace, undoReplace } from "./replace.js";
import * as sync from "./sync/engine.js";
import * as syntaxReference from "./syntaxReference.js";
import * as templates from "./templates.js";
import * as thumbnails from "./thumbnails.js";
import * as updates from "./updates/service.js";
import { getVersionInfo } from "./updates/versionInfo.js";
import { importDiagramData } from "./diagramData.js";
import { convertForeign } from "./diagramImport/convert.js";
import { readDiagramSidecar } from "./diagramSidecar.js";
import { createGeneratedDiagram, importInputFromBody, refreshGeneratedDiagram } from "./diagramDataFiles.js";
import { normalizeLintRules, type LintRuleId } from "./diagramLint.js";
import { lintDiagramSource } from "./mermaidSyntax.js";
import { readLinkedDoc } from "./linkedDocLoader.js";
import { lintWorkspaceCached, diagramLintSummaryFresh } from "./diagramLintCache.js";
import { documentHealthSummary, lintDocuments } from "./documentHealth.js";
import { listWorkspaceTags } from "./tags.js";
import {
  createStylePreset,
  deleteStylePreset,
  importStylePresets,
  listStylePresets,
  publicDocument,
  updateStylePreset,
} from "./stylePresets.js";
import { listWorkspaceColors, listWorkspaceFonts } from "./workspaceValues.js";
import { registerTokenRoutes } from "./tokens.js";
import { installedTranslators } from "./translators/index.js";
import { assertConvertInputSize } from "./translators/limits.js";
import { convertExport } from "./translators/run.js";
import { installedExporters, prepareExport } from "./exporters/index.js";
import { assertExportInputSize } from "./exporters/limits.js";
import { defaultMcpRate, mountMcp } from "./mcp/http.js";
import { mountAutomationApi } from "./v1.js";
import { createRateLimiter, defaultRenderRate, type RateLimit } from "./renderDiagram.js";
import {
  describeListenHost,
  listNonLoopbackInterfaceAddresses,
  loopbackOriginHosts,
  parseListenHostInput,
  readSavedListenHost,
  resolveEffectiveBind,
  isWildcardBind,
} from "./listenHost.js";
import { describeListenPort, parseListenPortInput, portIsTaken, readSavedListenPort } from "./listenPort.js";
import * as backups from "./backup/backups.js";
import { describeDataDir, saveDataDir } from "./dataDir.js";
import { saveInstanceListen, getInstanceIdentity, parseInstanceName, saveInstanceName } from "./instanceConfig.js";
import { suggestFolders } from "./folderSuggest.js";
import { readDockerRunFacts } from "./updates/dockerRun.js";
import { detectInstallKind } from "./updates/installKind.js";
import { findValueInLibrary, readFindRequest } from "./valueFindStore.js";

export type ListenPort = {
  port: number;
  /** Addresses that could not be opened at start, such as ::1 on a computer with no IPv6. */
  unavailable?: string[];
};

export type CreateAppOptions = {
  mode?: RuntimeMode;
  /** Configured listen port. Included in the Host and Origin allow-lists. */
  port?: number;
  /**
   * Mutable listen port. `startServer` updates this after binding port 0 so
   * Host and Origin checks use the real port. Defaults to a ref around `port`.
   */
  portRef?: ListenPort;
  bindHosts?: readonly string[];
  allowedHosts?: readonly string[];
  allowedOrigins?: readonly string[];
  /**
   * Non-loopback names implied by the bind. Added as `http://host:port` origins
   * so the UI works when opened on a machine IP. Loopback origins stay built in.
   */
  allowedOriginHosts?: readonly string[];
  /** Override the /api/v1 render limiter. Defaults to 30 requests a minute per token. */
  renderRate?: RateLimit;
  /** Page fallback requests per address. Defaults to 600 a minute. */
  pageRate?: RateLimit;
  /** MCP requests per client address and token. Defaults to 600 a minute. */
  mcpRate?: RateLimit;
};

function jsonObject(req: express.Request, res: express.Response): boolean {
  if (req.body == null) {
    req.body = {};
    return true;
  }
  if (typeof req.body !== "object" || Array.isArray(req.body)) {
    res.status(400).json({ error: "JSON object required", code: "invalid" });
    return false;
  }
  return true;
}

function optionalBoolean(value: unknown, name: string): boolean | undefined {
  if (value == null) return undefined;
  if (typeof value !== "boolean") {
    throw httpFail(400, `${name} must be a boolean`, "invalid");
  }
  return value;
}

function queryBoolean(value: unknown, name: string): boolean | undefined {
  if (value == null || value === "") return undefined;
  const text = Array.isArray(value) ? String(value[0]) : String(value);
  if (text === "1" || text === "true") return true;
  if (text === "0" || text === "false") return false;
  throw httpFail(400, `${name} must be 0 or 1`, "invalid");
}

function readDiagramPaths(value: unknown): string[] | undefined {
  if (value == null) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw httpFail(400, "diagramPaths must be an array of strings", "invalid");
  }
  return value.slice(0, 5000).map((item: string) => item.slice(0, 500));
}

function readLintRulesBody(value: unknown): Partial<Record<LintRuleId, boolean>> | undefined {
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw httpFail(400, "rules must be an object", "invalid");
  }
  const record = value as Record<string, unknown>;
  for (const [key, flag] of Object.entries(record)) {
    if (flag != null && typeof flag !== "boolean") {
      throw httpFail(400, `${key} must be a boolean`, "invalid");
    }
  }
  return normalizeLintRules(record);
}

type DiagramFile = { type: string; path: string; children?: DiagramFile[] };

async function statDiagram(filePath: string): Promise<{ size: number; mtimeMs: number } | null> {
  try {
    const stat = await fs.promises.stat(resolveSafePath(filePath));
    if (!stat.isFile()) return null;
    return { size: stat.size, mtimeMs: stat.mtimeMs };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw err;
  }
}

function walkDiagramFiles(nodes: DiagramFile[]): DiagramFile[] {
  const files: DiagramFile[] = [];
  for (const node of nodes) {
    if (node.type === "folder" && node.children) files.push(...walkDiagramFiles(node.children));
    else if (node.type === "file") files.push(node);
  }
  return files;
}

/** The text checks take a 5 MB file, which is longer once it is JSON. */
const TEXT_CHECK = /^\/api\/(?:v1\/)?(?:cablemaps\/check-neighbors|ipplans\/check-config)$/;

const V1_TOOL_WRITE = /^\/api\/v1\/(cablemaps|circuits|runbooks|racks|ipplans|sites)(\/import)?$/;

const DEFAULT_PAGE_RATE: RateLimit = { limit: 600, windowMs: 60_000 };

/** Same limiter the MCP SDK uses. CodeQL only treats this middleware as rate limiting. */
function pageFallbackLimit(rate: RateLimit) {
  return rateLimit({
    windowMs: rate.windowMs,
    limit: rate.limit,
    standardHeaders: false,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
  });
}

function hasOwn(value: unknown, key: string): boolean {
  return !!value && typeof value === "object" && Object.prototype.hasOwnProperty.call(value, key);
}

/** Local @font-face files. Dist is what the image ships; public is the source tree. */
function serveBundledFonts(app: express.Express): void {
  const roots = [
    path.join(REPO_ROOT, "client", "dist", "fonts"),
    path.join(REPO_ROOT, "client", "public", "fonts"),
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    app.use(
      "/fonts",
      express.static(root, {
        setHeaders(res, filePath) {
          if (filePath.endsWith(".woff2")) res.setHeader("Content-Type", "font/woff2");
        },
      }),
    );
  }
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const portRef = options.portRef ?? { port: options.port ?? Number(process.env.PORT || 8787) };
  if (options.port != null && options.port > 0) portRef.port = options.port;
  const getPort = () => portRef.port;
  const mode = options.mode ?? inferRuntimeMode();
  const bindHosts = options.bindHosts ?? resolveBindHosts(process.env.HOST);
  const extraHosts = options.allowedHosts ?? parseCsv(process.env.NERDGRAM_ALLOWED_HOSTS);
  const localOrPublished = (req: express.Request) =>
    isLocalOrPublishedRequest(
      req,
      isLoopbackPublish({
        setting: process.env.NERDGRAM_LOOPBACK_PUBLISH,
        docker: detectInstallKind() === "docker",
        // Not extraHosts, which also holds the container's own addresses.
        allowedHosts: parseCsv(process.env.NERDGRAM_ALLOWED_HOSTS),
      }),
    );
  /** HTTPS and trusted servers can also be changed from this computer's own network address. */
  const networkLocal = (req: express.Request) =>
    localOrPublished(req) || isOwnAddressRequest(req, { docker: detectInstallKind() === "docker", extraOrigins });
  const network = networkAccess({
    bindHosts,
    envHost: process.env.HOST,
    allowedHosts: parseCsv(process.env.NERDGRAM_ALLOWED_HOSTS),
    docker: detectInstallKind() === "docker",
  });
  sync.setNetworkAccess(network);
  const extraOrigins = options.allowedOrigins ?? parseCsv(process.env.NERDGRAM_CORS_ORIGINS);
  const originHosts = [
    ...(options.allowedOriginHosts ?? []),
    ...loopbackOriginHosts(bindHosts, null),
  ];

  const app = express();
  app.use(
    createHostGuard({
      getPort,
      bindHosts,
      extraHosts,
      isDocker: () => detectInstallKind() === "docker",
    }),
  );
  app.use(requireHttps);
  if (mode === "development") {
    app.use(createDevCors({ getPort, extraOrigins, extraHosts: originHosts }));
  }
  app.use(createMutationGuard({ getPort, isSecure: httpsActive, mode, extraOrigins, extraHosts: originHosts }));
  app.use((req, res, next) => {
    const cableWrite = req.method === "PUT" && req.path === "/api/cablemaps/file";
    // Tool documents can be 8 MB, so their /api/v1 writes get the same room as the cable map editor.
    const toolWrite = (req.method === "PUT" || req.method === "POST") && V1_TOOL_WRITE.test(req.path);
    const textCheck = req.method === "POST" && TEXT_CHECK.test(req.path);
    express.json({ limit: cableWrite || toolWrite || textCheck ? "9mb" : "5mb" })(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      const parsed = err as { status?: number; type?: string };
      if (parsed.status === 413 || parsed.type === "entity.too.large") {
        res.status(413).json({
          error: cableWrite
            ? "That cable map is larger than 8 MB. Shorten it, then save again."
            : "Request body is too large.",
          code: "too_large",
        });
        return;
      }
      next(err);
    });
  });

  const listenHostStatus = async () => {
    const saved = await readSavedListenHost();
    const docker = detectInstallKind() === "docker";
    return {
      ...describeListenHost({ envHost: process.env.HOST, saved, boundHosts: bindHosts.filter((host) => !portRef.unavailable?.includes(host)), docker }),
      port: describeListenPort({ envPort: process.env.PORT, saved: readSavedListenPort(), running: getPort(), docker, mode }),
      /** Set while other computers can open this NerdGram. */
      network,
      container: docker ? { start: readDockerRunFacts().start, allowedHosts: parseCsv(process.env.NERDGRAM_ALLOWED_HOSTS) } : null,
    };
  };

  app.get("/api/host", async (_req, res) => {
    try {
      res.json(await listenHostStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/host", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      if (detectInstallKind() === "docker") {
        throw httpFail(
          409,
          "The address and port are set in Docker, in compose.yaml or the docker run command. They cannot be saved here.",
          "read_only",
        );
      }
      const change: { host?: string; port?: number } = {};
      // Either one can be sent alone. The other keeps its saved value.
      if (hasOwn(req.body, "host") || !hasOwn(req.body, "port")) {
        const host = parseListenHostInput(req.body?.host);
        if (!host.ok) throw httpFail(400, host.error, "invalid");
        change.host = host.host;
      }
      if (hasOwn(req.body, "port")) {
        const port = parseListenPortInput(req.body.port);
        if (!port.ok) throw httpFail(400, port.error, "invalid");
        change.port = port.port;
        const savedHost = change.host ?? (await readSavedListenHost()).host;
        // This process holds its own port, so that one is not checked.
        if (port.port !== getPort() && req.body.allowTaken !== true) {
          const { hosts } = resolveEffectiveBind({ envHost: process.env.HOST, savedHost });
          if (await portIsTaken(port.port, hosts)) {
            throw httpFail(409, `Another program is using port ${port.port}. NerdGram cannot start on it until that program stops.`, "port_in_use");
          }
        }
      }
      await saveInstanceListen(change);
      res.json(await listenHostStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  /** Certificate names that the Host or origin check would refuse. NerdGram never allows a name by itself. */
  const namesToAllow = (names: readonly string[]): string[] => {
    const hosts = buildAllowedHostnames(bindHosts, extraHosts);
    const origins = buildAllowedOrigins({ mode, port: getPort(), extraOrigins, extraHosts: originHosts, secure: true });
    return names.filter((name) => {
      if (name.startsWith("*.")) return false;
      const host = name.includes(":") ? `[${name}]` : name;
      return !hosts.has(name) || !origins.has(new URL(`https://${host}:${getPort()}`).origin);
    });
  };
  /**
   * The same names, by what lets NerdGram answer to them. An address of this
   * computer is chosen in Address and port. A container cannot see which
   * addresses its host has, so there it is every address.
   */
  const waitingNames = (names: readonly string[]): { needsAllowing: string[]; needsAddress: string[] } => {
    const waiting = namesToAllow(names);
    const docker = detectInstallKind() === "docker";
    const own = new Set(docker ? [] : listNonLoopbackInterfaceAddresses());
    const byAddress = (name: string) => (docker ? net.isIP(name) !== 0 : own.has(name));
    return { needsAllowing: waiting.filter((name) => !byAddress(name)), needsAddress: waiting.filter(byAddress) };
  };
  const httpsAnswer = (req: express.Request) => {
    const status = httpsStatus();
    return {
      ...status,
      request: requestStatus(networkLocal(req)),
      canRequest: folderIsPrivate(),
      local: networkLocal(req),
      docker: detectInstallKind() === "docker",
      dockerStart: detectInstallKind() === "docker" ? readDockerRunFacts().start : null,
      ...waitingNames(status.certificate?.names ?? []),
      // Only a browser on this machine can use them. A container's own addresses are of no use outside it.
      suggestedNames: networkLocal(req)
        ? [...buildAllowedHostnames(bindHosts, detectInstallKind() === "docker" ? parseCsv(process.env.NERDGRAM_ALLOWED_HOSTS) : extraHosts)].filter((name) => !isLoopbackBindHost(name) && !isWildcardBind(name))
        : [],
    };
  };
  const localOnly = (req: express.Request, res: express.Response): boolean => {
    if (networkLocal(req)) return true;
    res.status(403).json({ error: detectInstallKind() === "docker" ? "HTTPS can only be changed on the computer that runs Docker, at 127.0.0.1, or with docker exec nerdgram1337 nerdgram https." : "HTTPS can only be changed on the NerdGram machine. Open it there by its IP address.", code: "local_only" });
    return false;
  };

  app.get("/api/https", (req, res) => {
    res.json(httpsAnswer(req));
  });

  /** The saved result of the last check. Reading it does not start one, unless it is 12 hours old. */
  app.get("/api/https/expiry", (req, res) => {
    res.json({ ...httpsExpiry(), local: networkLocal(req) });
  });

  /** What every browser is already shown, as a file, for a device that should trust it. */
  app.get("/api/https/certificate", (_req, res) => {
    const certificate = publicCertificate();
    if (!certificate) {
      res.status(404).json({ error: "HTTPS is off, so there is no certificate.", code: "not_found" });
      return;
    }
    res.setHeader("Content-Disposition", 'attachment; filename="nerdgram.crt"');
    res.type("application/x-x509-ca-cert").send(certificate);
  });

  app.post("/api/https/generate", async (req, res) => {
    try {
      if (!localOnly(req, res) || !jsonObject(req, res)) return;
      await generateAndSave(readGenerateRequest(req.body));
      res.set("Connection", "close");
      res.json(httpsAnswer(req));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/https/auto-renew", async (req, res) => {
    try {
      if (!localOnly(req, res) || !jsonObject(req, res)) return;
      const enabled = (req.body as Record<string, unknown>).enabled;
      if (typeof enabled !== "boolean") {
        res.status(400).json({ error: "enabled has to be true or false.", code: "invalid" });
        return;
      }
      await setAutoRenew(enabled);
      res.json(httpsAnswer(req));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/https/request", async (req, res) => {
    try {
      if (!localOnly(req, res) || !jsonObject(req, res)) return;
      await createRequest(readRequestDetails(req.body));
      res.status(201).json(httpsAnswer(req));
    } catch (err) {
      sendError(res, err);
    }
  });

  /** The signing request as a file for the authority. The private key stays here. */
  app.get("/api/https/request", (req, res) => {
    try {
      if (!localOnly(req, res)) return;
      const text = requestFile();
      res.setHeader("Content-Disposition", 'attachment; filename="nerdgram.csr"');
      res.type("application/pkcs10").send(text);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/https/request/:id", async (req, res) => {
    try {
      if (!localOnly(req, res)) return;
      await deleteRequest(req.params.id);
      res.json(httpsAnswer(req));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/https/check", (req, res) => {
    try {
      if (!localOnly(req, res) || !jsonObject(req, res)) return;
      const upload = readCertificateUpload(req.body);
      if ((req.body as Record<string, unknown>).request === true) {
        const checked = previewFromRequest(upload);
        res.json({ ...checked, ...waitingNames(checked.certificate.names) });
        return;
      }
      const certificate = previewCertificate(upload);
      res.json({ certificate, ...waitingNames(certificate.names) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/https", async (req, res) => {
    try {
      if (!localOnly(req, res) || !jsonObject(req, res)) return;
      const upload = readCertificateUpload(req.body);
      if ((req.body as Record<string, unknown>).request === true) await installFromRequest(upload);
      else await saveCertificate(upload);
      res.set("Connection", "close");
      res.json(httpsAnswer(req));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/https", async (req, res) => {
    try {
      if (!localOnly(req, res)) return;
      await removeCertificate();
      res.json(httpsAnswer(req));
    } catch (err) {
      sendError(res, err);
    }
  });

  const trustedAnswer = (req: express.Request) => ({ ...trustedStatus(), local: networkLocal(req), docker: detectInstallKind() === "docker" });
  const localTrust = (req: express.Request, res: express.Response): boolean => {
    if (networkLocal(req)) return true;
    res.status(403).json({
      error: "Trusted servers can only be changed on the NerdGram machine. In Docker, run docker exec -i nerdgram1337 nerdgram trust add - < certificate.pem to see the certificate, then add --yes to trust it. A container published only on 127.0.0.1 can set NERDGRAM_LOOPBACK_PUBLISH=1 to change them there with a browser.",
      code: "local_only",
    });
    return false;
  };

  app.get("/api/trusted-servers", (req, res) => {
    res.json(trustedAnswer(req));
  });

  app.post("/api/trusted-servers/check", (req, res) => {
    try {
      if (!localTrust(req, res) || !jsonObject(req, res)) return;
      res.json({ certificates: previewTrusted(readTrustedUpload(req.body)) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/trusted-servers", async (req, res) => {
    try {
      if (!localTrust(req, res) || !jsonObject(req, res)) return;
      const added = await addTrusted(readTrustedUpload(req.body));
      res.json({ ...trustedAnswer(req), added });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/trusted-servers/:id", async (req, res) => {
    try {
      if (!localTrust(req, res)) return;
      const removed = await removeTrusted(req.params.id);
      res.json({ ...trustedAnswer(req), removed });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/data-dir", async (_req, res) => {
    try {
      res.json(await describeDataDir());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/data-dir", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await saveDataDir(req.body?.path));
    } catch (err) {
      sendError(res, err);
    }
  });

  const instanceStatus = async () => {
    const identity = await getInstanceIdentity();
    return {
      instanceId: identity.instanceId,
      instanceName: identity.instanceName,
      hostname: identity.hostname,
      configuredName: identity.configuredName,
      nameIsDefault: identity.configuredName == null,
    };
  };

  app.get("/api/instance", async (_req, res) => {
    try {
      res.json(await instanceStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/instance", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const parsed = parseInstanceName(req.body?.name);
      if (!parsed.ok) throw httpFail(400, parsed.error, "invalid");
      await saveInstanceName(parsed.name);
      // Other installs on a shared folder read the new name from the presence file.
      const { presenceIdentityChanged } = await import("./instancePresence.js");
      await presenceIdentityChanged().catch(() => undefined);
      res.json(await instanceStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/health", async (_req, res) => {
    const version = getVersionInfo();
    const { ensureDataPrepared, dataHealthReport } = await import("./dataHealth.js");
    await ensureDataPrepared();
    const data = dataHealthReport();
    res.json({
      ok: true,
      name: "NerdGram1337",
      dataDir: ensureDataRoot(),
      version: version.version,
      codename: version.codename,
      commit: version.commit,
      installKind: version.installKind,
      data: {
        status: data.status,
        issues: data.issues,
        syncFolder: data.syncFolder,
        instanceConflict: data.instanceConflict,
        freeBytes: data.freeBytes,
        quarantined: data.quarantined,
        writable: data.writable,
      },
    });
  });

  app.get("/api/doctor", async (_req, res) => {
    const { ensureDataPrepared, dataHealthReport } = await import("./dataHealth.js");
    await ensureDataPrepared();
    const { refreshPresence } = await import("./instancePresence.js");
    await refreshPresence().catch(() => undefined);
    const data = dataHealthReport();
    res.json({
      ok: true,
      dataDir: data.dataDir,
      status: data.status,
      issues: data.issues,
      syncFolder: data.syncFolder,
      instanceConflict: data.instanceConflict,
      freeBytes: data.freeBytes,
      quarantined: data.quarantined,
      writable: data.writable,
      tempsRemoved: data.tempsRemoved,
      quarantineSets: data.quarantineSets,
      clashes: data.clashes,
      caseInsensitive: data.caseInsensitive,
      blockers: data.blockers,
    });
  });

  app.post("/api/data/quarantine/restore", async (req, res) => {
    try {
      if (!isLocalRequest(req)) {
        res.status(403).json({ error: "Quarantine restore is only available from this computer.", code: "forbidden" });
        return;
      }
      if (!jsonObject(req, res)) return;
      const id = typeof req.body?.id === "string" ? req.body.id : "";
      const { restoreQuarantineSet } = await import("./dataHealth.js");
      const restored = await restoreQuarantineSet(id);
      res.json({ ok: true, restored });
    } catch (err) {
      sendError(res, err);
    }
  });

  registerStorageRoutes(app);

  app.get("/api/backups", async (_req, res) => {
    try {
      res.json(await backups.backupStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/backups/settings", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const { folder, every, keep } = req.body as Record<string, unknown>;
      // A folder is a path on the server, so only a person at the server picks one.
      if (folder !== undefined && !isLocalRequest(req)) {
        res.status(403).json({
          error: "The backup folder can only be chosen on the NerdGram machine, in Settings or with nerdgram backup set --folder.",
          code: "local_only",
        });
        return;
      }
      res.json(await backups.saveBackupSettings({ folder, every, keep }));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/backups/folders", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      // The names of folders on this machine are for a person at this machine.
      if (!isLocalRequest(req)) {
        res.status(403).json({ error: "Folders are listed only on the NerdGram machine.", code: "local_only" });
        return;
      }
      res.json({ folders: await suggestFolders(req.body.typed) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/backups/run", async (_req, res) => {
    try {
      res.json(await backups.runBackup());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/backups/preview", async (req, res) => {
    try {
      res.json(await backups.previewRestore(req.body?.name));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/backups/restore", async (req, res) => {
    try {
      res.json(await backups.restoreBackup(req.body?.name, req.body?.mode));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/version", (req, res) => {
    res.json({
      ...getVersionInfo(),
      isLocalPeer: isLocalRequest(req),
      isSyncLocal: localOrPublished(req),
    });
  });

  app.get("/api/updates", async (_req, res) => {
    try {
      res.json(await updates.getUpdateStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/updates/job", (_req, res) => {
    res.json({ job: updates.getUpdateJob() });
  });

  app.post("/api/updates/check", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await updates.manualCheck());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/updates/settings", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(
        await updates.saveUpdateSettings({
          automatic: optionalBoolean(req.body?.automatic, "automatic"),
          includePrerelease: optionalBoolean(req.body?.includePrerelease, "includePrerelease"),
          clearSkipped: optionalBoolean(req.body?.clearSkipped, "clearSkipped"),
        }),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/updates/skip", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await updates.skipCurrentRelease());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/updates/later", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await updates.dismissCurrentRelease());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/updates/apply", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.status(202).json({ job: updates.startApply() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/tree", async (_req, res) => {
    try {
      const tree = await store.buildTree();
      res.json({ tree });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/list", async (req, res) => {
    try {
      const folderPath = String(req.query.path || "");
      const listing = await store.listFolder(folderPath);
      res.json(listing);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/diagram-meta", async (_req, res) => {
    try {
      res.json(await store.listDiagramMeta());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/tags", async (_req, res) => {
    try {
      res.json(await listWorkspaceTags());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/fonts", async (_req, res) => {
    try {
      const fonts = await listWorkspaceFonts();
      res.json({ fonts });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/colors", async (_req, res) => {
    try {
      const colors = await listWorkspaceColors();
      res.json({ colors });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/style-presets", async (_req, res) => {
    try {
      res.json(publicDocument(await listStylePresets()));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/style-presets", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const created = await createStylePreset(req.body);
      res.status(201).json({ ...publicDocument(created), preset: created.preset });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/style-presets/import", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(publicDocument(await importStylePresets(req.body)));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/style-presets/:id", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const updated = await updateStylePreset(String(req.params.id || ""), req.body);
      res.json({ ...publicDocument(updated), preset: updated.preset });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/style-presets/:id", async (req, res) => {
    try {
      res.json(publicDocument(await deleteStylePreset(String(req.params.id || ""))));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/lint", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const source = req.body?.source;
      if (typeof source !== "string") {
        res.status(400).json({ error: "source must be a string", code: "invalid" });
        return;
      }
      if (source.length > 512 * 1024) {
        res.status(400).json({ error: "source is too large", code: "invalid" });
        return;
      }
      const diagramPaths = readDiagramPaths(req.body?.diagramPaths);
      const rules = readLintRulesBody(req.body?.rules);
      const sourcePath = typeof req.body?.sourcePath === "string" ? req.body.sourcePath : undefined;
      res.json({ diagnostics: await lintDiagramSource(source, { diagramPaths, rules, sourcePath, linkedDocs: readLinkedDoc }) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/diagram-lint/summary", async (_req, res) => {
    try {
      const [summary, documents] = await Promise.all([
        diagramLintSummaryFresh(async () => ({
          files: walkDiagramFiles(await store.buildTree()),
          stat: (filePath) => statDiagram(filePath),
          read: (filePath) => store.readFile(filePath),
        })),
        documentHealthSummary(),
      ]);
      res.json({ ...summary, documents });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/diagram-lint", async (_req, res) => {
    try {
      const files = walkDiagramFiles(await store.buildTree());
      const [pass, documents] = await Promise.all([
        lintWorkspaceCached({
          files,
          stat: (filePath) => statDiagram(filePath),
          read: (filePath) => store.readFile(filePath),
        }),
        lintDocuments(),
      ]);
      res.json({ ...pass, documents });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/search", async (req, res) => {
    try {
      const q = String(req.query.q ?? "");
      if (req.query.names != null && req.query.names !== "0" && req.query.names !== "1" && req.query.names !== "true" && req.query.names !== "false") {
        res.status(400).json({ error: "names must be 0 or 1", code: "invalid" });
        return;
      }
      if (req.query.regex != null && req.query.regex !== "0" && req.query.regex !== "1" && req.query.regex !== "true" && req.query.regex !== "false") {
        res.status(400).json({ error: "regex must be 0 or 1", code: "invalid" });
        return;
      }
      const result = await search.searchDiagrams({
        q,
        namesOnly: req.query.names === "1" || req.query.names === "true",
        contents: req.query.contents !== "0" && req.query.contents !== "false",
        regex: req.query.regex === "1" || req.query.regex === "true",
        page: readListPage(req.query as Record<string, unknown>),
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/impact", async (req, res) => {
    try {
      res.json(await readImpact(req.query));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/impact/subjects", async (req, res) => {
    try {
      res.json(await searchImpactSubjects(req.query.q));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/find", async (req, res) => {
    try {
      const { query, kinds } = readFindRequest(req.query as Record<string, unknown>);
      res.json(await findValueInLibrary(query, kinds));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/replace/preview", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await previewReplace(req.body));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/replace/apply", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await applyReplace(req.body));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/replace/undo", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await undoReplace(req.body));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/thumbnail", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const hit = await thumbnails.readThumbnail(filePath);
      res.json(hit);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/thumbnail", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath || typeof req.body?.cacheKey !== "string" || !req.body.cacheKey.trim()) {
        res.status(400).json({ error: "path and cacheKey are required", code: "invalid" });
        return;
      }
      if (typeof req.body?.svg !== "string") {
        res.status(400).json({ error: "svg must be a string", code: "invalid" });
        return;
      }
      const result = await thumbnails.writeThumbnail(filePath, req.body.cacheKey, req.body.svg);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required" });
        return;
      }
      const file = await store.readFile(filePath);
      res.json(file);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/diagram-sidecar", async (req, res) => {
    try {
      const diagramPath = String(req.query.path || "");
      if (!diagramPath) {
        res.status(400).json({ error: "path is required" });
        return;
      }
      res.json(await readDiagramSidecar(diagramPath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/file", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      const content = String(req.body?.content ?? "");
      if (!filePath) {
        res.status(400).json({ error: "path is required" });
        return;
      }
      if (req.body?.expectedMtimeMs != null && typeof req.body.expectedMtimeMs !== "number") {
        res.status(400).json({ error: "expectedMtimeMs must be a number", code: "invalid" });
        return;
      }
      if (req.body?.expectedHash != null && typeof req.body.expectedHash !== "string") {
        res.status(400).json({ error: "expectedHash must be a string", code: "invalid" });
        return;
      }
      if (req.body?.force != null && typeof req.body.force !== "boolean") {
        res.status(400).json({ error: "force must be a boolean", code: "invalid" });
        return;
      }
      if (req.body?.lockToken != null && typeof req.body.lockToken !== "string") {
        res.status(400).json({ error: "lockToken must be a string", code: "invalid" });
        return;
      }
      const result = await store.writeFile(filePath, content, {
        expectedMtimeMs:
          typeof req.body?.expectedMtimeMs === "number" ? req.body.expectedMtimeMs : null,
        expectedHash: typeof req.body?.expectedHash === "string" ? req.body.expectedHash : null,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/folder", async (req, res) => {
    try {
      const folderPath = String(req.body?.path || "");
      const result = await store.createFolder(folderPath);
      res.status(201).json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/link-repairs", async (_req, res) => {
    try {
      res.json(await store.repairDiagramLinks({ dryRun: true, confirm: false }));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/link-repairs", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      res.json(await store.repairDiagramLinks(store.repairOptionsFromBody(req.body)));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/diagram-links", async (req, res) => {
    try {
      const itemPath = String(req.query.path || "");
      if (!itemPath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const result = await store.diagramLinks(itemPath);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.patch("/api/rename", async (req, res) => {
    try {
      const from = String(req.body?.from || "");
      const to = String(req.body?.to || "");
      if (!from || !to) {
        res.status(400).json({ error: "from and to are required" });
        return;
      }
      const result = await store.renameItem(from, to, {
        updateLinks: req.body?.updateLinks === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
        sessionId: typeof req.body?.sessionId === "string" ? req.body.sessionId : null,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/move", async (req, res) => {
    try {
      const from = String(req.body?.from || "");
      const toFolder = String(req.body?.toFolder ?? "");
      if (!from) {
        res.status(400).json({ error: "from is required" });
        return;
      }
      const result = await store.moveItem(from, toFolder, { updateLinks: req.body?.updateLinks === true });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/duplicate", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const itemPath = String(req.body.path || "");
      if (!itemPath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const copyData = optionalBoolean(req.body.copyData, "copyData");
      if (req.body.to != null && typeof req.body.to !== "string") {
        throw httpFail(400, "to must be a string", "invalid");
      }
      const to = typeof req.body.to === "string" ? req.body.to : undefined;
      const result = await store.duplicateItem(itemPath, { copyData, to: to?.trim() ? to : undefined });
      res.status(201).json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/generate/preview", (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const result = importDiagramData(importInputFromBody(req.body));
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/generate", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      if (typeof req.body.path !== "string" || !req.body.path.trim()) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      if (req.body.storeData != null && typeof req.body.storeData !== "boolean") {
        res.status(400).json({ error: "storeData must be a boolean", code: "invalid" });
        return;
      }
      if (req.body.dataName != null && typeof req.body.dataName !== "string") {
        res.status(400).json({ error: "dataName must be a string", code: "invalid" });
        return;
      }
      const created = await createGeneratedDiagram({
        ...importInputFromBody(req.body),
        path: req.body.path,
        storeData: req.body.storeData,
        dataName: req.body.dataName,
        split: req.body.split === true,
        acceptProposal: req.body.acceptProposal === true,
        childName: typeof req.body.childName === "string" ? req.body.childName : undefined,
      });
      res.status(201).json(created);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/generate/refresh", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      if (typeof req.body.path !== "string" || !req.body.path.trim()) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      if (req.body.diagramText != null && typeof req.body.diagramText !== "string") {
        res.status(400).json({ error: "diagramText must be a string", code: "invalid" });
        return;
      }
      if (req.body.text != null && typeof req.body.text !== "string") {
        res.status(400).json({ error: "text must be a string", code: "invalid" });
        return;
      }
      if (req.body.edgesText != null && typeof req.body.edgesText !== "string") {
        res.status(400).json({ error: "edgesText must be a string", code: "invalid" });
        return;
      }
      if (req.body.writeData != null && typeof req.body.writeData !== "boolean") {
        res.status(400).json({ error: "writeData must be a boolean", code: "invalid" });
        return;
      }
      const refreshed = await refreshGeneratedDiagram({
        path: req.body.path,
        diagramText: req.body.diagramText,
        text: req.body.text,
        edgesText: req.body.edgesText,
        writeData: req.body.writeData,
      });
      res.json(refreshed);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/editors", async (_req, res) => {
    try {
      res.json({ editors: await locks.listEditing() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/topology", async (req, res) => {
    try {
      const topology = await import("./topology.js");
      const diagramPath = topology.assertDiagramPath(req.query.path);
      const file = await store.readFile(diagramPath);
      const token = typeof req.query.lockToken === "string" ? req.query.lockToken : null;
      let persist = false;
      try {
        await locks.assertWriteAllowed(diagramPath, token);
        persist = true;
      } catch {
        persist = false;
      }
      const force = req.query.rebuild === "1";
      res.json(await topology.readTopology(diagramPath, file.content, persist, force));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/topology", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const topology = await import("./topology.js");
      const diagramPath = topology.assertDiagramPath(req.body.path);
      const view = req.body.view === "2d" ? "2d" : req.body.view === "3d" ? "3d" : "";
      if (!view) {
        res.status(400).json({ error: "view must be 3d or 2d", code: "invalid" });
        return;
      }
      const token = typeof req.body.lockToken === "string" ? req.body.lockToken : null;
      await locks.assertWriteAllowed(diagramPath, token);
      const file = await store.readFile(diagramPath);
      const created = await topology.createTopology(diagramPath, file.content, view);
      const written = await store.writeFile(diagramPath, created.content, { lockToken: token, force: true });
      res.status(201).json({ path: diagramPath, file: created.file, view, hash: written.hash });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/topology", async (req, res) => {
    try {
      if (!jsonObject(req, res)) return;
      const topology = await import("./topology.js");
      const diagramPath = topology.assertDiagramPath(req.body.path);
      const token = typeof req.body.lockToken === "string" ? req.body.lockToken : null;
      await locks.assertWriteAllowed(diagramPath, token);
      const file = await store.readFile(diagramPath);
      const content = await topology.removeTopology(file.content, diagramPath);
      await store.writeFile(diagramPath, content, { lockToken: token, force: true });
      res.json({ path: diagramPath, removed: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/import/foreign", express.raw({ type: "*/*", limit: "5mb" }), (req, res) => {
    try {
      const name = typeof req.query.name === "string" ? req.query.name : "diagram";
      const body = req.body;
      if (!Buffer.isBuffer(body)) {
        res.status(400).json({ error: "Send the file as the request body.", code: "invalid" });
        return;
      }
      const result = convertForeign(name, new Uint8Array(body));
      if (!result.ok) {
        res.status(400).json({ error: result.message, code: "invalid" });
        return;
      }
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/import", async (req, res) => {
    try {
      if (req.body?.folder != null && typeof req.body.folder !== "string") {
        res.status(400).json({ error: "folder must be a string", code: "invalid" });
        return;
      }
      const folder = typeof req.body?.folder === "string" ? req.body.folder : "";
      const result = await importDiagrams(folder, req.body?.files);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/item", async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === "object" && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const itemPath = String(req.query.path || body.path || "");
      if (!itemPath) {
        res.status(400).json({ error: "path is required" });
        return;
      }
      const confirmLinks = req.query.confirmLinks === "1" || body.confirmLinks === true;
      const deleteData = queryBoolean(req.query.deleteData, "deleteData") ?? optionalBoolean(body.deleteData, "deleteData");
      const deleted = await store.deleteItem(itemPath, { confirmLinks, deleteData });
      if (deleted.dataKept.length > 0) {
        res.status(200).json(deleted);
        return;
      }
      res.status(204).send();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/favorites", async (_req, res) => {
    try {
      const favorites = await store.getFavorites();
      res.json({ favorites });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/favorites/toggle", async (req, res) => {
    try {
      const itemPath = String(req.body?.path || "");
      if (!itemPath) {
        res.status(400).json({ error: "path is required" });
        return;
      }
      const result = await store.toggleFavorite(itemPath);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/bookmarks", async (_req, res) => {
    try {
      res.json(await store.getBookmarks());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/bookmarks", async (req, res) => {
    try {
      const saved = await store.setBookmarks(req.body);
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/docs/page", (req, res) => {
    try {
      const doc = resolveBundledDoc(String(req.query.path ?? ""));
      if (doc.kind === "directory") {
        res.json({ path: doc.relative, markdown: sampleDirectoryMarkdown(doc) });
        return;
      }
      if (doc.kind !== "markdown") {
        res.status(404).json({ error: "That documentation file is not bundled" });
        return;
      }
      res.json({ path: doc.relative, markdown: readBundledDoc(doc).toString("utf8") });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/docs/asset", (req, res) => {
    try {
      const doc = resolveBundledDoc(String(req.query.path ?? ""));
      if (doc.kind === "directory") {
        res.redirect(302, localDocUrl(doc.relative));
        return;
      }
      if (doc.kind === "markdown") {
        res.status(404).json({ error: "That documentation file is not bundled" });
        return;
      }
      res.setHeader("Content-Type", doc.contentType);
      res.setHeader("Cache-Control", "private, max-age=0");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
      res.send(readBundledDoc(doc));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/reference", async (_req, res) => {
    try {
      await syntaxReference.ensureReferenceDirs();
      const data = await syntaxReference.listReference();
      res.json(data);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/reference/page", async (req, res) => {
    try {
      const id = String(req.query.id || "");
      if (!id) {
        res.status(400).json({ error: "id is required" });
        return;
      }
      const page = await syntaxReference.getReferencePage(id);
      res.json(page);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/reference/override", async (req, res) => {
    try {
      const id = String(req.body?.id || "");
      const text = String(req.body?.text ?? "");
      if (!id) {
        res.status(400).json({ error: "id is required" });
        return;
      }
      const result = await syntaxReference.setOverride(id, text);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/oui", async (_req, res) => {
    try {
      const oui = await import("./oui.js");
      res.json(oui.ouiStatus());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/oui/sync", async (_req, res) => {
    try {
      const oui = await import("./oui.js");
      res.json(await oui.syncOui());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/reference/sync", async (_req, res) => {
    try {
      const manifest = await syntaxReference.syncReference();
      res.json({ manifest, pages: manifest.pages });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/trash", async (_req, res) => {
    try {
      const items = await trash.listTrash();
      res.json({ items });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/trash/restore", async (req, res) => {
    try {
      const id = String(req.body?.id || "");
      if (!id) {
        res.status(400).json({ error: "id is required", code: "invalid" });
        return;
      }
      const destination =
        req.body?.path == null || req.body.path === "" ? undefined : String(req.body.path);
      if (req.body?.overwrite != null && typeof req.body.overwrite !== "boolean") {
        res.status(400).json({ error: "overwrite must be a boolean", code: "invalid" });
        return;
      }
      const result = await trash.restoreTrashItem(id, {
        destination,
        overwrite: req.body?.overwrite === true,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/trash/item", async (req, res) => {
    try {
      const id = String(req.query.id || req.body?.id || "");
      if (!id) {
        res.status(400).json({ error: "id is required", code: "invalid" });
        return;
      }
      await trash.purgeTrashItem(id);
      res.status(204).send();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/cablemaps", async (_req, res) => {
    try {
      res.json({ maps: await cableMaps.listCableMaps() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/cablemaps/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await cableMaps.readCableMap(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/cablemaps/file", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const expectedHash = typeof req.body?.expectedHash === "string" ? req.body.expectedHash : undefined;
      const saved = await cableMaps.writeCableMap(filePath, req.body?.document, {
        expectedHash,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/cablemaps/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const item = await cableMaps.trashCableMap(
        filePath,
        typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      );
      res.json(item);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/circuits", async (_req, res) => {
    try {
      res.json({ inventories: await circuitInventories.listCircuitInventories() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/circuits/ends", async (_req, res) => {
    try {
      res.json(await readCircuitEnds());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/circuits/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await circuitInventories.readCircuitInventory(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/circuits/file", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const expectedHash = typeof req.body?.expectedHash === "string" ? req.body.expectedHash : undefined;
      const saved = await circuitInventories.writeCircuitInventory(filePath, req.body?.document, {
        expectedHash,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/circuits/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const item = await circuitInventories.trashCircuitInventory(
        filePath,
        typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      );
      res.json(item);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/runbooks", async (_req, res) => {
    try {
      res.json({ runbooks: await runbooks.listRunbooks() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/runbooks/targets", async (_req, res) => {
    try {
      res.json({ targets: await listStepTargets() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/runbooks/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await runbooks.readRunbook(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/runbooks/file", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const expectedHash = typeof req.body?.expectedHash === "string" ? req.body.expectedHash : undefined;
      const saved = await runbooks.writeRunbook(filePath, req.body?.document, {
        expectedHash,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/runbooks/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const item = await runbooks.trashRunbook(
        filePath,
        typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      );
      res.json(item);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks", async (_req, res) => {
    try {
      res.json({ elevations: await rackElevations.listRackElevations() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await rackElevations.readRackElevation(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks/cablemaps", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await readRackCableUse(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks/usage", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await readDeviceUsage(filePath, req.query.device));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks/ports", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await readPortUsage(filePath, req.query.device));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/racks/rename-devices", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await renameDevices(filePath, parseDeviceRenames(req.body?.changes)));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks/ipplans", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const elevation = await rackElevations.readRackElevation(filePath);
      res.json({ path: elevation.path, plans: await readPlansForRack(elevation.path) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/racks/file", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const expectedHash = typeof req.body?.expectedHash === "string" ? req.body.expectedHash : undefined;
      const saved = await rackElevations.writeRackElevation(filePath, req.body?.document, {
        expectedHash,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/racks/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const item = await rackElevations.trashRackElevation(
        filePath,
        typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      );
      res.json(item);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/ipplans", async (_req, res) => {
    try {
      res.json({ plans: await ipPlans.listIpPlans() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/ipplans/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await ipPlans.readIpPlan(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/ipplans/file", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const expectedHash = typeof req.body?.expectedHash === "string" ? req.body.expectedHash : undefined;
      const saved = await ipPlans.writeIpPlan(filePath, req.body?.document, {
        expectedHash,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/ipplans/file", async (req, res) => {
    try {
      const filePath = String(req.query.path || req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const item = await ipPlans.trashIpPlan(filePath, typeof req.body?.lockToken === "string" ? req.body.lockToken : null);
      res.json(item);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/ipplans/usage", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await ipPlanUsage.readIpPlanUsage(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/ipplans/retag", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      const changes = ipPlanUsage.parseRetagChanges(req.body?.changes);
      res.json(await ipPlanUsage.retagIpPlanDiagrams(filePath, changes));
    } catch (err) {
      sendError(res, err);
    }
  });

  registerSiteRoutes(app);

  for (const [segment, kind, label] of [
    ["cablemaps", "cable", "Cable ID"],
    ["circuits", "circuit", "circuit ID"],
  ] as const) {
    app.get(`/api/${segment}/usage`, async (req, res) => {
      try {
        const filePath = String(req.query.path || "");
        if (!filePath) {
          res.status(400).json({ error: "path is required", code: "invalid" });
          return;
        }
        res.json(await linkedIdUsage.readLinkedIdUsage(kind, filePath));
      } catch (err) {
        sendError(res, err);
      }
    });

    app.post(`/api/${segment}/retag`, async (req, res) => {
      try {
        const filePath = String(req.body?.path || "");
        if (!filePath) {
          res.status(400).json({ error: "path is required", code: "invalid" });
          return;
        }
        const changes = linkedIdUsage.parseLinkedIdChanges(req.body?.changes, label);
        res.json(await linkedIdUsage.retagLinkedIdDiagrams(kind, filePath, changes));
      } catch (err) {
        sendError(res, err);
      }
    });
  }

  app.post("/api/cablemaps/check-neighbors", async (req, res) => {
    try {
      res.json(await checkCableMapNeighbors(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cablemaps/diagram", async (req, res) => {
    try {
      const name = String(req.body?.name || "Cable map");
      const mermaid = String(req.body?.mermaid || "");
      const folder = String(req.body?.folder || "");
      const saved = await cableMaps.exportConnectionDiagram(name, folder, mermaid);
      res.status(201).json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/trash/empty", async (_req, res) => {
    try {
      const result = await trash.emptyTrash();
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/history", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      if (!filePath) {
        res.status(400).json({ error: "path is required", code: "invalid" });
        return;
      }
      res.json(await historyApi.listHistory(filePath));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/history/diff", async (req, res) => {
    try {
      res.json(await historyApi.diffHistory(String(req.query.path || ""), req.query.from, req.query.to));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/history/baseline", async (req, res) => {
    try {
      const revision = await historyApi.createBaseline(String(req.body?.path || ""), req.body ?? {}, hasOwn(req.body, "note"));
      res.status(201).json(revision);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.patch("/api/history/baseline", async (req, res) => {
    try {
      const revision = await historyApi.patchBaseline(String(req.body?.path || ""), req.body ?? {}, {
        name: hasOwn(req.body, "name"),
        note: hasOwn(req.body, "note"),
      });
      res.json(revision);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/history/baseline", async (req, res) => {
    try {
      const filePath = String(req.body?.path || req.query.path || "");
      const id = req.body?.id ?? req.query.id;
      res.json(await historyApi.deleteBaseline(filePath, id));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/history/revision", async (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      const id = String(req.query.id || "");
      if (!filePath || !id) {
        res.status(400).json({ error: "path and id are required", code: "invalid" });
        return;
      }
      const revision = await history.readRevision(filePath, id);
      res.json({ ...history.publicRevision(revision), content: revision.content });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/history/restore", async (req, res) => {
    try {
      const filePath = String(req.body?.path || "");
      const id = String(req.body?.id || "");
      if (!filePath || !id) {
        res.status(400).json({ error: "path and id are required", code: "invalid" });
        return;
      }
      if (req.body?.lockToken != null && typeof req.body.lockToken !== "string") {
        res.status(400).json({ error: "lockToken must be a string", code: "invalid" });
        return;
      }
      const token = typeof req.body?.lockToken === "string" ? req.body.lockToken : null;
      const result = isSitePath(filePath)
        ? await restoreSiteRevision(filePath, id, token)
        : isIpPlanPath(filePath)
        ? await ipPlans.restoreIpPlanRevision(filePath, id, token)
        : isRacksPath(filePath)
        ? await rackElevations.restoreRackElevationRevision(filePath, id, token)
        : isRunbookPath(filePath)
        ? await runbooks.restoreRunbookRevision(filePath, id, token)
        : isCircuitInventoryPath(filePath)
        ? await circuitInventories.restoreCircuitRevision(filePath, id, token)
        : isCableMapPath(filePath)
          ? await cableMaps.restoreCableRevision(filePath, id, token)
          : await store.restoreRevision(filePath, id, token);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  /** Names one lock request, so a page that closes before the answer can cancel it. */
  function lockRequestId(req: express.Request): string | undefined {
    const id = req.body?.requestId;
    return typeof id === "string" && id ? id : undefined;
  }

  function diagramPath(input: unknown): string {
    const requested = String(input || "");
    if (!requested) {
      throw Object.assign(new Error("path is required"), { status: 400, code: "invalid" });
    }
    const absolute = resolveSafePath(requested);
    const relative = toRelativePath(absolute);
    const lower = relative.toLowerCase();
    if (
      !lower.endsWith(".mmd") &&
      !lower.endsWith(".cablemap.json") &&
      !lower.endsWith(".circuits.json") &&
      !lower.endsWith(".runbook.json") &&
      !lower.endsWith(".racks.json") &&
      !lower.endsWith(".ipplan.json") &&
      !lower.endsWith(".site.json")
    ) {
      throw Object.assign(
        new Error(
          "Only .mmd diagrams, .cablemap.json cable maps, .circuits.json circuit inventories, .runbook.json change runbooks, .racks.json rack elevations, .ipplan.json IP and VLAN plans, and .site.json site packages can be locked",
        ),
        {
          status: 400,
          code: "invalid",
        },
      );
    }
    return relative;
  }

  app.post("/api/lock", async (req, res) => {
    try {
      const relative = diagramPath(req.body?.path);
      const sessionId = String(req.body?.sessionId || "");
      if (req.body?.poll != null && typeof req.body.poll !== "boolean") {
        res.status(400).json({ error: "poll must be a boolean", code: "invalid" });
        return;
      }
      const lock = await locks.acquireLock(relative, sessionId, lockRequestId(req));
      sync.openFilesChanged();
      res.json(lock);
    } catch (err) {
      if (req.body?.poll === true) {
        const mapped = httpError(err);
        if (mapped.status === 423 && mapped.body.code === "locked") {
          res.json({ held: true, ...mapped.body });
          return;
        }
      }
      sendError(res, err);
    }
  });

  app.post("/api/lock/heartbeat", async (req, res) => {
    try {
      const relative = diagramPath(req.body?.path);
      const token = String(req.body?.token || "");
      if (!token) {
        res.status(400).json({ error: "token is required", code: "invalid" });
        return;
      }
      const lock = await locks.heartbeatLock(relative, token);
      res.json(lock);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/templates", async (_req, res) => {
    try {
      const listed = await templates.listAllTemplates();
      res.json({ templates: listed });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/templates", async (req, res) => {
    try {
      const created = await templates.createUserTemplate(req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/cable-templates", async (_req, res) => {
    try {
      res.json({ templates: await cableUserTemplates.listUserCableTemplates() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/cable-templates/:id", async (req, res) => {
    try {
      res.json(await cableUserTemplates.readUserCableTemplate(String(req.params.id || "")));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cable-templates", async (req, res) => {
    try {
      const created = await cableUserTemplates.createUserCableTemplate(req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/cable-templates/:id", async (req, res) => {
    try {
      res.json(await cableUserTemplates.updateUserCableTemplate(String(req.params.id || ""), req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cable-templates/:id/rename", async (req, res) => {
    try {
      res.json(await cableUserTemplates.renameUserCableTemplate(String(req.params.id || ""), req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/cable-templates/:id", async (req, res) => {
    try {
      await cableUserTemplates.deleteUserCableTemplate(String(req.params.id || ""));
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/circuit-templates", async (_req, res) => {
    try {
      res.json({ templates: await circuitUserTemplates.listUserCircuitTemplates() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/circuit-templates/:id", async (req, res) => {
    try {
      res.json(await circuitUserTemplates.readUserCircuitTemplate(String(req.params.id || "")));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/circuit-templates", async (req, res) => {
    try {
      res.status(201).json(await circuitUserTemplates.createUserCircuitTemplate(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/circuit-templates/:id/rename", async (req, res) => {
    try {
      res.json(await circuitUserTemplates.renameUserCircuitTemplate(String(req.params.id || ""), req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/circuit-templates/:id", async (req, res) => {
    try {
      await circuitUserTemplates.deleteUserCircuitTemplate(String(req.params.id || ""));
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/runbook-templates", async (_req, res) => {
    try {
      res.json({ templates: await runbookUserTemplates.listUserRunbookTemplates() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/runbook-templates/:id", async (req, res) => {
    try {
      res.json(await runbookUserTemplates.readUserRunbookTemplate(String(req.params.id || "")));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/runbook-templates", async (req, res) => {
    try {
      res.status(201).json(await runbookUserTemplates.createUserRunbookTemplate(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/runbook-templates/:id/rename", async (req, res) => {
    try {
      res.json(await runbookUserTemplates.renameUserRunbookTemplate(String(req.params.id || ""), req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/runbook-templates/:id", async (req, res) => {
    try {
      await runbookUserTemplates.deleteUserRunbookTemplate(String(req.params.id || ""));
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks-templates", async (_req, res) => {
    try {
      res.json({ templates: await racksUserTemplates.listUserRacksTemplates() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/racks-templates/:id", async (req, res) => {
    try {
      res.json(await racksUserTemplates.readUserRacksTemplate(String(req.params.id || "")));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/racks-templates", async (req, res) => {
    try {
      res.status(201).json(await racksUserTemplates.createUserRacksTemplate(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/racks-templates/:id/rename", async (req, res) => {
    try {
      res.json(await racksUserTemplates.renameUserRacksTemplate(String(req.params.id || ""), req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/racks-templates/:id", async (req, res) => {
    try {
      await racksUserTemplates.deleteUserRacksTemplate(String(req.params.id || ""));
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/ipplans-templates", async (_req, res) => {
    try {
      res.json({ templates: await ipPlanUserTemplates.listUserIpPlanTemplates() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/ipplans-templates/:id", async (req, res) => {
    try {
      res.json(await ipPlanUserTemplates.readUserIpPlanTemplate(String(req.params.id || "")));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/ipplans-templates", async (req, res) => {
    try {
      res.status(201).json(await ipPlanUserTemplates.createUserIpPlanTemplate(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/ipplans-templates/:id/rename", async (req, res) => {
    try {
      res.json(await ipPlanUserTemplates.renameUserIpPlanTemplate(String(req.params.id || ""), req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/ipplans-templates/:id", async (req, res) => {
    try {
      await ipPlanUserTemplates.deleteUserIpPlanTemplate(String(req.params.id || ""));
      res.status(204).end();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/templates/:id", async (req, res) => {
    try {
      const template = await templates.readTemplate(String(req.params.id || ""));
      res.json(template);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/templates/:id", async (req, res) => {
    try {
      const saved = await templates.saveUserTemplate(String(req.params.id || ""), req.body ?? {});
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/templates/:id/rename", async (req, res) => {
    try {
      const renamed = await templates.renameUserTemplate(String(req.params.id || ""), req.body ?? {});
      res.json(renamed);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/templates/:id", async (req, res) => {
    try {
      await templates.deleteUserTemplate(String(req.params.id || ""));
      res.status(204).send();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/templates/:id/use", async (req, res) => {
    try {
      const created = await templates.createDiagramFromTemplate(String(req.params.id || ""), {
        name: req.body?.name,
        folder: req.body?.folder,
      });
      res.status(201).json(created);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/lock/release", async (req, res) => {
    try {
      const relative = diagramPath(req.body?.path);
      const token = String(req.body?.token || "");
      const requestId = lockRequestId(req);
      if (!token && requestId) {
        await locks.cancelLockRequest(relative, requestId);
        sync.openFilesChanged();
        res.status(204).send();
        return;
      }
      if (!token) {
        res.status(400).json({ error: "token is required", code: "invalid" });
        return;
      }
      await locks.releaseLock(relative, token);
      sync.openFilesChanged();
      res.status(204).send();
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/lock/takeover", async (req, res) => {
    try {
      const relative = diagramPath(req.body?.path);
      const sessionId = String(req.body?.sessionId || "");
      const lock = await locks.takeoverLock(relative, sessionId, lockRequestId(req));
      sync.openFilesChanged();
      res.json(lock);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/sync/status", async (req, res) => {
    try {
      const status = await sync.getSyncStatus();
      if (!localOrPublished(req) && status.device) {
        status.device = {
          verificationUri: status.device.verificationUri,
          expiresAt: status.device.expiresAt,
          userCode: "",
        };
      }
      res.json(status);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/client-id", requireLocalPeer("github", localOrPublished), async (req, res) => {
    try {
      if (typeof req.body?.clientId !== "string") {
        res.status(400).json({ error: "clientId is required", code: "invalid" });
        return;
      }
      res.json(await sync.saveClientId(req.body.clientId));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/device/start", requireLocalPeer("github", localOrPublished), async (_req, res) => {
    try {
      res.json(await sync.startDeviceFlow());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/server", requireLocalPeer("github", localOrPublished), async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      for (const key of ["url", "branch", "username", "token", "clientId", "commitName", "commitEmail"]) {
        if (body[key] != null && typeof body[key] !== "string") {
          res.status(400).json({ error: `${key} must be a string`, code: "invalid" });
          return;
        }
      }
      const signIn = body.signIn ?? "token";
      if (signIn !== "token" && signIn !== "gitlab" && signIn !== "github-enterprise") {
        res.status(400).json({ error: "signIn must be token, gitlab, or github-enterprise", code: "invalid" });
        return;
      }
      const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : undefined);
      res.json(
        await sync.connectServer({
          url: text("url") ?? "",
          branch: text("branch"),
          signIn,
          username: text("username"),
          token: text("token"),
          clientId: text("clientId"),
          commitName: text("commitName"),
          commitEmail: text("commitEmail"),
          allowHttp: body.allowHttp === true,
        }),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/author", requireLocalPeer("github", localOrPublished), async (req, res) => {
    try {
      const { name, email } = (req.body ?? {}) as { name?: unknown; email?: unknown };
      if ((name !== undefined && typeof name !== "string") || (email !== undefined && typeof email !== "string")) {
        res.status(400).json({ error: "name and email must be strings", code: "invalid" });
        return;
      }
      res.json(await sync.setCommitAuthor({ name, email }));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/connect", async (req, res) => {
    try {
      if (req.body?.name != null && typeof req.body.name !== "string") {
        res.status(400).json({ error: "name must be a string", code: "invalid" });
        return;
      }
      if (req.body?.private != null && typeof req.body.private !== "boolean") {
        res.status(400).json({ error: "private must be a boolean", code: "invalid" });
        return;
      }
      if (req.body?.documents != null && typeof req.body.documents !== "boolean") {
        res.status(400).json({ error: "documents must be a boolean", code: "invalid" });
        return;
      }
      if (req.body?.confirmNonEmpty != null && typeof req.body.confirmNonEmpty !== "boolean") {
        res.status(400).json({ error: "confirmNonEmpty must be a boolean", code: "invalid" });
        return;
      }
      res.json(
        await sync.connectRepo({
          name: typeof req.body?.name === "string" ? req.body.name : undefined,
          private: typeof req.body?.private === "boolean" ? req.body.private : undefined,
          confirmNonEmpty: req.body?.confirmNonEmpty === true,
          documents: req.body?.documents !== false,
          local: localOrPublished(req),
        }),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/documents", async (req, res) => {
    try {
      if (typeof req.body?.include !== "boolean") {
        res.status(400).json({ error: "include must be a boolean", code: "invalid" });
        return;
      }
      res.json(await sync.setDocuments(req.body.include, localOrPublished(req)));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/sync/summary", async (_req, res) => {
    try {
      res.json(await sync.getSyncSummary());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/auto-pull", async (req, res) => {
    try {
      if (typeof req.body?.enabled !== "boolean") {
        res.status(400).json({ error: "enabled must be a boolean", code: "invalid" });
        return;
      }
      res.json(await sync.setAutoPull(req.body.enabled));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/open-warnings", async (req, res) => {
    try {
      if (typeof req.body?.enabled !== "boolean") {
        res.status(400).json({ error: "enabled must be a boolean", code: "invalid" });
        return;
      }
      res.json(await sync.setOpenWarnings(req.body.enabled));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/now", async (_req, res) => {
    try {
      res.json(await sync.syncNow());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/pull", async (_req, res) => {
    try {
      res.json(await sync.pullFromRemote());
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/resolve", async (req, res) => {
    try {
      if (!Array.isArray(req.body?.choices)) {
        res.status(400).json({ error: "choices is required", code: "invalid" });
        return;
      }
      const choices: { path: string; choice: "local" | "remote" | "both" }[] = [];
      for (const choice of req.body.choices) {
        if (!choice || typeof choice !== "object") {
          res.status(400).json({ error: "Each choice needs a path and local, remote, or both", code: "invalid" });
          return;
        }
        const record = choice as { path?: unknown; choice?: unknown };
        const side = record.choice;
        const itemPath = typeof record.path === "string" ? record.path : "";
        if (!itemPath || (side !== "local" && side !== "remote" && side !== "both")) {
          res.status(400).json({ error: "Each choice needs a path and local, remote, or both", code: "invalid" });
          return;
        }
        choices.push({ path: itemPath, choice: side });
      }
      res.json(await sync.resolveConflicts(choices));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sync/disable", requireLocalPeer("github", localOrPublished), async (req, res) => {
    try {
      if (req.body?.confirm != null && typeof req.body.confirm !== "boolean") {
        res.status(400).json({ error: "confirm must be a boolean", code: "invalid" });
        return;
      }
      res.json(await sync.disableSync(req.body?.confirm === true));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/translators", async (_req, res) => {
    try {
      res.json({ translators: await installedTranslators() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/exporters", async (_req, res) => {
    try {
      res.json({ exporters: await installedExporters() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/export/available", async (req, res) => {
    try {
      const itemPath = String(req.query.path || "");
      if (!itemPath.toLowerCase().endsWith(".mmd")) {
        res.status(400).json({ error: "path must be a diagram", code: "invalid" });
        return;
      }
      res.json(await store.networkBesideDiagram(itemPath));
    } catch (err) {
      sendError(res, err);
    }
  });

  // Tokenless twin of POST /api/v1/export/:target. The page stores no token.
  app.post("/api/export/:target", async (req, res) => {
    try {
      if (req.body == null || typeof req.body !== "object" || Array.isArray(req.body)) {
        res.status(400).json({ error: "JSON object required", code: "invalid" });
        return;
      }
      const header = req.header("content-length");
      const declared = header && /^\d+$/.test(header) ? Number(header) : 0;
      const actual = Buffer.byteLength(JSON.stringify(req.body));
      assertExportInputSize(Math.max(declared, actual));
      res.json(
        await prepareExport({
          target: String(req.params.target ?? ""),
          body: req.body,
          bytes: Math.max(declared, actual),
          readText: (filePath) => store.readExportInput(filePath),
        }),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  // Tokenless twin of POST /api/v1/convert/:source. The page stores no token.
  // Upsert stays on the existing generate routes.
  app.post("/api/convert/:source", async (req, res) => {
    try {
      if (req.body == null || typeof req.body !== "object") {
        res.status(400).json({ error: "JSON object required", code: "invalid" });
        return;
      }
      const header = req.header("content-length");
      const declared = header && /^\d+$/.test(header) ? Number(header) : 0;
      const actual = Buffer.byteLength(JSON.stringify(req.body));
      assertConvertInputSize(Math.max(declared, actual));
      res.json(await convertExport(String(req.params.source ?? ""), req.body));
    } catch (err) {
      sendError(res, err);
    }
  });

  registerTokenRoutes(app);
  const renderLimiter = createRateLimiter(options.renderRate ?? defaultRenderRate());
  mountAutomationApi(app, { renderLimiter });
  mountMcp(app, { renderLimiter, requestRate: options.mcpRate ?? defaultMcpRate() });

  serveBundledFonts(app);

  const clientDist = path.join(REPO_ROOT, "client", "dist");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    // `{*splat}` is the Express 5 form of the old bare `*`. It matches `/` and every deeper path.
    app.get("/{*splat}", pageFallbackLimit(options.pageRate ?? DEFAULT_PAGE_RATE), (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found", code: "not_found" });
  });

  app.use(apiErrorHandler);

  return app;
}
