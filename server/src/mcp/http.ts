import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { type RateLimit, type createRateLimiter } from "../renderDiagram.js";
import { sendError } from "../httpError.js";
import { authenticateToken, bearerValue, type AuthenticatedToken } from "../tokens.js";
import { createLocalBackend } from "./localBackend.js";
import { createNerdgramMcpServer } from "./server.js";
import { addMcpSession, forgetMcpSession, mcpSessionCount, mcpSessionLimits, sweepMcpSessions, touchMcpSession } from "./sessions.js";

const transports = new Map<string, StreamableHTTPServerTransport>();

export type MountMcpOptions = {
  renderLimiter: ReturnType<typeof createRateLimiter>;
  /** Requests per client address and token. Defaults to 600 a minute. */
  requestRate?: RateLimit;
};

/** Same shape as the render limiter. A NetClaw session makes many calls and stays under this. */
export function defaultMcpRate(): RateLimit {
  const limit = Number(process.env.NERDGRAM_MCP_LIMIT ?? 600);
  const windowMs = Number(process.env.NERDGRAM_MCP_WINDOW_MS ?? 60_000);
  return {
    limit: Number.isInteger(limit) && limit > 0 ? limit : 600,
    windowMs: Number.isInteger(windowMs) && windowMs >= 1000 ? windowMs : 60_000,
  };
}

function mcpRequestLimit(rate: RateLimit) {
  return rateLimit({
    windowMs: rate.windowMs,
    limit: rate.limit,
    standardHeaders: false,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    keyGenerator(req) {
      const ip = ipKeyGenerator(req.ip ?? "");
      const token = bearerValue(req.header("authorization")) ?? "";
      return `${ip}\n${token}`;
    },
    handler(_req, res) {
      res.status(429).json({ error: "Too many MCP requests.", code: "rate_limited" });
    },
  });
}

/**
 * Streamable HTTP at `/mcp`. Legacy SSE is not mounted. NetClaw's `http`
 * transport is streamable HTTP and falls back from `server/discover` to the
 * initialize handshake, which this SDK speaks.
 */
export function mountMcp(app: Express, options: MountMcpOptions): void {
  const timer = setInterval(() => sweepMcpSessions(), 60_000);
  timer.unref();

  app.all("/mcp", mcpRequestLimit(options.requestRate ?? defaultMcpRate()), (req, res) => {
    handleMcp(req, res, options).catch((err: unknown) => {
      if (!res.headersSent) sendError(res, err);
    });
  });
}

async function handleMcp(req: Request, res: Response, options: MountMcpOptions): Promise<void> {
  const presented = bearerValue(req.header("authorization"));
  if (!presented) {
    res.status(401).json({ error: "Unauthorized", code: "unauthorized" });
    return;
  }
  let token: AuthenticatedToken | null;
  try {
    token = await authenticateToken(presented);
  } catch {
    res.status(503).json({ error: "API tokens could not be read.", code: "tokens_unavailable" });
    return;
  }
  if (!token) {
    res.status(401).json({ error: "Unauthorized", code: "unauthorized" });
    return;
  }

  const sessionHeader = req.headers["mcp-session-id"];
  if (Array.isArray(sessionHeader)) {
    res.status(400).json({ error: "MCP session required", code: "invalid" });
    return;
  }
  sweepMcpSessions();
  if (sessionHeader) {
    const session = touchMcpSession(sessionHeader);
    if (!session) {
      res.status(404).json({ error: "Session not found", code: "not_found" });
      return;
    }
    if (session.tokenId !== token.id) {
      res.status(401).json({ error: "Unauthorized", code: "unauthorized" });
      return;
    }
    const transport = transports.get(session.id);
    if (!transport) {
      res.status(404).json({ error: "Session not found", code: "not_found" });
      return;
    }
    await transport.handleRequest(req, res, req.body);
    return;
  }

  if (req.method === "POST" && isInitialize(req.body)) {
    const { maxSessions } = mcpSessionLimits();
    if (mcpSessionCount() >= maxSessions) {
      res.status(429).json({ error: "Too many MCP sessions. Close one, or wait for an idle session to expire.", code: "session_limit" });
      return;
    }
    await openSession(req, res, options, token);
    return;
  }

  res.status(400).json({ error: "MCP session required", code: "invalid" });
}

async function openSession(
  req: Request,
  res: Response,
  options: MountMcpOptions,
  token: AuthenticatedToken,
): Promise<void> {
  let registered = false;
  let closed = false;
  let server: McpServer | undefined;
  const finish = (sessionId: string) => {
    transports.delete(sessionId);
    forgetMcpSession(sessionId);
    if (closed) return;
    closed = true;
    void server?.close().catch(() => undefined);
  };
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
    enableJsonResponse: true,
    onsessioninitialized: (sessionId) => {
      if (!server) return;
      registered = true;
      transports.set(sessionId, transport);
      addMcpSession({
        id: sessionId,
        tokenId: token.id,
        lastUsed: Date.now(),
        close: async () => finish(sessionId),
      });
    },
    onsessionclosed: (sessionId) => {
      finish(sessionId);
    },
  });
  server = createNerdgramMcpServer({
    scope: token.scope,
    backend: createLocalBackend({ tokenId: token.id, limiter: options.renderLimiter }),
    onResourcesChanged: () => server?.sendResourceListChanged(),
  });
  await server.connect(transport);
  try {
    await transport.handleRequest(req, res, req.body);
  } finally {
    if (!registered) await server.close().catch(() => undefined);
  }
}

function isInitialize(body: unknown): boolean {
  return !!body && typeof body === "object" && !Array.isArray(body) && (body as { method?: unknown }).method === "initialize";
}
