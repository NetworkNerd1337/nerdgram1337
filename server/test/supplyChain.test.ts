import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  allowlistProblems,
  installedLicenseProblems,
  licenseAllowed,
} from "../../scripts/check-supply-chain.mjs";

const allowed = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD"]);

describe("dependency allowlist", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("accepts a listed package and rejects one that is not", () => {
    const allowlist = {
      packages: {
        "server/package.json": { dependencies: ["express"], devDependencies: ["vitest"] },
      },
    };
    expect(
      allowlistProblems(
        [{ file: "server/package.json", dependencies: ["express"], devDependencies: ["vitest"] }],
        allowlist,
      ),
    ).toEqual([]);
    const problems = allowlistProblems(
      [{ file: "server/package.json", dependencies: ["express", "left-pad"], devDependencies: ["vitest"] }],
      allowlist,
    );
    expect(problems.some((line) => line.includes("left-pad") && line.includes("docs/developing.md#technology-stack"))).toBe(
      true,
    );
  });

  it("allows the permissive licenses and rejects GPL", () => {
    expect(licenseAllowed("MIT", allowed)).toBe(true);
    expect(licenseAllowed("MIT OR Apache-2.0", allowed)).toBe(true);
    expect(licenseAllowed("GPL-3.0", allowed)).toBe(false);
    expect(licenseAllowed("MIT AND GPL-3.0", allowed)).toBe(false);
    expect(licenseAllowed("AGPL-3.0-only", allowed)).toBe(false);
  });

  it("fails when an installed package uses a disallowed license", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "nerdgram-supply-"));
    dirs.push(dir);
    await mkdir(path.join(dir, "node_modules", "left-pad"), { recursive: true });
    await writeFile(
      path.join(dir, "node_modules", "left-pad", "package.json"),
      JSON.stringify({ name: "left-pad", license: "GPL-3.0" }),
    );
    const problems = installedLicenseProblems(
      dir,
      [{ file: "package.json", dependencies: ["left-pad"], devDependencies: [] }],
      [...allowed],
    );
    expect(problems.some((line) => line.includes("left-pad") && line.includes("GPL-3.0"))).toBe(true);

    await writeFile(
      path.join(dir, "node_modules", "left-pad", "package.json"),
      JSON.stringify({ name: "left-pad", license: "MIT" }),
    );
    expect(
      installedLicenseProblems(
        dir,
        [{ file: "package.json", dependencies: ["left-pad"], devDependencies: [] }],
        [...allowed],
      ),
    ).toEqual([]);
  });
});
