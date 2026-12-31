import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main as runCli } from "../src/cli.js";
import { resetSyncForTests } from "../src/sync/engine.js";
import { withHeadLine } from "../src/sync/mirror.js";
import { makeTempDataDir } from "./helpers.js";
import {
  HOST,
  TOKEN,
  clearSyncTestEnv,
  commitManyOnRemote,
  installGithub,
  json,
  jsonResponse,
  lanAddress,
  makeApp,
  mmd,
  postLan,
  runGit,
  save,
  seedBare,
  setSyncTestEnv,
  startGitHttp,
  treeText,
  waitFor,
  type LocalGit,
} from "./syncHelpers.js";
import { setGithubFetch } from "../src/sync/engine.js";
import git from "isomorphic-git";
import * as nodeFs from "node:fs";

const SERVER_TOKEN = "glpat-SERVERTOKENVALUE1234567890";
const NEXT_TOKEN = "server-NEXTTOKENVALUE1234567890";
const SERVER_REFRESH = "server-REFRESHTOKENVALUE1234567890";
const APP_ID = "company-application-id-1234567890";

const basic = (user: string, token: string) => `Basic ${Buffer.from(`${user}:${token}`).toString("base64")}`;

let data: Awaited<ReturnType<typeof makeTempDataDir>>;
let remote: LocalGit | null = null;
let app: ReturnType<typeof makeApp>;
let logged: string[];

beforeEach(async () => {
  setSyncTestEnv();
  delete process.env.NERDGRAM_GIT_TOKEN;
  data = await makeTempDataDir();
  await resetSyncForTests();
  app = makeApp();
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.join(" ")));
  // Nothing in this file may reach GitHub.
  setGithubFetch(async (input) => {
    throw new Error(`unexpected request to ${String(input)}`);
  });
});

afterEach(async () => {
  await resetSyncForTests();
  vi.restoreAllMocks();
  await remote?.close();
  remote = null;
  clearSyncTestEnv();
  delete process.env.NERDGRAM_GIT_TOKEN;
  await data.cleanup();
});

const post = (url: string, body: object = {}) => request(app).post(url).set(json).send(body);
const status = async () => (await request(app).get("/api/sync/status").set("Host", HOST)).body;
const branchOid = (bare: string, branch: string) =>
  git.resolveRef({ fs: nodeFs, gitdir: bare, ref: `refs/heads/${branch}` }).catch(() => null);

async function filesOn(bare: string, branch: string): Promise<string[]> {
  const oid = await branchOid(bare, branch);
  return oid ? git.listFiles({ fs: nodeFs, gitdir: bare, ref: oid }) : [];
}

describe("sync with another Git server", () => {
  it("signs in with a user name and token, sends the library, and keeps the token private", async () => {
    remote = await startGitHttp({ accept: basic("casey", SERVER_TOKEN) });
    await save(app, "Core.mmd", mmd("one"));

    const wrong = await post("/api/sync/server", { url: remote.url, username: "casey", token: "not-the-right-token" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error).toMatch(/^127\.0\.0\.1:\d+ did not accept that user name and access token/);
    expect((await status()).provider).toBe("github");

    const signedIn = await post("/api/sync/server", { url: remote.url, username: "casey", token: SERVER_TOKEN });
    expect(signedIn.status, JSON.stringify(signedIn.body)).toBe(200);
    expect(signedIn.body).toMatchObject({ provider: "git", enabled: false, unfinished: true, tokenSource: "file", repo: { name: "remote", private: true } });
    expect(await filesOn(remote.bare, "main")).toEqual([]);

    const connected = await post("/api/sync/connect");
    expect(connected.status, JSON.stringify(connected.body)).toBe(200);
    expect(connected.body).toMatchObject({ enabled: true, unfinished: false, error: null, server: { branch: "main", signIn: "token", username: "casey" } });
    expect(await filesOn(remote.bare, "main")).toContain("Core.mmd");

    const meta = path.join(data.dir, ".meta");
    expect((await fs.stat(path.join(meta, "git-token"))).mode & 0o777).toBe(0o600);
    // An older release reads only these two, so it must find neither.
    await expect(fs.access(path.join(meta, "github-token"))).rejects.toThrow();
    await expect(fs.access(path.join(meta, "github-sync.json"))).rejects.toThrow();
    const shown = JSON.stringify([wrong.body, signedIn.body, connected.body, await status(), logged]);
    expect(shown).not.toContain(SERVER_TOKEN);
    expect(await fs.readFile(path.join(meta, "git-sync.json"), "utf8")).not.toContain(SERVER_TOKEN);
    expect(await treeText(path.join(data.dir, ".nerdgram-git"))).not.toContain(SERVER_TOKEN);
    expect(remote.requests.every((item) => !item.url.includes(SERVER_TOKEN))).toBe(true);

    const off = await post("/api/sync/disable", { confirm: true });
    expect(off.body).toMatchObject({ provider: "github", enabled: false, tokenSource: null, revokeUrl: "" });
    await expect(fs.access(path.join(meta, "git-token"))).rejects.toThrow();
  });

  it("never sends the GitHub token to another server", async () => {
    process.env.NERDGRAM_GITHUB_TOKEN = TOKEN;
    remote = await startGitHttp({ accept: basic("git", SERVER_TOKEN) });
    const missing = await post("/api/sync/server", { url: remote.url });
    expect(missing.status).toBe(400);
    expect((await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN })).status).toBe(200);
    expect((await post("/api/sync/connect")).status).toBe(200);
    expect(remote.requests.length).toBeGreaterThan(3);
    for (const item of remote.requests) {
      expect(Buffer.from(item.authorization.replace("Basic ", ""), "base64").toString()).not.toContain(TOKEN);
    }
    expect((await post("/api/sync/device/start")).status).toBe(409);
  });

  it("reads NERDGRAM_GIT_TOKEN without writing it to disk", async () => {
    process.env.NERDGRAM_GIT_TOKEN = SERVER_TOKEN;
    remote = await startGitHttp({ accept: basic("git", SERVER_TOKEN) });
    expect((await post("/api/sync/server", { url: remote.url })).body.tokenSource).toBe("env");
    expect((await post("/api/sync/connect")).body.enabled).toBe(true);
    expect(await treeText(path.join(data.dir, ".meta"))).not.toContain(SERVER_TOKEN);
  });

  it("uses the default branch of the repository, asks first, then combines and pulls", async () => {
    remote = await startGitHttp();
    await seedBare(remote.url, "Theirs.mmd", mmd("theirs"));
    remote.setAccept(basic("git", SERVER_TOKEN));
    await runGit(["-C", remote.bare, "branch", "-m", "main", "trunk"]);
    await runGit(["-C", remote.bare, "symbolic-ref", "HEAD", "refs/heads/trunk"]);
    await save(app, "Mine.mmd", mmd("mine"));

    expect((await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN })).body.server.branch).toBe("trunk");
    const asked = await post("/api/sync/connect");
    expect(asked.status).toBe(409);
    expect(asked.body.code).toBe("repo_not_empty");
    const connected = await post("/api/sync/connect", { confirmNonEmpty: true });
    expect(connected.body).toMatchObject({ enabled: true, error: null });
    expect(await filesOn(remote.bare, "trunk")).toEqual(expect.arrayContaining(["Mine.mmd", "Theirs.mmd"]));
    expect(await branchOid(remote.bare, "main")).toBeNull();
    expect(await fs.readFile(path.join(data.dir, "Theirs.mmd"), "utf8")).toBe(mmd("theirs"));

    // The mirror is a cache. A new one still uses the right branch.
    await fs.rm(path.join(data.dir, ".nerdgram-git"), { recursive: true, force: true });
    await save(app, "Later.mmd", mmd("later"));
    await post("/api/sync/pull");
    expect((await post("/api/sync/now")).body.error).toBeNull();
    expect(await filesOn(remote.bare, "trunk")).toContain("Later.mmd");
    expect(await branchOid(remote.bare, "main")).toBeNull();
  });

  it("keeps syncing when the server's default branch does not exist", async () => {
    remote = await startGitHttp();
    await runGit(["-C", remote.bare, "symbolic-ref", "HEAD", "refs/heads/master"]);
    await save(app, "Core.mmd", mmd("one"));
    expect((await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN })).body.server.branch).toBe("main");
    expect((await post("/api/sync/connect")).body).toMatchObject({ enabled: true, error: null });

    await save(app, "Core.mmd", mmd("two"));
    expect((await post("/api/sync/now")).body.error).toBeNull();
    // The clone in this helper needs a HEAD.
    await runGit(["-C", remote.bare, "symbolic-ref", "HEAD", "refs/heads/main"]);
    await commitManyOnRemote(remote.url, { "Theirs.mmd": mmd("theirs") });
    await runGit(["-C", remote.bare, "symbolic-ref", "HEAD", "refs/heads/master"]);
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    expect(await fs.readFile(path.join(data.dir, "Theirs.mmd"), "utf8")).toBe(mmd("theirs"));
  });

  it("adds a HEAD line only to a ref list that has refs and no HEAD", () => {
    const oid = "a".repeat(40);
    const packet = (line: string) => (line.length + 4).toString(16).padStart(4, "0") + line;
    const start = `${packet("# service=git-upload-pack\n")}0000`;
    const main = packet(`${oid} refs/heads/main\0side-band-64k\n`);
    expect(withHeadLine(Buffer.from(`${start}${main}0000`)).toString()).toBe(`${start}${main}${packet(`${oid} HEAD\n`)}0000`);
    for (const same of [`${start}${packet(`${oid} HEAD\0x\n`)}${packet(`${oid} refs/heads/main\n`)}0000`, `${start}0000`, "<html>"]) {
      expect(withHeadLine(Buffer.from(same)).toString()).toBe(same);
    }
  });

  it("starts a new branch when asked, and names the server in a conflict", async () => {
    remote = await startGitHttp({});
    await seedBare(remote.url, "Theirs.mmd", mmd("theirs"));
    await save(app, "Core.mmd", mmd("one"));
    const signedIn = await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN, branch: "team/diagrams" });
    // This server answers without a sign-in, so anyone who reaches it can read the copy.
    expect(signedIn.body.repo.private).toBe(false);
    expect((await post("/api/sync/connect")).body.enabled).toBe(true);
    expect(await filesOn(remote.bare, "team/diagrams")).toContain("Core.mmd");
    expect(await filesOn(remote.bare, "main")).toEqual(["Theirs.mmd"]);

    await runGit(["-C", remote.bare, "branch", "-f", "main", "team/diagrams"]);
    await commitManyOnRemote(remote.url, { "Core.mmd": mmd("server") });
    await runGit(["-C", remote.bare, "branch", "-f", "team/diagrams", "main"]);
    await save(app, "Core.mmd", mmd("local"));
    const pulled = await post("/api/sync/pull");
    expect(pulled.body.conflicts).toHaveLength(1);
    expect(pulled.body.error.message).toContain("127.0.0.1");
    expect(pulled.body.error.message).not.toContain("GitHub");
    const both = await post("/api/sync/resolve", { choices: [{ path: "Core.mmd", choice: "both" }] });
    expect(both.body.conflicts).toEqual([]);
    expect(await fs.readFile(path.join(data.dir, "Core (from server).mmd"), "utf8")).toBe(mmd("server"));
  });

  it("refuses an address that would leak a token or is not a repository", async () => {
    const bad = async (body: object) => (await post("/api/sync/server", { token: SERVER_TOKEN, ...body })).body;
    expect((await bad({ url: "http://git.example.com/team/repo.git" })).code).toBe("insecure_http");
    expect((await bad({ url: "https://user:secret-value@git.example.com/team/repo.git" })).error).toMatch(/must not contain/);
    expect((await bad({ url: "git@git.example.com:team/repo.git" })).error).toMatch(/HTTPS/);
    expect((await bad({ url: "file:///etc" })).code).toBe("invalid");
    expect((await bad({ url: "https://git.example.com" })).code).toBe("invalid");
    const started = performance.now();
    expect((await bad({ url: `${"/".repeat(90_000)}x` })).code).toBe("invalid");
    expect(performance.now() - started).toBeLessThan(1000);
    expect((await bad({ url: "https://git.example.com/a.git", branch: "../x" })).error).toMatch(/branch/);
    expect((await bad({ url: "https://git.example.com/a.git", username: "a:b" })).error).toMatch(/user name/);
    expect((await bad({ url: "https://git.example.com/a.git", signIn: "ldap" })).code).toBe("invalid");

    const page = http.createServer((_req, res) => res.end("<html>Sign in</html>"));
    await new Promise<void>((resolve) => page.listen(0, "127.0.0.1", resolve));
    const port = (page.address() as { port: number }).port;
    expect((await bad({ url: `http://127.0.0.1:${port}/team/repo` })).code).toBe("not_git");
    await new Promise((resolve) => page.close(resolve));
  });

  it("follows a redirect on the same server, and never carries the token to another one", async () => {
    remote = await startGitHttp({ accept: basic("git", SERVER_TOKEN) });
    const seen: string[] = [];
    let target = remote.url;
    const front = http.createServer((req, res) => {
      seen.push(String(req.headers.authorization ?? ""));
      res.writeHead(301, { Location: `${target}${(req.url ?? "").replace("/old.git", "")}` });
      res.end();
    });
    await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
    const port = (front.address() as { port: number }).port;
    const before = remote.requests.length;
    const answer = await post("/api/sync/server", { url: `http://127.0.0.1:${port}/old.git`, token: SERVER_TOKEN });
    await new Promise((resolve) => front.close(resolve));
    expect(answer.status).toBe(400);
    expect(answer.body.error).toMatch(/Use that address instead/);
    expect(remote.requests.slice(before).every((item) => item.authorization === "")).toBe(true);
    target = "";

    // The same server, without `.git`, the way GitLab answers.
    const short = await post("/api/sync/server", { url: remote.url.replace("/remote.git", "/moved"), token: SERVER_TOKEN });
    expect(short.body.server.url).toBe(remote.url);
  });

  it("explains a push the server refuses", async () => {
    remote = await startGitHttp({ accept: basic("git", SERVER_TOKEN) });
    await fs.writeFile(path.join(remote.bare, "hooks", "pre-receive"), "#!/bin/sh\necho protected >&2\nexit 1\n", { mode: 0o755 });
    await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN });
    const refused = await post("/api/sync/connect");
    expect(refused.body.code).toBe("push_rejected");
    expect(refused.body.error).toMatch(/may be protected/);
    expect((await status()).enabled).toBe(false);
  });

  for (const kind of ["gitlab", "github-enterprise"] as const) {
    it(`signs in through ${kind} and refreshes on the same server`, async () => {
      const user = kind === "gitlab" ? "oauth2" : "x-access-token";
      remote = await startGitHttp({ accept: basic(user, SERVER_TOKEN) });
      const origin = new URL(remote.url).origin;
      const forms: { url: string; body: URLSearchParams }[] = [];
      process.env.NERDGRAM_GITHUB_CLIENT_SECRET = "github-only-secret-value";
      setGithubFetch(async (input, init) => {
        const url = String(input);
        const body = new URLSearchParams(String(init?.body));
        forms.push({ url, body });
        if (url === `${origin}${kind === "gitlab" ? "/oauth/authorize_device" : "/login/device/code"}`) {
          return jsonResponse(200, { device_code: "company-device-code-1", user_code: "WXYZ-1", verification_uri: "javascript:alert(1)", expires_in: 300, interval: 0 });
        }
        expect(url).toBe(`${origin}${kind === "gitlab" ? "/oauth/token" : "/login/oauth/access_token"}`);
        if (body.get("grant_type") === "refresh_token") {
          return jsonResponse(200, { access_token: NEXT_TOKEN, refresh_token: `${SERVER_REFRESH}2`, expires_in: 7200 });
        }
        if (forms.length < 3) return jsonResponse(kind === "gitlab" ? 400 : 200, { error: "authorization_pending" });
        return jsonResponse(200, { access_token: SERVER_TOKEN, refresh_token: SERVER_REFRESH, expires_in: 7200 });
      });

      const started = await post("/api/sync/server", { url: remote.url, signIn: kind, clientId: APP_ID });
      expect(started.status, JSON.stringify(started.body)).toBe(200);
      expect(started.body.device.userCode).toBe("WXYZ-1");
      expect(started.body.device.verificationUri.startsWith(`${origin}/`)).toBe(true);
      expect(started.body.place).toBe(new URL(remote.url).host);
      await waitFor(async () => (await status()).tokenSource === "file");
      expect((await post("/api/sync/connect")).body).toMatchObject({ enabled: true, server: { signIn: kind } });
      expect(forms[0]?.body.get("scope")).toBe(kind === "gitlab" ? "write_repository" : "repo");

      remote.setAccept(basic(user, NEXT_TOKEN));
      await save(app, "After.mmd", mmd("after"));
      expect((await post("/api/sync/now")).body.error).toBeNull();
      expect(await filesOn(remote.bare, "main")).toContain("After.mmd");
      const refresh = forms.at(-1)?.body;
      expect(refresh?.get("refresh_token")).toBe(SERVER_REFRESH);
      expect(refresh?.get("client_id")).toBe(APP_ID);
      expect(refresh?.has("client_secret")).toBe(false);
    });
  }

  it("says when a server has no company sign-in, and does not follow it elsewhere", async () => {
    remote = await startGitHttp({});
    setGithubFetch(async () => new Response("<html>", { status: 404 }));
    const none = await post("/api/sync/server", { url: remote.url, signIn: "gitlab", clientId: APP_ID });
    expect(none.body.code).toBe("device_flow_disabled");
    expect(none.body.error).toMatch(/access token instead/);
    setGithubFetch(async (_input, init) => {
      expect(init?.redirect).toBe("manual");
      return new Response("", { status: 307, headers: { Location: "https://elsewhere.example.com" } });
    });
    expect((await post("/api/sync/server", { url: remote.url, signIn: "gitlab", clientId: APP_ID })).body.error).toMatch(/another address/);
  });

  it("explains a certificate NerdGram does not trust", async () => {
    remote = await startGitHttp({});
    setGithubFetch(async () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error("self-signed"), { code: "SELF_SIGNED_CERT_IN_CHAIN" }) });
    });
    const answer = await post("/api/sync/server", { url: remote.url, signIn: "gitlab", clientId: APP_ID });
    expect(answer.body.code).toBe("tls");
    expect(answer.body.error).toContain("Settings, Servers NerdGram trusts");
  });

  it("takes a sign-in only from this machine, and leaves a GitHub connection alone", async () => {
    remote = await startGitHttp({});
    const listener = app.listen(0, "0.0.0.0");
    await new Promise((resolve) => listener.once("listening", resolve));
    const port = (listener.address() as { port: number }).port;
    const far = await postLan(lanAddress(), port, "/api/sync/server", JSON.stringify({ url: remote.url, token: SERVER_TOKEN }));
    expect(far).toMatchObject({ status: 403, json: { code: "local_only" } });
    // The repository answers without a sign-in, so another machine cannot start copying to it.
    await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN });
    expect((await postLan(lanAddress(), port, "/api/sync/connect", "{}")).json.code).toBe("local_only");
    await new Promise((resolve) => listener.close(resolve));
    await post("/api/sync/disable", { confirm: true });

    process.env.NERDGRAM_GITHUB_TOKEN = TOKEN;
    installGithub(remote.url);
    expect((await post("/api/sync/connect")).body).toMatchObject({ enabled: true, provider: "github", place: "GitHub" });
    expect((await post("/api/sync/server", { url: remote.url, token: SERVER_TOKEN })).status).toBe(409);
  });

  it("connects from the command line without the token in the arguments", async () => {
    remote = await startGitHttp({ accept: basic("casey", SERVER_TOKEN) });
    const listener = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => listener.once("listening", resolve));
    const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
    const out: string[] = [];
    const io = { stdout: (text: string) => void out.push(text), stderr: (text: string) => void out.push(text), env: {}, stdin: `${SERVER_TOKEN}\n` };
    expect(await runCli(["sync", "server", remote.url, "--username", "casey", "--url", base], io), out.join("")).toBe(0);
    expect(await runCli(["sync", "connect", "--url", base], io), out.join("")).toBe(0);
    expect(await runCli(["sync", "status", "--url", base], io)).toBe(0);
    expect(out.join("")).toContain("Branch: main");
    expect(out.join("")).not.toContain(SERVER_TOKEN);
    expect(await runCli(["sync", "server", remote.url, "--url", "http://192.0.2.1:8787"], io)).not.toBe(0);
    expect(out.join("")).toMatch(/on the computer that runs NerdGram/);
    await new Promise((resolve) => listener.close(resolve));
  });
});
