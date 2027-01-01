import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { bootBackgroundTasks } from "../src/boot.js";
import { closeServers, startServer } from "../src/listen.js";
import { REPO_ROOT } from "../src/paths.js";
import { assertCommand, setCommandRunner, type CommandRequest, type CommandResult } from "../src/updates/commands.js";
import { dockerGuideForTag } from "../src/updates/dockerGuide.js";
import { applyGitUpdate } from "../src/updates/gitApply.js";
import { detectInstallKind } from "../src/updates/installKind.js";
import { compareSemver, parseSemver, relationToRelease, showReleaseNotice } from "../src/updates/semver.js";
import {
  getUpdateJob,
  getUpdateStatus,
  manualCheck,
  resetUpdatesForTests,
  runAutomaticCheck,
  saveUpdateSettings,
  setUpdateClock,
  setUpdateFetch,
  setUpdateVersion,
  skipCurrentRelease,
  startUpdateChecker,
  stopUpdateChecker,
} from "../src/updates/service.js";
import { loadUpdateFile, updatesPath } from "../src/updates/state.js";
import { readGitHead } from "../src/updates/versionInfo.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const LATEST = "https://api.github.com/repos/NetworkNerd1337/NerdGram1337/releases/latest";
const NOTES = "Fixed the map.\n\nNOTES_PWN_<script>alert(1)</script> $(rm -rf /)";

type Call = { command: string; args: readonly string[]; cwd: string };

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

function releaseBody(tag: string, body = "Notes", extra: Record<string, unknown> = {}) {
  return {
    tag_name: tag,
    name: tag.replace(/^v/, ""),
    body,
    html_url: `https://github.com/NetworkNerd1337/NerdGram1337/releases/tag/${tag}`,
    published_at: "2026-11-01T00:00:00Z",
    draft: false,
    prerelease: tag.includes("-"),
    ...extra,
  };
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(status === 304 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", etag: '"rel"', ...headers },
  });
}

function mockFetch(handler: (url: string, init: RequestInit | undefined, headers: Headers) => Response | Promise<Response>) {
  const calls: { url: string; authorization: string | null; etag: string | null }[] = [];
  setUpdateFetch(async (input, init) => {
    const headers = new Headers(init?.headers);
    const url = String(input);
    calls.push({
      url,
      authorization: headers.get("authorization"),
      etag: headers.get("if-none-match"),
    });
    return handler(url, init, headers);
  });
  return calls;
}

function scripted(behavior: (call: Call) => CommandResult | Promise<CommandResult>) {
  const calls: Call[] = [];
  setCommandRunner(async (request: CommandRequest) => {
    const call = { command: request.command, args: request.args, cwd: request.cwd };
    calls.push(call);
    return behavior(call);
  });
  return calls;
}

function happy(call: Call, options: { status?: string; remote?: string; branch?: string; ancestor?: boolean; failNpm?: string } = {}): CommandResult {
  const args = call.args.join(" ");
  if (args === "remote get-url origin") {
    return { code: 0, stdout: `${options.remote ?? "https://github.com/NetworkNerd1337/NerdGram1337.git"}\n`, stderr: "" };
  }
  if (args === "status --porcelain=v1") return { code: 0, stdout: options.status ?? "", stderr: "" };
  if (args === "rev-parse --abbrev-ref HEAD") return { code: 0, stdout: `${options.branch ?? "main"}\n`, stderr: "" };
  if (args === "rev-parse HEAD") return { code: 0, stdout: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n", stderr: "" };
  if (args.startsWith("rev-parse --verify")) return { code: 0, stdout: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\n", stderr: "" };
  if (args.startsWith("merge-base")) return { code: options.ancestor === false ? 1 : 0, stdout: "", stderr: "" };
  if (options.failNpm && call.command.startsWith("npm") && args === options.failNpm) {
    return { code: 1, stdout: "", stderr: "build exploded" };
  }
  return { code: 0, stdout: "", stderr: "" };
}

async function waitJob() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const current = getUpdateJob();
    if (current && !current.running) return current;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("update job did not finish");
}

describe("semver", () => {
  it("compares stable versions and ignores prereleases unless asked", () => {
    expect(relationToRelease("1.0.0", "v1.2.0", false)).toBe("newer");
    expect(relationToRelease("1.2.0", "v1.2.0", false)).toBe("same");
    expect(relationToRelease("1.3.0", "v1.2.0", false)).toBe("ahead");
    expect(relationToRelease("1.0.0", "v1.2.0-beta.1", false)).toBe("incomparable");
    expect(relationToRelease("1.0.0", "v1.2.0-beta.1", true)).toBe("newer");
    expect(relationToRelease("1.2.0-beta.1", "v1.2.0", false)).toBe("newer");
    expect(relationToRelease("not-a-version", "v1.2.0", false)).toBe("incomparable");
    expect(relationToRelease("1.0.0", "v1.2.0;touch", false)).toBe("incomparable");
    const beta = parseSemver("1.0.0-beta.2");
    const beta1 = parseSemver("1.0.0-beta.10");
    expect(beta && beta1 && compareSemver(beta, beta1)).toBe(-1);
    const installed = parseSemver("2.7.19");
    const horizon = parseSemver("3.0.0");
    const next = parseSemver("3.0.1");
    expect(installed && horizon && compareSemver(installed, horizon)).toBe(-1);
    expect(horizon && next && compareSemver(horizon, next)).toBe(-1);
    expect(relationToRelease("2.7.19", "v3.0.0", false)).toBe("newer");
    expect(relationToRelease("3.0.0", "v3.0.1", false)).toBe("newer");
    expect(relationToRelease("3.0.0", "v3.0.0", false)).toBe("same");
    expect(relationToRelease("3.0.0", "v2.7.19", false)).toBe("ahead");
  });
});

describe("side pane release notice", () => {
  it("shows only when the running version is strictly older than the latest release", () => {
    expect(showReleaseNotice("2.1.25", "v2.1.26")).toBe(true);
    expect(showReleaseNotice("2.1.26", "v2.1.26")).toBe(false);
    expect(showReleaseNotice("2.1.27", "v2.1.26")).toBe(false);
    expect(showReleaseNotice("2.1.27-rc.1", "v2.1.26")).toBe(false);
    expect(showReleaseNotice("2.1.26-beta.1", "v2.1.26")).toBe(true);
    expect(showReleaseNotice("2.1.25", "v2.1.27-beta.1")).toBe(false);
    expect(showReleaseNotice("2.1.25", "v2.1.27-beta.1", true)).toBe(true);
    expect(showReleaseNotice("2.1.25", null)).toBe(false);
    expect(showReleaseNotice("not-a-version", "v2.1.26")).toBe(false);
    expect(showReleaseNotice("2.7.19", "v3.0.0")).toBe(true);
    expect(showReleaseNotice("3.0.0", "v3.0.0")).toBe(false);
    expect(showReleaseNotice("3.0.0", "v2.7.19")).toBe(false);
  });
});

describe("install kind", () => {
  it("uses NERDGRAM_INSTALL, the app .git, and not the sync mirror", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-kind-"));
    const data = path.join(root, "data");
    await fs.mkdir(path.join(data, ".nerdgram-git"), { recursive: true });
    await fs.writeFile(path.join(root, "package.json"), '{"version":"1.0.0"}\n');
    const missing = path.join(root, "no-dockerenv");
    expect(detectInstallKind({ repoRoot: root, env: {}, dockerenvPath: missing, containerenvPath: missing })).toBe("zip");
    await fs.writeFile(path.join(root, ".git"), "gitdir: ../real.git\n");
    expect(detectInstallKind({ repoRoot: root, env: {}, dockerenvPath: missing, containerenvPath: missing })).toBe("git");
    expect(
      detectInstallKind({
        repoRoot: root,
        env: { NERDGRAM_INSTALL: "docker" },
        dockerenvPath: missing,
        containerenvPath: missing,
      }),
    ).toBe("docker");
    const marker = path.join(root, "dockerenv");
    await fs.writeFile(marker, "");
    expect(detectInstallKind({ repoRoot: root, env: {}, dockerenvPath: marker, containerenvPath: missing })).toBe("docker");
    expect(detectInstallKind({ repoRoot: root, env: { NERDGRAM_INSTALL: "zip" }, dockerenvPath: marker, containerenvPath: missing })).toBe("zip");
    expect(detectInstallKind({ repoRoot: root, env: { NERDGRAM_INSTALL: "flatpak" }, dockerenvPath: missing, containerenvPath: missing })).toBe("unknown");
    expect(detectInstallKind({ repoRoot: data, env: { NERDGRAM_INSTALL: "git" }, dockerenvPath: missing, containerenvPath: missing })).toBe("unknown");
    await fs.rm(root, { recursive: true, force: true });
  });

  it("reads a commit from the app git dir and ignores a mirror", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-git-"));
    const sha = "abc1234abc1234abc1234abc1234abc1234abc12";
    await fs.mkdir(path.join(root, ".git", "refs", "heads"), { recursive: true });
    await fs.writeFile(path.join(root, ".git", "HEAD"), "ref: refs/heads/main\n");
    await fs.writeFile(path.join(root, ".git", "refs", "heads", "main"), `${sha}\n`);
    await fs.mkdir(path.join(root, "data", ".nerdgram-git"), { recursive: true });
    await fs.writeFile(path.join(root, "data", ".nerdgram-git", "HEAD"), "ref: refs/heads/main\n");
    expect(readGitHead(root)).toBe(sha);
    expect(readGitHead(path.join(root, "data"))).toBeNull();
    await fs.rm(root, { recursive: true, force: true });
  });
});

describe("docker guide", () => {
  it("uses the release tag and refuses to embed notes or a bad tag", () => {
    const guide = dockerGuideForTag("v1.2.0");
    expect(guide).not.toBeNull();
    const text = JSON.stringify(guide);
    expect(text).toContain("docker pull ghcr.io/networknerd1337/nerdgram1337:v1.2.0");
    expect(text).toContain("docker stop nerdgram1337");
    expect(text).toContain("docker rm nerdgram1337");
    expect(text).toContain("127.0.0.1:8787:8787");
    expect(text).toContain("nerdgram-data:/data");
    expect(text).toContain("NERDGRAM_DATA_DIR=/data");
    expect(text).toContain("docker compose pull");
    expect(text).toContain("docker compose up -d");
    expect(text).toContain("/data");
    expect(text).not.toContain(NOTES);
    expect(dockerGuideForTag("v1.2.0;reboot")).toBeNull();
    expect(dockerGuideForTag("v1.2.0-beta.1")).toBeNull();
  });
});

describe("command allow-list", () => {
  it("rejects shell fragments, clean, and hard reset", () => {
    const cwd = REPO_ROOT;
    expect(() => assertCommand({ command: "git", args: ["clean", "-fd"], cwd, timeoutMs: 1 }, cwd)).toThrow(/Refusing/);
    expect(() => assertCommand({ command: "git", args: ["reset", "--hard", "a".repeat(40)], cwd, timeoutMs: 1 }, cwd)).toThrow(/Refusing/);
    expect(() =>
      assertCommand({ command: "git", args: ["fetch", "origin", "refs/tags/v1.2.0;touch:refs/tags/v1.2.0;touch"], cwd, timeoutMs: 1 }, cwd),
    ).toThrow(/Refusing/);
    expect(() => assertCommand({ command: "bash", args: ["-c", "rm"], cwd, timeoutMs: 1 }, cwd)).toThrow(/Refusing/);
    expect(() => assertCommand({ command: "git", args: ["status", "--porcelain=v1"], cwd: "/tmp", timeoutMs: 1 }, cwd)).toThrow(/outside/);
  });
});

describe("update check API", () => {
  let cleanup = async () => {};
  const restore: (() => void)[] = [];

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    resetUpdatesForTests();
  });

  afterEach(async () => {
    stopUpdateChecker();
    resetUpdatesForTests();
    while (restore.length > 0) restore.pop()?.();
    await cleanup();
  });

  function useEnv(name: string, value: string | undefined) {
    const previous = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    restore.push(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  it("reports the root version and install kind", async () => {
    useEnv("NERDGRAM_INSTALL", "zip");
    useEnv("NERDGRAM_COMMIT", "abc1234");
    const res = await request(app()).get("/api/version").set("Host", HOST);
    expect(res.status).toBe(200);
    expect(res.body.version).toBe("3.5.10");
    expect(res.body.codename).toBe("Lodestar");
    expect(res.body.commit).toBe("abc1234");
    expect(res.body.installKind).toBe("zip");
    const health = await request(app()).get("/api/health").set("Host", HOST);
    expect(health.body.version).toBe("3.5.10");
    expect(health.body.codename).toBe("Lodestar");
    expect(health.body.installKind).toBe("zip");
  });

  it("recovers an empty, invalid, or unreadable updates.json", async () => {
    useEnv("NERDGRAM_UPDATE_CHECK", "false");
    const cases: { contents: string; mode: number; reason: string }[] = [
      { contents: "", mode: 0o644, reason: "empty" },
      { contents: "{", mode: 0o644, reason: "invalid JSON" },
      { contents: "{}\n", mode: 0o000, reason: "unreadable" },
    ];
    for (const item of cases) {
      const file = updatesPath();
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, item.contents);
      await fs.chmod(file, item.mode);
      const warnings: string[] = [];
      const warn = console.warn;
      console.warn = (message?: unknown) => {
        warnings.push(String(message));
      };
      try {
        const res = await request(app()).get("/api/updates").set("Host", HOST);
        expect(res.status).toBe(200);
        expect(res.body.currentVersion).toBe("3.5.10");
        expect(res.body.codename).toBe("Lodestar");
      } finally {
        console.warn = warn;
        await fs.chmod(path.dirname(file), 0o755).catch(() => undefined);
      }
      expect(warnings.some((line) => line.includes("updates.json") && line.includes(item.reason))).toBe(true);
      const quarantine = path.join(path.dirname(file), "quarantine");
      const sets = await fs.readdir(quarantine);
      expect(sets.length).toBeGreaterThan(0);
      const report = JSON.parse(await fs.readFile(path.join(quarantine, sets[0], "report.json"), "utf8")) as { reason?: string; sha256?: string };
      expect(report.reason).toContain(item.reason);
      expect(report.file).toBe("updates.json");
      await fs.rm(path.dirname(file), { recursive: true, force: true });
    }
  });

  it("keeps the three package.json versions identical", async () => {
    const read = async (file: string) => JSON.parse(await fs.readFile(path.join(REPO_ROOT, file), "utf8")) as { version: string };
    const root = await read("package.json");
    const client = await read("client/package.json");
    const server = await read("server/package.json");
    const cli = await read("cli/package.json");
    expect(client.version).toBe(root.version);
    expect(server.version).toBe(root.version);
    expect(cli.version).toBe(root.version);
  });

  it("caches GitHub, honors ETag 304, and stays quiet when offline", async () => {
    useEnv("NERDGRAM_GITHUB_TOKEN", "ghp_should_not_be_sent");
    let status = 200;
    const calls = mockFetch(() => jsonResponse(status, releaseBody("v3.5.10", NOTES)));
    let clock = Date.parse("2026-11-13T00:00:00Z");
    setUpdateClock(() => clock);

    const first = await manualCheck();
    expect(first.updateAvailable).toBe(false);
    expect(first.latest?.version).toBe("3.5.10");
    expect(first.latest?.body).toContain("NOTES_PWN_");
    expect(first.latest?.htmlUrl.startsWith("https://github.com/NetworkNerd1337/NerdGram1337/releases/")).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(LATEST);
    expect(calls[0]?.authorization).toBeNull();

    clock += 60 * 60 * 1000;
    await runAutomaticCheck();
    expect(calls).toHaveLength(1);

    status = 304;
    clock += 25 * 60 * 60 * 1000;
    const again = await manualCheck();
    expect(again.latest?.version).toBe("3.5.10");
    expect(again.error).toBeNull();
    expect(calls).toHaveLength(2);
    expect(calls.at(-1)?.etag).toBe('"rel"');

    setUpdateFetch(async () => {
      throw new Error("offline");
    });
    clock += 25 * 60 * 60 * 1000;
    const quiet = await runAutomaticCheck();
    expect(quiet.error).toBeNull();
    expect(quiet.latest?.version).toBe("3.5.10");
    const manual = await manualCheck();
    expect(manual.error?.code).toBe("offline");
    expect(manual.error?.message).toMatch(/GitHub/);
  });

  it("treats no releases as up to date and ignores prereleases", async () => {
    mockFetch(() => jsonResponse(404, { message: "Not Found" }));
    const none = await manualCheck();
    expect(none.phase).toBe("no_release");
    expect(none.error).toBeNull();
    expect(none.updateAvailable).toBe(false);

    resetUpdatesForTests();
    mockFetch(() => jsonResponse(200, releaseBody("v9.0.0-beta.1")));
    const beta = await manualCheck();
    expect(beta.updateAvailable).toBe(false);
    expect(beta.phase).not.toBe("available");

    await saveUpdateSettings({ includePrerelease: true });
    mockFetch(() => jsonResponse(200, [releaseBody("v1.2.0"), releaseBody("v9.0.0-beta.1")]));
    const opted = await manualCheck();
    expect(opted.latest?.version).toBe("9.0.0-beta.1");
    expect(opted.canApply).toBe(false);
  });

  it("does not call GitHub when checks are disabled or automatic checks are off", async () => {
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v2.7.13")));
    useEnv("NERDGRAM_UPDATE_CHECK", "false");
    const disabled = await manualCheck();
    expect(disabled.enabled).toBe(false);
    expect(disabled.phase).toBe("disabled");
    expect(calls).toHaveLength(0);
    await runAutomaticCheck();
    expect(calls).toHaveLength(0);

    useEnv("NERDGRAM_UPDATE_CHECK", undefined);
    await saveUpdateSettings({ automatic: false });
    await runAutomaticCheck();
    expect(calls).toHaveLength(0);
    const manual = await manualCheck();
    expect(manual.updateAvailable).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("keeps a skipped release quiet until a newer tag", async () => {
    mockFetch(() => jsonResponse(200, releaseBody("v1.7.6")));
    await manualCheck();
    const skipped = await skipCurrentRelease();
    expect(skipped.skipped).toBe(true);
    expect(skipped.updateAvailable).toBe(false);
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.10")));
    const next = await manualCheck();
    expect(next.updateAvailable).toBe(false);
    expect(next.latest?.version).toBe("3.5.10");
  });

  it("rate limits are silent on the automatic check", async () => {
    mockFetch(() => jsonResponse(403, { message: "rate limit" }, { "x-ratelimit-remaining": "0" }));
    const auto = await runAutomaticCheck();
    expect(auto.error).toBeNull();
    expect(auto.updateAvailable).toBe(false);
    const manual = await manualCheck();
    expect(manual.error?.code).toBe("rate_limit");
    expect(manual.error?.message).toMatch(/rate limit/i);
  });

  it("classifies offline, TLS inspection, and rate limit, and still refuses other hosts", async () => {
    const tlsCodes = [
      "SELF_SIGNED_CERT_IN_CHAIN",
      "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
      "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      "CERT_HAS_EXPIRED",
      "DEPTH_ZERO_SELF_SIGNED_CERT",
    ];
    setUpdateFetch(async () => {
      throw Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("certificate verify failed"), { code: "SELF_SIGNED_CERT_IN_CHAIN" }),
      });
    });
    const quiet = await runAutomaticCheck();
    expect(quiet.error).toBeNull();

    for (const code of tlsCodes) {
      resetUpdatesForTests();
      setUpdateFetch(async () => {
        throw Object.assign(new TypeError("fetch failed"), {
          cause: Object.assign(new Error("certificate verify failed"), { code }),
        });
      });
      const manual = await manualCheck();
      expect(manual.error?.code).toBe("tls");
      expect(manual.error?.message).toMatch(/proxy or TLS inspection/i);
      expect(manual.error?.message).toContain("corporate TLS inspection guide");
      expect(manual.error?.message).toContain("docs/troubleshooting.md in the repo");
      expect(manual.error?.message).not.toContain("/docs/docs/");
      expect(manual.error?.message).not.toMatch(/NODE_TLS_REJECT_UNAUTHORIZED|rejectUnauthorized/i);
    }

    resetUpdatesForTests();
    setUpdateFetch(async () => {
      const cause = Object.assign(new Error("self signed"), { code: "SELF_SIGNED_CERT_IN_CHAIN" });
      throw Object.assign(new TypeError("fetch failed"), { cause: new AggregateError([cause], "fetch failed") });
    });
    const nested = await manualCheck();
    expect(nested.error?.code).toBe("tls");

    resetUpdatesForTests();
    setUpdateFetch(async () => {
      throw Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("getaddrinfo ENOTFOUND api.github.com"), { code: "ENOTFOUND" }),
      });
    });
    const offline = await manualCheck();
    expect(offline.error?.code).toBe("offline");
    expect(offline.error?.message).toBe("Could not reach GitHub.");

    resetUpdatesForTests();
    const blocked = mockFetch((url) => {
      if (url === LATEST) {
        return new Response(null, { status: 302, headers: { location: "https://evil.example/releases/latest" } });
      }
      return jsonResponse(200, releaseBody("v2.7.13"));
    });
    const refused = await manualCheck();
    expect(refused.error?.code).toBe("offline");
    expect(blocked.map((call) => call.url)).toEqual([LATEST]);

    resetUpdatesForTests();
    const plain = mockFetch((url) => {
      if (url === LATEST) {
        return new Response(null, {
          status: 302,
          headers: { location: "http://api.github.com/repos/NetworkNerd1337/NerdGram1337/releases/latest" },
        });
      }
      return jsonResponse(200, releaseBody("v2.7.13"));
    });
    const httpOnly = await manualCheck();
    expect(httpOnly.error?.code).toBe("offline");
    expect(plain.map((call) => call.url)).toEqual([LATEST]);

    resetUpdatesForTests();
    const followed = mockFetch((url) => {
      if (url === LATEST) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://api.github.com/repos/NetworkNerd1337/NerdGram1337/releases/latest?redirect=1" },
        });
      }
      return jsonResponse(200, releaseBody("v2.7.13"));
    });
    const allowed = await manualCheck();
    expect(allowed.error).toBeNull();
    expect(allowed.latest?.version).toBe("2.7.13");
    expect(followed.map((call) => call.url)).toEqual([
      LATEST,
      "https://api.github.com/repos/NetworkNerd1337/NerdGram1337/releases/latest?redirect=1",
    ]);

    resetUpdatesForTests();
    mockFetch(() => jsonResponse(429, { message: "rate limit" }));
    const limited = await manualCheck();
    expect(limited.error?.code).toBe("rate_limit");
  });

  it("rejects a bad host, origin, and content type on the update routes", async () => {
    const api = app();
    const foreign = await request(api).post("/api/updates/apply").set("Host", "evil.example").set("Content-Type", "application/json").send({});
    expect(foreign.status).toBe(403);

    const origin = await request(api)
      .post("/api/updates/apply")
      .set("Host", HOST)
      .set("Origin", "https://evil.example")
      .set("Content-Type", "application/json")
      .send({});
    expect(origin.status).toBe(403);

    const form = await request(api).post("/api/updates/check").set("Host", HOST).set("Content-Type", "text/plain").send("{}");
    expect(form.status).toBe(415);

    const missing = await request(api).post("/api/updates/apply").set("Host", HOST);
    expect(missing.status).toBe(415);

    const array = await request(api).post("/api/updates/settings").set("Host", HOST).set("Content-Type", "application/json").send([1]);
    expect(array.status).toBe(400);
  });

  it("refuses a dirty tree, the wrong remote, and a non-fast-forward, and fast-forwards when clean", async () => {
    useEnv("NERDGRAM_INSTALL", "git");
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.11", NOTES)));
    await manualCheck();

    const dirty = scripted((call) => happy(call, { status: " M README.md" }));
    let res = await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({ tag: "v1.2.0;rm -rf /" });
    expect(res.status).toBe(202);
    let job = await waitJob();
    expect(job.error?.code).toBe("dirty_tree");
    expect(dirty.map((call) => call.args[0])).not.toContain("fetch");
    expect(JSON.stringify(dirty)).not.toContain("NOTES_PWN_");
    expect(JSON.stringify(dirty)).not.toContain("rm -rf");

    const wrong = scripted((call) => happy(call, { remote: "git@github.com:other/repo.git" }));
    res = await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    expect(res.status).toBe(202);
    job = await waitJob();
    expect(job.error?.code).toBe("wrong_remote");
    expect(wrong.some((call) => call.args[0] === "fetch")).toBe(false);

    const behind = scripted((call) => happy(call, { ancestor: false }));
    await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    job = await waitJob();
    expect(job.error?.code).toBe("not_fast_forward");
    expect(behind.some((call) => call.args[0] === "merge" || call.args[0] === "reset" || call.args[0] === "clean")).toBe(false);

    const calls = scripted((call) => happy(call));
    await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    job = await waitJob();
    expect(job.error).toBeNull();
    expect(job.result?.restart.required).toBe(true);
    expect(job.result?.previousCommit).toBe("a".repeat(40));
    const rendered = calls.map((call) => `${call.command} ${call.args.join(" ")}`);
    expect(rendered[0]).toBe("git remote get-url origin");
    expect(rendered).toContain("git fetch origin refs/tags/v3.5.11:refs/tags/v3.5.11");
    expect(rendered).toContain("git merge --ff-only v3.5.11");
    expect(rendered).toContain("npm ci");
    expect(rendered).toContain("npm ci --prefix client");
    expect(rendered).toContain("npm ci --prefix server");
    expect(rendered).toContain("npm run build");
    expect(rendered.some((line) => line.includes("reset") || line.includes("clean") || line.includes("--hard"))).toBe(false);
    expect(calls.every((call) => call.cwd === REPO_ROOT)).toBe(true);
  });

  it("rolls back with reset --keep when the build fails", async () => {
    useEnv("NERDGRAM_INSTALL", "git");
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.11")));
    await manualCheck();
    const calls = scripted((call) => happy(call, { failNpm: "run build" }));
    await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    const job = await waitJob();
    expect(job.error?.code).toBe("update_failed");
    expect(calls.some((call) => call.args[0] === "reset" && call.args[1] === "--keep" && call.args[2] === "a".repeat(40))).toBe(true);
    expect(calls.some((call) => call.args.includes("--hard") || call.args[0] === "clean")).toBe(false);
  });

  it("never runs git for a docker or zip install", async () => {
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.11", NOTES)));
    useEnv("NERDGRAM_INSTALL", "docker");
    const dockerCalls = scripted((call) => happy(call));
    const status = await manualCheck();
    expect(status.installKind).toBe("docker");
    expect(status.canApply).toBe(false);
    expect(status.docker?.steps[0]?.command).toContain("ghcr.io/networknerd1337/nerdgram1337:v3.5.11");
    expect(JSON.stringify(status.docker)).not.toContain("NOTES_PWN_");
    expect(status.matchesLatest).toBe(false);
    await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    const job = await waitJob();
    expect(job.error?.code).toBe("docker_install");
    expect(dockerCalls).toHaveLength(0);

    useEnv("NERDGRAM_INSTALL", "zip");
    const zipCalls = scripted((call) => happy(call));
    await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    const zipJob = await waitJob();
    expect(zipJob.error?.code).toBe("manual_only");
    expect(zipCalls).toHaveLength(0);
  });

  it("confirms a matching version and reports one that still lags", async () => {
    useEnv("NERDGRAM_INSTALL", "docker");
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.10")));
    const same = await manualCheck();
    expect(same.matchesLatest).toBe(true);
    expect(same.updateAvailable).toBe(false);
    expect(same.canApply).toBe(false);
    expect(same.codename).toBe("Lodestar");
    expect(same.docker?.tag).toBe("v3.5.10");
    expect(same.docker?.steps.map((step) => step.command).join("\n")).toContain("127.0.0.1:8787:8787");
    expect(same.docker?.persistNote).toContain(".nerdgram-git");
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.11", "Meridian notes", { name: 'v3.5.11 "Lodestar"' })));
    const behind = await manualCheck();
    expect(behind.matchesLatest).toBe(false);
    expect(behind.updateAvailable).toBe(true);
    expect(behind.currentVersion).toBe("3.5.10");
    expect(behind.codename).toBe("Lodestar");
    expect(behind.latest?.version).toBe("3.5.11");
    expect(behind.latest?.tag).toBe("v3.5.11");
    expect(behind.latest?.codename).toBe("Lodestar");
  });

  it("offers 3.0.0 Horizon to a 2.7.19 install", async () => {
    setUpdateVersion("2.7.19");
    mockFetch(() => jsonResponse(200, releaseBody("v3.0.0", "Horizon notes", { name: 'v3.0.0 "Horizon"' })));
    const status = await manualCheck();
    expect(status.currentVersion).toBe("2.7.19");
    expect(status.codename).toBe("Chronometer");
    expect(status.matchesLatest).toBe(false);
    expect(status.updateAvailable).toBe(true);
    expect(status.latest?.version).toBe("3.0.0");
    expect(status.latest?.tag).toBe("v3.0.0");
    expect(status.latest?.codename).toBe("Horizon");
  });

  it("derives an unmapped code name only from a safe release title", async () => {
    mockFetch(() => jsonResponse(200, releaseBody("v3.0.0", "notes", { name: 'v3.0.0 "<script>alert(1)</script>"' })));
    const mapped = await manualCheck();
    expect(mapped.latest?.version).toBe("3.0.0");
    expect(mapped.latest?.codename).toBe("Horizon");
    mockFetch(() => jsonResponse(200, releaseBody("v4.0.0", "notes", { name: 'v4.0.0 "<script>alert(1)</script>"' })));
    const hostile = await manualCheck();
    expect(hostile.latest?.version).toBe("4.0.0");
    expect(hostile.latest?.codename).toBeNull();
    mockFetch(() => jsonResponse(200, releaseBody("v3.6.0", "notes", { name: 'v3.6.0 "Harbor"' })));
    const named = await manualCheck();
    expect(named.latest?.version).toBe("3.6.0");
    expect(named.latest?.codename).toBe("Harbor");
    mockFetch(() => jsonResponse(200, releaseBody("v3.6.0", "notes", { name: 'v9.0.0 "Harbor"' })));
    const mismatched = await manualCheck();
    expect(mismatched.latest?.version).toBe("3.6.0");
    expect(mismatched.latest?.codename).toBeNull();
  });

  it("drops a malicious cached tag before any command", async () => {
    useEnv("NERDGRAM_INSTALL", "git");
    const calls = scripted((call) => happy(call));
    await expect(applyGitUpdate({ installKind: "git", tag: "v1.2.0;touch /tmp/pwn", onProgress: () => undefined })).rejects.toMatchObject({
      code: "invalid_tag",
    });
    expect(calls).toHaveLength(0);
  });

  it("serializes apply", async () => {
    useEnv("NERDGRAM_INSTALL", "git");
    mockFetch(() => jsonResponse(200, releaseBody("v3.5.11")));
    await manualCheck();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    scripted(async (call) => {
      if (call.args[0] === "status") await gate;
      return happy(call);
    });
    const first = await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    expect(first.status).toBe(202);
    const second = await request(app()).post("/api/updates/apply").set("Host", HOST).set("Content-Type", "application/json").send({});
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("update_busy");
    release();
    const job = await waitJob();
    expect(job.result?.ok).toBe(true);
  });

  it("does not call GitHub from server boot unless a test opts in", async () => {
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v9.9.9")));
    await bootBackgroundTasks();
    expect(calls).toHaveLength(0);
    process.env.NERDGRAM_UPDATE_CHECK_IN_TEST = "1";
    startUpdateChecker();
    for (let attempt = 0; attempt < 20 && calls.length === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]?.url).toBe(LATEST);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const status = await getUpdateStatus();
      if (status.checkedAt) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  });

  it("rewrites a release URL that is not this repository", async () => {
    mockFetch(() =>
      jsonResponse(200, releaseBody("v1.2.0", "ok", { html_url: "javascript:alert(1)" })),
    );
    const status = await manualCheck();
    expect(status.latest?.htmlUrl).toBe("https://github.com/NetworkNerd1337/NerdGram1337/releases/tag/v1.2.0");
  });

  async function writeCache(
    tag: string,
    options: { clock: number; ageMs: number; checkedByVersion?: string | null; etag?: string; automatic?: boolean },
  ) {
    const version = tag.replace(/^v/, "");
    const file = updatesPath();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
      file,
      JSON.stringify({
        automatic: options.automatic !== false,
        includePrerelease: false,
        skipped: [],
        laterVersion: null,
        laterCheckedAt: null,
        manualError: null,
        cache: {
          url: LATEST,
          etag: options.etag ?? '"rel"',
          fetchedAt: new Date(options.clock - options.ageMs).toISOString(),
          notFound: false,
          checkedByVersion: options.checkedByVersion === undefined ? version : options.checkedByVersion,
          release: {
            tag,
            version,
            name: version,
            body: "Notes",
            htmlUrl: `https://github.com/NetworkNerd1337/NerdGram1337/releases/tag/${tag}`,
            publishedAt: "2026-11-01T00:00:00Z",
            prerelease: false,
          },
        },
      }),
    );
  }

  it("refetches a cache that names an older release than this install", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.1.28", { clock, ageMs: 2 * 60 * 60 * 1000, checkedByVersion: null });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v3.5.10")));
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(1);
    expect(status.phase).not.toBe("ahead");
    expect(status.phase === "current" || status.phase === "available").toBe(true);
    expect(status.latest?.version).toBe("3.5.10");
  });

  it("refetches when the cache was written by another version", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.5.6", { clock, ageMs: 60 * 1000, checkedByVersion: "2.5.5" });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v3.5.10")));
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(1);
    expect(status.phase).toBe("current");
    expect(status.latest?.tag).toBe("v3.5.10");
  });

  it("keeps a fresh cache that this version already checked", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v3.5.10", { clock, ageMs: 60 * 60 * 1000, checkedByVersion: "3.5.10" });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v2.7.13")));
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(0);
    expect(status.phase).toBe("current");
    expect(status.latest?.version).toBe("3.5.10");
  });

  it("serves a newer cached release without asking again", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v3.5.10", { clock, ageMs: 60 * 60 * 1000, checkedByVersion: "3.5.10" });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v9.9.9")));
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(0);
    expect(status.phase).toBe("current");
    expect(status.updateAvailable).toBe(false);
    expect(status.latest?.tag).toBe("v3.5.10");
  });

  it("does not reuse a stale release when GitHub answers 304", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.1.28", { clock, ageMs: 2 * 60 * 60 * 1000, checkedByVersion: "2.1.28" });
    let attempts = 0;
    const calls = mockFetch((_url, _init, headers) => {
      attempts += 1;
      if (headers.get("if-none-match") || attempts === 1) return jsonResponse(304, null);
      return jsonResponse(200, releaseBody("v3.5.10"));
    });
    const status = await runAutomaticCheck();
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.at(-1)?.etag).toBeNull();
    expect(status.phase).not.toBe("ahead");
    expect(status.latest?.version).toBe("3.5.10");
    expect(status.latest?.tag).not.toBe("v2.1.28");
  });

  it("sends the saved ETag when a same-version cache is older than 12 hours", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v3.5.10", { clock, ageMs: 13 * 60 * 60 * 1000, checkedByVersion: "3.5.10", etag: '"rel"' });
    const calls = mockFetch(() => jsonResponse(304, null));
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.etag).toBe('"rel"');
    expect(status.phase).toBe("current");
    expect(status.latest?.version).toBe("3.5.10");
  });

  it("does not call a pre-upgrade cache ahead when automatic checks are off", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.1.28", { clock, ageMs: 60 * 1000, checkedByVersion: "2.5.5", automatic: false });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v2.5.6")));
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(0);
    expect(status.phase).toBe("unknown");
    expect(status.phase).not.toBe("ahead");
    expect(status.latest).toBeNull();
    expect(status.updateAvailable).toBe(false);
  });

  it("keeps a prerelease version on the cache so the next hour does not ask again", async () => {
    setUpdateVersion("2.6.0-rc.1");
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.6.0-rc.1", { clock, ageMs: 60 * 60 * 1000, checkedByVersion: "2.6.0-rc.1" });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v2.6.0-rc.1")));
    const loaded = await loadUpdateFile();
    expect(loaded.cache?.checkedByVersion).toBe("2.6.0-rc.1");
    const status = await runAutomaticCheck();
    expect(calls).toHaveLength(0);
    expect(status.phase).not.toBe("ahead");
    expect(status.latest?.tag).not.toBe("v2.1.28");
  });

  it("asks again within an hour after the cached answer is 12 hours old", async () => {
    let clock = Date.parse("2026-11-01T00:00:00Z");
    setUpdateClock(() => clock);
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v3.5.10")));
    await runAutomaticCheck();
    expect(calls).toHaveLength(1);
    clock += 12 * 60 * 60 * 1000 - 60 * 1000;
    await runAutomaticCheck();
    expect(calls).toHaveLength(1);
    clock += 60 * 60 * 1000;
    await runAutomaticCheck();
    expect(calls).toHaveLength(2);
  });

  it("replaces a stale v2.1.28 cache on 2.5.5 with the published v2.5.6", async () => {
    setUpdateVersion("2.5.5");
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.1.28", { clock, ageMs: 2 * 60 * 60 * 1000, checkedByVersion: "2.1.28" });
    mockFetch(() => jsonResponse(200, releaseBody("v2.5.6", "Notes", { name: 'v2.5.6 "Theodolite"' })));
    const status = await runAutomaticCheck();
    expect(status.currentVersion).toBe("2.5.5");
    expect(status.phase).toBe("available");
    expect(status.updateAvailable).toBe(true);
    expect(status.latest?.tag).toBe("v2.5.6");
  });

  it("GET /api/updates only reads the cache", async () => {
    const clock = Date.parse("2026-11-20T00:00:00Z");
    setUpdateClock(() => clock);
    await writeCache("v2.1.28", { clock, ageMs: 13 * 60 * 60 * 1000, checkedByVersion: "2.1.28" });
    const calls = mockFetch(() => jsonResponse(200, releaseBody("v3.5.10")));
    const first = await request(app()).get("/api/updates").set("Host", HOST);
    expect(first.status).toBe(200);
    expect(first.body.phase).toBe("unknown");
    expect(first.body.latest).toBeNull();
    expect(calls).toHaveLength(0);
    const checked = await runAutomaticCheck();
    expect(calls).toHaveLength(1);
    expect(checked.phase).toBe("current");
    expect(checked.latest?.tag).toBe("v3.5.10");
  });
});

describe("sync loops on boot", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    const { resetSyncForTests } = await import("../src/sync/engine.js");
    await resetSyncForTests();
    await cleanup();
  });

  it("starts watcher, reconcile, and retry when sync is already enabled", async () => {
    const { syncLoopsActive, resetSyncForTests } = await import("../src/sync/engine.js");
    await resetSyncForTests();
    const previous = {
      reconcile: process.env.NERDGRAM_SYNC_RECONCILE_MS,
      retry: process.env.NERDGRAM_SYNC_RETRY_MS,
      idle: process.env.NERDGRAM_SYNC_IDLE_MS,
    };
    process.env.NERDGRAM_SYNC_RECONCILE_MS = "600000";
    process.env.NERDGRAM_SYNC_RETRY_MS = "600000";
    process.env.NERDGRAM_SYNC_IDLE_MS = "600000";
    const data = process.env.NERDGRAM_DATA_DIR ?? "";
    await fs.mkdir(path.join(data, ".meta"), { recursive: true });
    await fs.writeFile(
      path.join(data, ".meta", "github-sync.json"),
      `${JSON.stringify({ version: 1, enabled: true, private: true, branch: "main" })}\n`,
    );
    const servers = await startServer({ port: 0, mode: "production" });
    try {
      expect(syncLoopsActive()).toEqual({ reconcile: true, retry: true, watch: true });
    } finally {
      await closeServers(servers);
      await resetSyncForTests();
    }
    expect(syncLoopsActive()).toEqual({ reconcile: false, retry: false, watch: false });

    await fs.writeFile(
      path.join(data, ".meta", "github-sync.json"),
      `${JSON.stringify({ version: 1, enabled: false, private: true, branch: "main" })}\n`,
    );
    const again = await startServer({ port: 0, mode: "production" });
    try {
      expect(syncLoopsActive().watch).toBe(false);
    } finally {
      await closeServers(again);
      await resetSyncForTests();
    }
    if (previous.reconcile === undefined) delete process.env.NERDGRAM_SYNC_RECONCILE_MS;
    else process.env.NERDGRAM_SYNC_RECONCILE_MS = previous.reconcile;
    if (previous.retry === undefined) delete process.env.NERDGRAM_SYNC_RETRY_MS;
    else process.env.NERDGRAM_SYNC_RETRY_MS = previous.retry;
    if (previous.idle === undefined) delete process.env.NERDGRAM_SYNC_IDLE_MS;
    else process.env.NERDGRAM_SYNC_IDLE_MS = previous.idle;
  });
});