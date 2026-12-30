import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { browserScope, countImporters, FULL_LABEL, SHARED_BY } from "../../scripts/browser-scope.mjs";
import { acceptanceProblems } from "../../scripts/check-acceptance.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("which browser tests a pull request needs", () => {
  const scope = (...files: string[]) => browserScope(files).scope;

  it("runs none for guides and GitHub settings", () => {
    expect(scope("docs/features.md", "docs/images/a.png", "README.md", "CHANGELOG.md", ".github/dependabot.yml")).toBe("none");
  });

  it("runs the quick set for ordinary app code, with or without docs", () => {
    expect(scope("client/src/pages/HealthPage.tsx")).toBe("quick");
    expect(scope("docs/features.md", "server/src/impact.ts", "server/test/impact.test.ts")).toBe("quick");
  });

  it("runs the full set when one file is risky", () => {
    for (const file of [
      "package.json",
      "client/package-lock.json",
      "server/src/security.ts",
      "server/src/https/certificate.ts",
      "server/src/fsStore.ts",
      "client/src/index.css",
      "e2e/tests/app.ts",
      ".github/workflows/ci.yml",
      ".github/workflows/browser-tests.yml",
    ]) {
      expect(scope("docs/features.md", "client/src/pages/HealthPage.tsx", file), file).toBe("full");
    }
  });

  it("runs the full set for a path it does not know, for no files, and for the label", () => {
    expect(scope("new-folder/file.ts")).toBe("full");
    expect(scope("Dockerfile")).toBe("full");
    expect(scope()).toBe("full");
    expect(browserScope(["README.md"], { labels: [FULL_LABEL] }).scope).toBe("full");
  });

  it("counts who imports a file, so shared code needs no list", () => {
    const importers = countImporters(REPO_ROOT);
    expect(importers.get("client/src/components/Modal.tsx")).toBeGreaterThanOrEqual(SHARED_BY);
    expect(importers.get("client/src/pages/HealthPage.tsx") ?? 0).toBeLessThan(SHARED_BY);
    expect(browserScope(["client/src/components/Modal.tsx"], { importers }).scope).toBe("full");
    expect(browserScope(["client/src/pages/HealthPage.tsx"], { importers }).scope).toBe("quick");
  });

  it("names the same label in the workflow and the guide", async () => {
    const workflow = await fs.readFile(path.join(REPO_ROOT, ".github/workflows/browser-tests.yml"), "utf8");
    expect(workflow).toContain(`github.event.label.name == '${FULL_LABEL}'`);
    expect(await fs.readFile(path.join(REPO_ROOT, "docs/acceptance.md"), "utf8")).toContain(`**${FULL_LABEL}**`);
  });
});

describe("the acceptance checklist", () => {
  const rows = "| ID | What must work | Quick |\n| --- | --- | --- |\n| L1 | One | Yes |\n| L2 | Two | |\n";
  const spec = (source: string) => [{ file: "e2e/tests/a.spec.ts", source }];
  const both = 'test("L1 one", { tag: "@quick" }, async () => {});\ntest("L2 two", async () => {});\n';

  it("passes when each row has its test", () => {
    expect(acceptanceProblems(rows, spec(both))).toEqual([]);
  });

  it("fails on a missing test, a missing row, and a wrong quick tag", () => {
    expect(acceptanceProblems(rows, spec('test("L1 one", { tag: "@quick" }, async () => {});'))).toEqual([expect.stringContaining("L2")]);
    expect(acceptanceProblems(rows, spec(`${both}test("L3 three", async () => {});`))).toEqual([expect.stringContaining("L3 is not a row")]);
    expect(acceptanceProblems(rows, spec(both.replace(', { tag: "@quick" }', "")))).toEqual([expect.stringContaining("L1")]);
  });

  it("fails on a test with no ID, a repeated ID, and a test that is switched off", () => {
    expect(acceptanceProblems(rows, spec(`${both}test("three", async () => {});`))).toHaveLength(1);
    expect(acceptanceProblems(rows, spec(both + both))).toHaveLength(2);
    expect(acceptanceProblems(rows, spec(`${both}test.skip();`))).toEqual([expect.stringContaining("test.skip")]);
  });
});
