import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|css)$/.test(name) ? [full] : [];
  });
}

/**
 * Progress text keeps its ellipsis ("Loading…", "Saving…"): it says work is still going on.
 * Elided content keeps it too (a collapsed breadcrumb, a clipped line, a token prefix).
 * A button, menu item, link, or option label does not end in a typed "…": the layout sizes to
 * the label instead.
 */
const PROGRESS = /\b(Loading|Saving|Creating|Checking|Opening|Reading|Building|Searching|Rendering|Drawing|Comparing|Working|Syncing|Refreshing|Replacing|Previewing|Exporting|Looking for)\b[^"`<]*…/;

describe("action labels", () => {
  it("do not end in a typed ellipsis", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(src)) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, index) => {
        if (!line.includes("…") || PROGRESS.test(line)) return;
        const trimmed = line.trim();
        if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
        // JSX text on its own line, an <option>, or a string label/title/textContent ending in "…".
        const label =
          /^[A-Z][^<>{}"`]*…$/.test(trimmed) ||
          /<option[^>]*>[^<]*…<\/option>/.test(line) ||
          /(title|label|textContent)\s*[:=]\s*["'`][^"'`]*…["'`]/.test(line) ||
          /\bUse [A-Z][^.]*…/.test(line);
        if (label) offenders.push(`${path.relative(src, file)}:${index + 1}: ${trimmed}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("use the full names for the changed actions", () => {
    const read = (file: string) => readFileSync(path.join(src, file), "utf8");
    expect(read("components/LabExportGroup.tsx")).toContain("Generate from data");
    expect(read("lib/libraryMenuItems.ts")).toContain('label: "Move to folder"');
    expect(read("components/SelectionBar.tsx")).toMatch(/>\s*Move to folder\s*</);
    expect(read("components/SelectionBar.tsx")).toMatch(/>\s*Tag\s*</);
    expect(read("lib/builtinCommands.ts")).toContain('title: "Replace across diagrams",');
    expect(read("lib/editorCommands.ts")).toContain('button.textContent = "Replace across diagrams";');
    expect(read("pages/DashboardPage.tsx")).toMatch(/>\s*Replace across diagrams\s*</);
    expect(read("components/BookmarksSection.tsx")).toContain('<option value="">Move to folder</option>');
    expect(read("components/ImportDialog.tsx")).toContain('<option value="">Choose an action</option>');
    expect(read("components/FontFamilyField.tsx")).toContain('<option value="custom">Custom</option>');
  });
});
