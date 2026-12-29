import fs from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { main as runCli } from "../src/cli.js";
import { remoteSyncConnectError } from "../src/security.js";
import { resetSyncForTests, setGithubFetch } from "../src/sync/engine.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import {
  HOST,
  blobAt,
  clearSyncTestEnv,
  commitManyOnRemote,
  headOf,
  json,
  jsonResponse,
  lanAddress,
  makeApp,
  mmd,
  nodeFs,
  postLan,
  setSyncTestEnv,
  startGitHttp,
  type LocalGit,
} from "./syncHelpers.js";

const ACCOUNTS: Record<string, { login: string; id: number }> = {
  ghp_CASEYTOKENVALUE1234567890: { login: "casey", id: 101 },
  ghp_RILEYTOKENVALUE1234567890: { login: "riley", id: 202 },
};
const [CASEY, RILEY] = Object.keys(ACCOUNTS);

type Repo = { private?: boolean; archived?: boolean; push?: boolean };

/** Several people, and who wrote what, in one repository. */
describe("Git sync for a team", () => {
  let remote: LocalGit;
  let folders: Awaited<ReturnType<typeof makeTempDataDir>>[] = [];
  let calls: { method: string; url: string }[] = [];
  let userStatus = 200;
  const app = makeApp();
  const logs = captureConsole();

  afterAll(() => logs.restore());

  beforeEach(async () => {
    setSyncTestEnv();
    remote = await startGitHttp();
    folders = [];
    calls = [];
    known = null;
    userStatus = 200;
  });

  afterEach(async () => {
    await resetSyncForTests();
    await remote.close();
    for (const folder of folders.reverse()) await folder.cleanup();
    clearSyncTestEnv();
  });

  /** A GitHub that knows one organization repository, and who is asking. */
  let known: Repo | null = null;
  function github(repo: Repo | null) {
    known = repo;
    setGithubFetch(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ method, url });
      const account = ACCOUNTS[(new Headers(init?.headers).get("authorization") ?? "").replace("Bearer ", "")];
      if (url.endsWith("/user")) return userStatus === 200 ? jsonResponse(200, account) : jsonResponse(userStatus, {});
      if (repo && /\/repos\/acme\/network\/commits/i.test(url)) {
        return (await headOf(remote.bare)) ? jsonResponse(200, [{}]) : jsonResponse(409, {});
      }
      if (repo && /\/repos\/acme\/network$/i.test(url)) {
        return jsonResponse(200, {
          name: "network",
          private: repo.private ?? true,
          archived: repo.archived ?? false,
          html_url: "https://github.com/acme/network",
          clone_url: remote.url,
          owner: { login: "acme" },
          permissions: { pull: true, push: repo.push ?? true },
        });
      }
      return jsonResponse(404, {});
    });
  }

  /** Start NerdGram for one person, in a folder of their own or one from before. */
  async function as(token: string, dir?: string): Promise<string> {
    await resetSyncForTests();
    github(known);
    if (dir) process.env.NERDGRAM_DATA_DIR = dir;
    else {
      folders.push(await makeTempDataDir());
      dir = folders.at(-1)!.dir;
    }
    process.env.NERDGRAM_GITHUB_TOKEN = token;
    return dir;
  }

  const post = (url: string, body: object = {}) => request(app).post(url).set(json).send(body);
  const status = async () => (await request(app).get("/api/sync/status").set("Host", HOST)).body;
  const write = (dir: string, file: string, word: string) => fs.writeFile(path.join(dir, file), mmd(word));
  const read = (dir: string, file: string) => fs.readFile(path.join(dir, file), "utf8").catch(() => null);
  const log = async () =>
    (await git.log({ fs: nodeFs, gitdir: remote.bare, ref: "main" })).map(({ commit }) => ({
      message: commit.message.trim(),
      author: `${commit.author.name} <${commit.author.email}>`,
      committer: `${commit.committer.name} <${commit.committer.email}>`,
      parents: commit.parent.length,
    }));

  const CASEY_AUTHOR = "casey <101+casey@users.noreply.github.com>";
  const RILEY_AUTHOR = "riley <202+riley@users.noreply.github.com>";

  it("lets two accounts share one organization repository, each under their own name", async () => {
    github({});
    const casey = await as(CASEY);
    await write(casey, "Core.mmd", "from casey");
    const first = await post("/api/sync/connect", { name: "acme/network" });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ enabled: true, error: null, repo: { owner: "acme", name: "network" } });
    expect(first.body.commitAuthor).toEqual({ name: "casey", email: "101+casey@users.noreply.github.com" });

    const riley = await as(RILEY);
    await write(riley, "Edge.mmd", "from riley");
    expect((await post("/api/sync/connect", { name: "acme/network" })).body.code).toBe("repo_not_empty");
    const second = await post("/api/sync/connect", { name: "Acme/network", confirmNonEmpty: true });
    expect(second.body).toMatchObject({ enabled: true, error: null });
    expect(await read(riley, "Core.mmd")).toBe(mmd("from casey"));

    await as(CASEY, casey);
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    expect(await read(casey, "Edge.mmd")).toBe(mmd("from riley"));
    await write(casey, "Core.mmd", "casey again");
    expect((await post("/api/sync/now")).body.error).toBeNull();

    await as(RILEY, riley);
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    expect(await read(riley, "Core.mmd")).toBe(mmd("casey again"));

    const commits = await log();
    expect(commits.every((item) => item.author === item.committer)).toBe(true);
    expect(commits.find((item) => item.parents === 2)?.author).toBe(RILEY_AUTHOR);
    expect(commits.filter((item) => item.message.startsWith("Initial import")).map((item) => item.author).sort()).toEqual([CASEY_AUTHOR, RILEY_AUTHOR]);
    expect(commits[0].author).toBe(CASEY_AUTHOR);
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("creates nothing and copies nothing when the named repository cannot be used", async () => {
    const dir = await as(CASEY);
    await write(dir, "Core.mmd", "mine");
    const attempt = async (repo: Repo | null, body: object = {}) => {
      github(repo);
      return (await post("/api/sync/connect", { name: "acme/network", ...body })).body;
    };
    expect(await attempt(null)).toMatchObject({ code: "repo_missing", error: expect.stringMatching(/acme\/network does not exist on GitHub, or casey cannot see it/) });
    expect(await attempt({ push: false })).toMatchObject({ code: "push_rejected", error: expect.stringContaining("casey can read acme/network but cannot push") });
    expect(await attempt({ archived: true })).toMatchObject({ code: "push_rejected", error: expect.stringContaining("archived") });
    expect(await attempt({ private: false })).toMatchObject({ code: "repo_public" });
    for (const name of ["acme/", "/network", "acme/net/work", "../network", "acme/..", "-x/network"]) {
      expect((await post("/api/sync/connect", { name })).status, name).toBe(400);
    }
    expect((await status()).enabled).toBe(false);
    expect(calls.some((call) => call.method !== "GET")).toBe(false);
    expect(remote.requests).toEqual([]);
    await expect(fs.access(path.join(dir, ".nerdgram-git"))).rejects.toThrow();
    expect(await attempt({ private: false }, { private: false })).toMatchObject({ enabled: true, repo: { private: false } });
  });

  it("does not let another machine move sync to the same name under another owner", async () => {
    const check = (requestedOwner: string | null, requestedName: string, configuredOwner: string | null = "acme") =>
      remoteSyncConnectError({ local: false, configuredOwner, configuredRepo: "network", requestedOwner, requestedName, requestedPrivate: true });
    expect(check("ACME", "Network")).toBeNull();
    expect(check("mallory", "network")).toContain("can only reconnect acme/network");
    expect(check(null, "network")).toContain("acme/network");
    expect(check("casey", "network", null)).toBeNull();

    await as(CASEY);
    github({ private: false });
    const listener = app.listen(0, "0.0.0.0");
    await new Promise((resolve) => listener.once("listening", resolve));
    const port = (listener.address() as { port: number }).port;
    const far = (body: object, url = "/api/sync/connect") => postLan(lanAddress(), port, url, JSON.stringify(body));
    try {
      // The first repository from another machine has to be private.
      expect(await far({ name: "acme/network" })).toMatchObject({ status: 403, json: { code: "local_only" } });
      github({});
      expect((await far({ name: "acme/network" })).status).toBe(200);
      // With no owner this is casey/network, not the one that is set.
      expect(await far({ name: "network" })).toMatchObject({ status: 403, json: { code: "local_only" } });
      expect(await far({ name: "mallory/network" })).toMatchObject({ status: 403, json: { code: "local_only" } });
      expect(await far({ name: "x" }, "/api/sync/author")).toMatchObject({ status: 403, json: { code: "local_only" } });
      expect((await far({ name: "acme/network", confirmNonEmpty: true })).status).toBe(200);
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }
  });

  it("names the account on a connection from an older release, and syncs when GitHub will not say", async () => {
    github({});
    const dir = await as(CASEY);
    await write(dir, "Core.mmd", "one");
    await post("/api/sync/connect", { name: "acme/network" });
    const file = path.join(dir, ".meta", "github-sync.json");
    const older = JSON.parse(await fs.readFile(file, "utf8"));
    delete older.accountId;
    await fs.writeFile(file, JSON.stringify(older));

    await as(CASEY, dir);
    userStatus = 403;
    await write(dir, "Core.mmd", "two");
    expect((await post("/api/sync/now")).body.error).toBeNull();
    expect(await blobAt(remote.bare, "Core.mmd")).toBe(mmd("two"));
    expect((await log())[0].author).toBe("casey <nerdgram@localhost>");

    const before = await log();
    await as(CASEY, dir);
    userStatus = 200;
    await write(dir, "Core.mmd", "three");
    expect((await post("/api/sync/now")).body.commitAuthor.email).toBe("101+casey@users.noreply.github.com");
    const after = await log();
    expect(after[0].author).toBe(CASEY_AUTHOR);
    expect(after.slice(1)).toEqual(before);
  });

  it("uses the name and email a person enters for another Git server", async () => {
    const dir = await as(CASEY);
    delete process.env.NERDGRAM_GITHUB_TOKEN;
    expect((await post("/api/sync/author", { name: "Casey" })).status).toBe(409);
    await write(dir, "Core.mmd", "one");
    const listener = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => listener.once("listening", resolve));
    const url = ["--url", `http://127.0.0.1:${(listener.address() as { port: number }).port}`];
    const out: string[] = [];
    const io = { stdout: (text: string) => void out.push(text), stderr: (text: string) => void out.push(text), env: {}, stdin: "server-token-value\n" };
    const cli = (...args: string[]) => runCli(["sync", ...args, ...url], io);
    try {
      expect(await cli("server", remote.url), out.join("")).toBe(0);
      expect(await cli("connect"), out.join("")).toBe(0);
      expect((await log())[0].author).toBe("NerdGram1337 <nerdgram@localhost>");

      expect(await cli("author", "--commit-name", "Casey Lee", "--commit-email", "casey@example.com")).toBe(0);
      expect(out.join("")).toContain("Commits as: Casey Lee <casey@example.com>");
      await write(dir, "Core.mmd", "two");
      await commitManyOnRemote(remote.url, { "Edge.mmd": mmd("remote") });
      expect(await cli("pull"), out.join("")).toBe(0);
      const merge = (await log())[0];
      expect(merge).toMatchObject({ parents: 2, author: "Casey Lee <casey@example.com>", committer: "Casey Lee <casey@example.com>" });

      for (const bad of [{ name: "a <b>" }, { name: "a\nb" }, { email: "casey" }, { email: "a b@example.com" }, { name: "ghp_abcdef" }, { name: 5 }]) {
        expect((await post("/api/sync/author", bad)).status, JSON.stringify(bad)).toBe(400);
      }
      expect((await post("/api/sync/author", { email: "" })).body.commitAuthor).toEqual({ name: "Casey Lee", email: "nerdgram@localhost" });
      expect(await cli("author")).not.toBe(0);
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }
  });
});
