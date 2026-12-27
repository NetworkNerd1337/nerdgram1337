import type { NextFunction, Request, Response } from "express";
import type { Express } from "express";
import type http from "node:http";
import https from "node:https";
import type { Socket } from "node:net";
import type tls from "node:tls";
import { httpsActive, onHttpsChange } from "./state.js";

/** A connection that sends nothing is closed, so it cannot be held open while NerdGram waits to see what it speaks. */
const FIRST_BYTE_MS = 10_000;
/** The first byte of every TLS connection. No HTTP request starts with it. */
const TLS_HANDSHAKE = 0x16;

type SecureSide = {
  server: https.Server | null;
  /** Connections that have not sent a byte yet. A shutdown does not wait for them. */
  waiting: Set<Socket>;
  stop: () => void;
};

const secureServers = new WeakMap<http.Server, SecureSide>();

/**
 * Let a listening HTTP server also speak HTTPS on the same port. With no
 * certificate each connection goes to Node's own HTTP handler, untouched.
 */
export function serveHttpsOn(server: http.Server, app: Express): void {
  const plain = server.listeners("connection") as ((socket: Socket) => void)[];
  const state: SecureSide = { server: null, waiting: new Set(), stop: () => undefined };
  const apply = (options: tls.SecureContextOptions | null) => {
    if (!options) {
      state.server?.closeIdleConnections();
      state.server = null;
      return;
    }
    if (state.server) {
      state.server.setSecureContext(options);
      // A browser that keeps its connection would not notice the new certificate until later.
      state.server.closeIdleConnections();
      return;
    }
    state.server = https.createServer(options, app);
    // This server never listens. Node starts its connection list and request timeouts on this event.
    state.server.emit("listening");
    server.closeIdleConnections();
  };
  state.stop = onHttpsChange(apply);
  secureServers.set(server, state);

  server.removeAllListeners("connection");
  server.on("connection", (socket: Socket) => {
    const secure = state.server;
    if (!secure) {
      for (const listener of plain) listener.call(server, socket);
      return;
    }
    const onError = () => socket.destroy();
    const wait = setTimeout(onError, FIRST_BYTE_MS);
    state.waiting.add(socket);
    socket.on("error", onError);
    socket.once("close", () => {
      clearTimeout(wait);
      state.waiting.delete(socket);
    });
    socket.once("data", (first: Buffer) => {
      clearTimeout(wait);
      socket.pause();
      socket.off("error", onError);
      socket.unshift(first);
      state.waiting.delete(socket);
      if (first[0] === TLS_HANDSHAKE) {
        // The HTTP listener leaves sockets half open. A client that refuses the certificate would then never be closed.
        socket.allowHalfOpen = false;
        secure.emit("connection", socket);
      } else for (const listener of plain) listener.call(server, socket);
      process.nextTick(() => socket.resume());
    });
  });
}

/** Close the HTTPS side with the listening server. */
export function closeHttpsOn(server: http.Server, drain: boolean): void {
  const state = secureServers.get(server);
  if (!state) return;
  state.stop();
  for (const socket of state.waiting) socket.destroy();
  if (drain) state.server?.closeIdleConnections();
  else state.server?.closeAllConnections();
}

/**
 * Refuse clear text once HTTPS is on, before anything in the request is used.
 * A page opened at the old address goes to the same address over HTTPS. This
 * runs after the Host check, so the redirect can only name an allowed host.
 */
export function requireHttps(req: Request, res: Response, next: NextFunction): void {
  if (!httpsActive() || req.secure) {
    next();
    return;
  }
  res.set("Connection", "close").set("Cache-Control", "no-store");
  const page = (req.method === "GET" || req.method === "HEAD") && !/^\/(api|mcp)(\/|$)/i.test(req.path);
  if (page) {
    res.redirect(307, `https://${req.headers.host}${req.originalUrl.replace(/^\/+/, "/")}`);
    return;
  }
  res.status(403).json({
    error: "This NerdGram accepts HTTPS only. Use the same address with https:// in front.",
    code: "https_required",
  });
}
