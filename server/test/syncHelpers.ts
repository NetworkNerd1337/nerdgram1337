import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import gitHttp from "isomorphic-git/http/node";
import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../src/app.js";
import { setGithubFetch } from "../src/sync/engine.js";

export const HOST = "127.0.0.1:8787";
export const TOKEN = "ghp_TESTTOKENVALUE1234567890abcd";
export const DEVICE_CODE = "device-code-secret-value-123456";
export const CLIENT_ID = "Iv1.userowned1234";
export const nodeFs = await import("node:fs");

export const json = {
  Host: HOST,
  "Content-Type": "application/json",
};

export function makeApp() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function lanAddress(): string {
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      const family = entry.family as string | number;
      if (entry.internal) continue;
      if (family === "IPv4" || family === 4) return entry.address;
    }
  }
  throw new Error("This machine has no non-loopback IPv4 address to connect from.");
}

export function postLan(host: string, port: number, urlPath: string, body: string): Promise<{ status: number; json: { code?: string } }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port,
        method: "POST",
        path: urlPath,
        headers: {
          Host: "127.0.0.1:8787",
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json: { code?: string } = {};
          try {
            json = JSON.parse(text) as { code?: string };
          } catch {
            json = {};
          }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export async function fingerprint(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return;
      throw err;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(root, abs).split(path.sep).join("/");
      if (entry.isDirectory()) {
        await walk(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      const text = await fs.readFile(abs);
      out.set(rel, createHash("sha256").update(text).digest("hex"));
    }
  }
  await walk(root);
  return out;
}

export async function treeText(root: string): Promise<string> {
  const parts: string[] = [];
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      parts.push(await fs.readFile(abs, "utf8"));
    }
  }
  await walk(root);
  return parts.join("\n");
}

export function installGithub(remoteUrl: string, options?: { device?: "ok" | "disabled" | "invalid"; empty?: boolean; create?: "ok" | "taken" | "unreachable" }) {
  const device = options?.device ?? "ok";
  const empty = options?.empty ?? true;
  const create = options?.create ?? "ok";
  let polls = 0;
  const calls: { url: string; method: string; authorization: string }[] = [];
  setGithubFetch(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    calls.push({ url, method, authorization: headers.get("authorization") ?? "" });
    expect(url).not.toContain(TOKEN);
    expect(url).not.toContain(DEVICE_CODE);
    expect(url).not.toContain("access_token=");
    if (url.includes("/login/device/code")) {
      if (device === "disabled") {
        return jsonResponse(400, { error: "device_flow_disabled", error_description: "Device flow is disabled for this app" });
      }
      if (device === "invalid") {
        return jsonResponse(404, { error: "incorrect_client_credentials" });
      }
      return jsonResponse(200, {
        device_code: DEVICE_CODE,
        user_code: "ABCD-1234",
        verification_uri: "https://github.com/login/device",
        expires_in: 900,
        interval: 0,
      });
    }
    if (url.includes("/login/oauth/access_token")) {
      polls += 1;
      if (polls < 2) return jsonResponse(200, { error: "authorization_pending" });
      return jsonResponse(200, { access_token: TOKEN, token_type: "bearer", scope: "repo" });
    }
    if (url.endsWith("/user")) return jsonResponse(200, { login: "octocat" });
    if (method === "POST" && url.endsWith("/user/repos")) {
      if (create === "taken") {
        return jsonResponse(422, { message: "Repository creation failed.", errors: [{ message: "name already exists" }] });
      }
      const cloneUrl = create === "unreachable" ? "https://127.0.0.1:9/octocat/nerdgram-diagrams.git" : remoteUrl;
      return jsonResponse(201, repoPayload(cloneUrl));
    }
    if (url.includes("/repos/octocat/nerdgram-diagrams/commits")) {
      return empty ? jsonResponse(409, { message: "Git Repository is empty." }) : jsonResponse(200, [{ sha: "abc" }]);
    }
    if (method === "GET" && url.endsWith("/repos/octocat/nerdgram-diagrams")) {
      const remaining = headers.get("x-test-rate") ?? "";
      if (remaining === "limit") {
        return jsonResponse(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" });
      }
      return jsonResponse(200, repoPayload(remoteUrl));
    }
    if (method === "PATCH") return jsonResponse(200, repoPayload(remoteUrl));
    if (method === "DELETE" && url.includes("/applications/")) return jsonResponse(204, {});
    return jsonResponse(404, { message: "not found" });
  });
  return { calls };
}

export function repoPayload(cloneUrl: string) {
  return {
    name: "nerdgram-diagrams",
    full_name: "octocat/nerdgram-diagrams",
    private: true,
    html_url: "https://github.com/octocat/nerdgram-diagrams",
    clone_url: cloneUrl,
    owner: { login: "octocat" },
    default_branch: "main",
  };
}

export function jsonResponse(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extra },
  });
}

export type LocalGit = {
  bare: string;
  url: string;
  requests: { method: string; url: string; authorization: string }[];
  /** Change the one Authorization header the server accepts. Null accepts any request. */
  setAccept: (authorization: string | null) => void;
  close: () => Promise<void>;
};

export async function startGitHttp(options?: { rejectStatus?: number; accept?: string }): Promise<LocalGit> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-git-"));
  const bare = path.join(root, "remote.git");
  await runGit(["init", "--bare", "-b", "main", bare]);
  await runGit(["-C", bare, "config", "http.receivepack", "true"]);
  const requests: LocalGit["requests"] = [];
  let accept = options?.accept ?? null;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    requests.push({
      method: req.method || "GET",
      url: `${url.pathname}${url.search}`,
      authorization: String(req.headers.authorization || ""),
    });
    if (options?.rejectStatus) {
      res.statusCode = options.rejectStatus;
      res.setHeader("Content-Type", "text/plain");
      res.end(options.rejectStatus === 401 ? "Authentication failed" : "Forbidden");
      return;
    }
    if (accept !== null && req.headers.authorization !== accept) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Git"' });
      res.end("Authentication failed");
      return;
    }
    if (url.pathname.startsWith("/moved/")) {
      res.writeHead(301, { Location: `${url.pathname.replace("/moved/", "/remote.git/")}${url.search}` });
      res.end();
      return;
    }
    const child = spawn("git", ["http-backend"], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: root,
        GIT_HTTP_EXPORT_ALL: "1",
        REQUEST_METHOD: req.method || "GET",
        PATH_INFO: decodeURIComponent(url.pathname),
        QUERY_STRING: url.search.replace(/^\?/, ""),
        CONTENT_TYPE: String(req.headers["content-type"] || ""),
        CONTENT_LENGTH: String(req.headers["content-length"] || ""),
      },
    });
    req.pipe(child.stdin);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("close", () => {
      const raw = Buffer.concat(chunks);
      const sep = raw.indexOf("\r\n\r\n");
      const nl = raw.indexOf("\n\n");
      const headerEnd = sep >= 0 ? sep : nl;
      if (headerEnd < 0) {
        res.statusCode = 500;
        res.end(raw);
        return;
      }
      const headerText = raw.slice(0, headerEnd).toString("utf8");
      const body = raw.slice(headerEnd + (sep >= 0 ? 4 : 2));
      let status = 200;
      for (const line of headerText.split(/\r?\n/)) {
        const idx = line.indexOf(":");
        if (idx < 0) continue;
        const name = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();
        if (name.toLowerCase() === "status") status = Number(value.split(" ")[0]) || 200;
        else res.setHeader(name, value);
      }
      res.statusCode = status;
      res.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  return {
    bare,
    url: `http://127.0.0.1:${port}/remote.git`,
    requests,
    setAccept: (authorization) => {
      accept = authorization;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          void fs.rm(root, { recursive: true, force: true }).finally(() => resolve());
        });
      }),
  };
}

export function runGit(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, { stdio: "ignore" });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`git ${args.join(" ")} exited ${code}`))));
  });
}

export async function headOf(bare: string): Promise<string | null> {
  try {
    return await git.resolveRef({ fs: nodeFs, gitdir: bare, ref: "refs/heads/main" });
  } catch {
    return null;
  }
}

export async function filesAt(bare: string): Promise<string[]> {
  const oid = await headOf(bare);
  if (!oid) return [];
  return git.listFiles({ fs: nodeFs, gitdir: bare, ref: oid });
}

export async function blobAt(bare: string, filepath: string): Promise<string | null> {
  const oid = await headOf(bare);
  if (!oid) return null;
  try {
    const { blob } = await git.readBlob({ fs: nodeFs, gitdir: bare, oid, filepath });
    return Buffer.from(blob).toString("utf8");
  } catch {
    return null;
  }
}

export async function logMessages(bare: string): Promise<string[]> {
  const oid = await headOf(bare);
  if (!oid) return [];
  const commits = await git.log({ fs: nodeFs, gitdir: bare, depth: 30 });
  return commits.map((commit) => commit.commit.message.trim());
}

export async function commitOnRemote(remoteUrl: string, filepath: string, content: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-remote-"));
  try {
    await git.clone({ fs: nodeFs, http: gitHttp, dir, url: remoteUrl, ref: "main", singleBranch: true });
    const abs = path.join(dir, ...filepath.split("/"));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, "utf8");
    await git.add({ fs: nodeFs, dir, filepath });
    await git.commit({
      fs: nodeFs,
      dir,
      message: `Remote edit ${filepath}`,
      author: { name: "Remote", email: "remote@example.com" },
    });
    const result = await git.push({
      fs: nodeFs,
      http: gitHttp,
      dir,
      remote: "origin",
      ref: "main",
      remoteRef: "main",
      force: false,
    });
    expect(result.ok).toBe(true);
    return await git.resolveRef({ fs: nodeFs, dir, ref: "HEAD" });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function waitFor(check: () => Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) return;
    await delay(40);
  }
  throw new Error("timed out waiting for sync");
}

export const REFRESH = "ghr_OLDREFRESHTOKENVALUE123456789";
export const REFRESH_NEXT = "ghr_NEWREFRESHTOKENVALUE123456789";
export const NEXT = "gho_NEWACCESSTOKENVALUE123456789";
export const CLIENT_SECRET = "oauth-client-secret-value-123456";

export async function save(app: ReturnType<typeof makeApp>, filePath: string, content: string) {
  const current = await request(app).get("/api/file").query({ path: filePath }).set("Host", HOST);
  return request(app)
    .put("/api/file")
    .set(json)
    .send({
      path: filePath,
      content,
      expectedHash: current.status === 200 ? current.body.hash : undefined,
    });
}

export async function seedBare(bare: string, filepath: string, content: string): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-seed-"));
  try {
    await git.init({ fs: nodeFs, dir, defaultBranch: "main" });
    await fs.writeFile(path.join(dir, filepath), content);
    await git.add({ fs: nodeFs, dir, filepath });
    await git.commit({
      fs: nodeFs,
      dir,
      message: "Seed existing",
      author: { name: "Remote", email: "remote@example.com" },
    });
    await git.addRemote({ fs: nodeFs, dir, remote: "origin", url: bare });
    const result = await git.push({
      fs: nodeFs,
      http: gitHttp,
      dir,
      remote: "origin",
      ref: "main",
      remoteRef: "main",
      force: false,
    });
    expect(result.ok).toBe(true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export const mmd = (word: string) => `flowchart LR\n  A["${word}"]\n`;

/** One commit on the remote that writes files, or deletes the ones set to null. */
export async function commitManyOnRemote(remoteUrl: string, edits: Record<string, string | null>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-remote-"));
  try {
    await git.clone({ fs: nodeFs, http: gitHttp, dir, url: remoteUrl, ref: "main", singleBranch: true });
    for (const [filepath, content] of Object.entries(edits)) {
      const abs = path.join(dir, ...filepath.split("/"));
      if (content === null) {
        await fs.rm(abs);
        await git.remove({ fs: nodeFs, dir, filepath });
        continue;
      }
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, content, "utf8");
      await git.add({ fs: nodeFs, dir, filepath });
    }
    await git.commit({ fs: nodeFs, dir, message: "Remote edits", author: { name: "Remote", email: "remote@example.com" } });
    const result = await git.push({ fs: nodeFs, http: gitHttp, dir, remote: "origin", ref: "main", remoteRef: "main" });
    expect(result.ok).toBe(true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** Environment every sync test starts from: no watcher, no reconcile loop, and fake GitHub hosts. */
export function setSyncTestEnv(): void {
  process.env.NERDGRAM_SYNC_WATCH = "0";
  process.env.NERDGRAM_SYNC_RECONCILE_MS = "0";
  process.env.NERDGRAM_SYNC_IDLE_MS = "60000";
  process.env.NERDGRAM_GITHUB_WEB = "https://github.test";
  process.env.NERDGRAM_GITHUB_API = "https://api.github.test";
  for (const name of ["NERDGRAM_GITHUB_TOKEN", "NERDGRAM_GITHUB_CLIENT_ID", "NERDGRAM_GITHUB_CLIENT_SECRET", "NERDGRAM_SYNC_MIRROR"]) delete process.env[name];
}

export function clearSyncTestEnv(): void {
  for (const name of [
    "NERDGRAM_SYNC_WATCH",
    "NERDGRAM_SYNC_RECONCILE_MS",
    "NERDGRAM_SYNC_IDLE_MS",
    "NERDGRAM_GITHUB_WEB",
    "NERDGRAM_GITHUB_API",
    "NERDGRAM_GITHUB_TOKEN",
    "NERDGRAM_GITHUB_CLIENT_SECRET",
  ]) {
    delete process.env[name];
  }
}
