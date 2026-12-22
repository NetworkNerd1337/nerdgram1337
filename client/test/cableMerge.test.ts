import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeCableMap, mergeKindLabel } from "../src/lib/cableMerge";
import { changeSummaryText } from "../src/lib/changeSummary";
import { noticeAfterTick, replaceNotice, type DashboardNotice } from "../src/lib/dashboardBanner";

function map(name: string, runs: { id: string; label: string; media?: string; room?: string }[], tags?: string[]) {
  return JSON.stringify({
    kind: "nerdgram.cablemap",
    version: 1,
    name,
    runs: runs.map((run) => ({
      id: run.id,
      label: run.label,
      media: run.media ?? "Cat6",
      source: { room: run.room ?? "MDF" },
      destination: { room: "IDF" },
    })),
    trunks: [],
    ...(tags ? { tags } : {}),
  });
}

describe("cable map merged diff", () => {
  it("marks added, removed, changed, and unchanged schedule rows", () => {
    const merged = mergeCableMap(
      map("Lab", [
        { id: "r1", label: "A-1", room: "MDF" },
        { id: "r2", label: "A-2", media: "Cat6" },
        { id: "r3", label: "Gone" },
      ]),
      map(
        "Lab north",
        [
          { id: "r1", label: "A-1", room: "MDF" },
          { id: "r2", label: "A-2", media: "Cat6A" },
          { id: "r4", label: "New" },
        ],
        ["site"],
      ),
    );
    expect(merged).toBeTruthy();
    const kinds = Object.fromEntries((merged?.runs ?? []).map((run) => [run.id, run.kind]));
    expect(kinds).toEqual({ r1: "same", r2: "change", r3: "remove", r4: "add" });
    const changed = merged?.runs.find((run) => run.id === "r2");
    expect(changed?.cells.find((cell) => cell.id === "media")).toMatchObject({ text: "Cat6A", changed: true });
    expect(changed?.cells.find((cell) => cell.id === "label")).toMatchObject({ text: "A-2", changed: false });
    expect(merged?.fields.map((field) => field.label)).toEqual(["Name", "Tags"]);
    expect(merged?.fields.find((field) => field.id === "tags")?.kind).toBe("add");
    expect(mergeKindLabel("change")).toBe("Changed");
    expect(mergeKindLabel("same")).toBe("Unchanged");
  });

  it("returns null when a revision is not a cable map", () => {
    expect(mergeCableMap("{", "{\"kind\":\"other\"}")).toBeNull();
    expect(mergeCableMap("{\"name\":\"Echo\"}", "{\"name\":\"Echo two\"}")).toBeNull();
  });

  it("copies the summary as one bullet per line", () => {
    expect(changeSummaryText(["Removed node old-fw.", "Added node dist3."])).toBe(
      "- Removed node old-fw.\n- Added node dist3.",
    );
  });
});

describe("dashboard notice timing", () => {
  const warning: DashboardNotice = {
    text: "Drop onto a folder. Diagrams are not drop targets.",
    tone: "warning",
    graceful: true,
  };
  const failure: DashboardNotice = { text: "Could not load trash", tone: "error", graceful: false };

  it("clears a warning on a tick when auto-refresh is on, and keeps it when refresh is off", () => {
    expect(noticeAfterTick(warning, { refreshOn: true, ran: true })).toBeNull();
    expect(noticeAfterTick(warning, { refreshOn: false, ran: true })).toEqual(warning);
    expect(noticeAfterTick(warning, { refreshOn: true, ran: false })).toEqual(warning);
  });

  it("keeps a failure the user still has to deal with", () => {
    expect(noticeAfterTick(failure, { refreshOn: true, ran: true })).toEqual(failure);
  });

  it("replaces the previous notice instead of stacking", () => {
    const next = replaceNotice({ text: "Lab is already in that folder.", tone: "warning", graceful: true });
    expect(next.text).toBe("Lab is already in that folder.");
    expect(next).not.toBe(warning);
  });
});

describe("themed history and banner styles", () => {
  it("uses theme variables for the copy button, merged cable rows, and the dismiss button", () => {
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    const copy = css.slice(css.indexOf(".diff-copy.is-copied"), css.indexOf(".diff-summary ul"));
    expect(copy).toContain("background: var(--banner-ok-bg)");
    expect(copy).toContain("color: var(--banner-ok-ink)");
    expect(copy).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    const merged = css.slice(css.indexOf(".cable-merged-fields"), css.indexOf(".cable-merged {"));
    expect(merged).toContain("background: var(--banner-ok-bg)");
    expect(merged).toContain("background: var(--banner-error-bg)");
    expect(merged).toContain("color: var(--danger)");
    expect(merged).toContain("background: var(--banner-warn-bg)");
    expect(merged).toContain("color: var(--banner-warn-ink)");
    expect(merged).toContain("background: var(--bg-elevated)");
    expect(merged).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    const dismiss = css.slice(css.indexOf(".banner-dismiss {"), css.indexOf(".error-banner .banner-dismiss"));
    expect(dismiss).toContain("background: var(--bg-elevated)");
    expect(dismiss).toContain("color: var(--ink)");
    expect(dismiss).toContain("outline: 2px solid var(--accent)");
    expect(dismiss).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    const chip = css.slice(css.indexOf(".bookmark-dialog .bookmark-folder-chip {"), css.indexOf(".bookmark-draft"));
    expect(chip).toContain("border: 1px solid var(--line)");
    expect(chip).toContain("background: var(--bg-muted)");
    expect(chip).toContain("background: var(--accent-soft)");
    expect(chip).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    const root = css.slice(0, css.indexOf("html[data-theme=\"dark\"]"));
    const dark = css.slice(css.indexOf("html[data-theme=\"dark\"]"), css.indexOf("html,\nbody,"));
    for (const token of ["--banner-ok-bg", "--banner-ok-ink", "--banner-error-bg", "--danger", "--banner-warn-bg", "--banner-warn-ink", "--ink", "--bg-elevated"]) {
      expect(root).toContain(token);
      expect(dark).toContain(token);
    }
  });
});
