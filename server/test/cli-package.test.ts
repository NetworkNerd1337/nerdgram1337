import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../src/paths.js";
import {
  CLI_PACKAGE_NAME,
  VERSIONED_PACKAGES,
  cliPackageError,
  currentTreeTagError,
  driftedVersions,
  staleCodenameListError,
} from "../../scripts/check-version.mjs";

describe("cli package version", () => {
  it("includes cli/package.json in version:check", () => {
    expect(VERSIONED_PACKAGES).toContain("cli/package.json");
  });

  it("fails when the cli version drifts from the root", () => {
    const drifted = driftedVersions([
      { file: "package.json", version: "1.1.0" },
      { file: "client/package.json", version: "1.1.0" },
      { file: "server/package.json", version: "1.1.0" },
      { file: "cli/package.json", version: "9.9.9" },
    ]);
    expect(drifted).toEqual([{ file: "cli/package.json", version: "9.9.9" }]);
    expect(
      cliPackageError(
        {
          name: CLI_PACKAGE_NAME,
          version: "9.9.9",
          bin: { nerdgram: "./bin/nerdgram.js" },
          publishConfig: { access: "public" },
          files: ["bin", "dist"],
        },
        "1.1.0",
      ),
    ).toMatch(/9\.9\.9/);
  });

  it("rejects a package that is not the public nerdgram1337 command", () => {
    const base = {
      version: "1.1.0",
      bin: { nerdgram: "./bin/nerdgram.js" },
      publishConfig: { access: "public" },
      files: ["bin", "dist"],
    };
    expect(cliPackageError({ ...base, name: "nerdgram" }, "1.1.0")).toMatch(/nerdgram1337/);
    expect(cliPackageError({ ...base, name: CLI_PACKAGE_NAME, private: true }, "1.1.0")).toMatch(/private/);
    expect(cliPackageError({ ...base, name: CLI_PACKAGE_NAME, bin: {} }, "1.1.0")).toMatch(/nerdgram/);
  });

  it("accepts the cli package checked in to this tree", async () => {
    const root = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "package.json"), "utf8")) as { version: string };
    const cli = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "cli/package.json"), "utf8"));
    expect(cliPackageError(cli, root.version)).toBeNull();
    expect(cli.name).toBe("nerdgram1337");
    expect(cli.bin.nerdgram).toBe("./bin/nerdgram.js");
  });

  it("bundles the SVG packages instead of installing them", async () => {
    const read = async (file: string) => JSON.parse(await fs.readFile(path.join(REPO_ROOT, file), "utf8"));
    const cli = (await read("cli/package.json")) as { dependencies: Record<string, string> };
    const build = await fs.readFile(path.join(REPO_ROOT, "scripts/build-cli-package.mjs"), "utf8");
    const bundled = build.match(/BUNDLED_PACKAGES = \[([^\]]+)\]/)?.[1] ?? "";
    for (const name of ["dom-serializer", "domutils", "htmlparser2"]) {
      expect(Object.keys(cli.dependencies)).not.toContain(name);
      expect(bundled).toContain(`"${name}"`);
    }
  });

  it("installs one domutils, without the advisories in the 3.x releases", async () => {
    const lock = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "server/package-lock.json"), "utf8")) as {
      packages: Record<string, { version?: string }>;
    };
    const names = Object.keys(lock.packages);
    expect(names.filter((name) => /(^|\/)cheerio$/.test(name))).toEqual([]);
    const installed = names.filter((name) => /(^|\/)domutils$/.test(name));
    expect(installed).toEqual(["node_modules/domutils"]);
    const [major = 0, minor = 0, patch = 0] = lock.packages[installed[0]!]!.version!.split(".").map(Number);
    expect(major * 10000 + minor * 100 + patch).toBeGreaterThanOrEqual(40102);
  });

  it("rejects a stale current-tree GHCR tag in the releases doc", async () => {
    const root = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "package.json"), "utf8")) as { version: string };
    const releases = await fs.readFile(path.join(REPO_ROOT, "docs/releases.md"), "utf8");
    expect(currentTreeTagError(releases, root.version)).toBeNull();
    const stale = releases.replace(
      /GHCR also keeps the tag for this tree, `v[^`]+`/,
      "GHCR also keeps the tag for this tree, `v2.7.6`",
    );
    expect(currentTreeTagError(stale, root.version)).toMatch(/v2\.7\.6/);
    const staleImage = releases.replace(
      /The image for this tree is `ghcr\.io\/networknerd1337\/nerdgram1337:v[^`]+`/,
      "The image for this tree is `ghcr.io/networknerd1337/nerdgram1337:v2.7.6`",
    );
    expect(currentTreeTagError(staleImage, root.version)).toMatch(/:v2\.7\.6/);
    expect(currentTreeTagError("No tag line here.", root.version)).toMatch(/this tree/);
    expect(currentTreeTagError(null, root.version)).toMatch(/missing/);
    expect(currentTreeTagError(null, root.version, { imageBuild: true })).toBeNull();
  });

  it("rejects a current code-name list that omits this version", () => {
    const stale = "2.7.5, 2.7.6, and 2.7.7 are Chronometer. 2.7.0 and 2.7.1 are Octant.";
    expect(staleCodenameListError(stale, "2.7.8", "Chronometer")).toMatch(/omits 2\.7\.8/);
    expect(staleCodenameListError("2.7.5, 2.7.6, 2.7.7, and 2.7.8 are Chronometer.", "2.7.8", "Chronometer")).toBeNull();
    expect(staleCodenameListError("2.7.0 and 2.7.1 are Octant.", "2.7.8", "Chronometer")).toBeNull();
    expect(staleCodenameListError(null, "2.7.8", "Chronometer")).toBeNull();
  });

  it("version:check passes for this tree", () => {
    const stdout = execFileSync(process.execPath, [path.join(REPO_ROOT, "scripts/check-version.mjs")], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
    expect(stdout).toContain(CLI_PACKAGE_NAME);
  });

  it("documents npm install and npx", async () => {
    const readme = await fs.readFile(path.join(REPO_ROOT, "README.md"), "utf8");
    const cliReadme = await fs.readFile(path.join(REPO_ROOT, "cli/README.md"), "utf8");
    const docs = await fs.readFile(path.join(REPO_ROOT, "docs/cli.md"), "utf8");
    const changelog = await fs.readFile(path.join(REPO_ROOT, "CHANGELOG.md"), "utf8");
    for (const text of [readme, cliReadme, docs]) {
      expect(text).toContain("npm install -g nerdgram1337");
      expect(text).toContain("npx nerdgram1337 --help");
    }
    const released = changelog.split(/^## 1\.1\.5 /m)[1]?.split(/^## /m)[0] ?? "";
    expect(released).toContain("npm install -g nerdgram1337");
    expect(released).toContain("npx nerdgram1337 --help");
  });
});
