import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyClusters, suggestClusters } from "../src/cluster.js";
import { main } from "../src/cli.js";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe("suggest groups", () => {
  it("suggests each node once and does not write until accept", () => {
    const source = [
      "flowchart LR",
      "  %% nerdgram:tag A site:Atlanta",
      "  %% nerdgram:tag B site:Atlanta",
      "  A[Atlanta core]",
      "  B[Atlanta switch]",
      "  C[Core router]",
      "  D[Core switch]",
      "  E[Access one]",
    ].join("\n");
    const suggestion = suggestClusters(source);
    expect(suggestion.flowchart).toBe(true);
    expect(suggestion.proposals.map((item) => item.id)).toEqual(["site:Atlanta", "tier:Core"]);
    expect(suggestion.proposals[0]?.nodeIds).toEqual(["A", "B"]);
    expect(applyClusters(source, []).source).toBe(source);
    const next = applyClusters(source, ["site:Atlanta"]).source;
    expect(next).toContain('subgraph g_Atlanta["Atlanta"]');
    expect(next).toContain("%% nerdgram:tag A site:Atlanta");
    expect(next).not.toContain('subgraph g_Core["Core"]');
    expect(next.indexOf("subgraph")).toBeLessThan(next.indexOf("A[Atlanta core]"));
  });

  it("leaves nodes that are already in a subgraph and merges a matching title", () => {
    const source = [
      "flowchart LR",
      "  C[Access 3] --> D[Access 4]",
      "  subgraph g1[Access]",
      "    A[Access 1]",
      "    B[Access 2]",
      "  end",
    ].join("\n");
    const suggestion = suggestClusters(source);
    expect(suggestion.alreadyGrouped).toBe(2);
    expect(suggestion.proposals.map((item) => item.id)).toEqual(["tier:Access"]);
    expect(suggestion.proposals[0]?.nodeIds).toEqual(["C", "D"]);
    const next = applyClusters(source, ["tier:Access"]).source;
    expect(next.match(/subgraph/g)).toHaveLength(1);
    expect(next).toContain('C["Access 3"]');
    expect(next).toContain('D["Access 4"]');
    expect(next.indexOf("subgraph g1[Access]")).toBeLessThan(next.indexOf("C[Access 3] --> D[Access 4]"));
    expect(next).not.toContain("subgraph g_Access");
  });

  it("groups a shared name prefix and refuses a diagram that is not a flowchart", () => {
    const named = ["flowchart LR", "  nyc_r1[Router]", "  nyc_sw[Switch]", "  lon_r1[Other]"].join("\n");
    const suggestion = suggestClusters(named);
    expect(suggestion.proposals.map((item) => item.id)).toEqual(["name:nyc"]);
    const sequence = suggestClusters("sequenceDiagram\n  Alice->>Bob: hi");
    expect(sequence.flowchart).toBe(false);
    expect(sequence.proposals).toEqual([]);
    expect(applyClusters(sequence.note, ["name:nyc"]).source).toBe(sequence.note);
    const nested = [
      "flowchart LR",
      "  subgraph outer[Site]",
      "    subgraph inner[BR]",
      "      A[BR one]",
      "    end",
      "  end",
      "  %% nerdgram:tag C site:BR",
      "  %% nerdgram:tag D site:BR",
      "  C[North]",
      "  D[South]",
    ].join("\n");
    const skipped = applyClusters(nested, ["site:BR"]);
    expect(skipped.source).toBe(nested);
    expect(skipped.accepted).toEqual([]);
    expect(skipped.skipped).toEqual([
      {
        id: "site:BR",
        reason: "A nested subgraph already uses that title, so those nodes were left where they are.",
      },
    ]);
  });

  it("prints a preview without changing the file, then writes only the accepted copy", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-cluster-"));
    dirs.push(dir);
    const file = path.join(dir, "Campus.mmd");
    const source = "flowchart LR\n  nyc_r1[Router]\n  nyc_sw[Switch]\n";
    await fs.writeFile(file, source);
    const stdout: string[] = [];
    const stderr: string[] = [];
    const io = {
      stdout: (chunk: string) => stdout.push(chunk),
      stderr: (chunk: string) => stderr.push(chunk),
      env: {} as NodeJS.ProcessEnv,
    };
    expect(await main(["cluster", file], io)).toBe(0);
    expect(stdout.join("")).toContain("name:nyc");
    expect(stdout.join("")).toContain("Nothing was written");
    expect(await fs.readFile(file, "utf8")).toBe(source);
    stdout.length = 0;
    expect(await main(["cluster", file, "--accept", "name:nyc"], io)).toBe(1);
    expect(stderr.join("")).toMatch(/needs -o/);
    expect(await fs.readFile(file, "utf8")).toBe(source);
    const copy = path.join(dir, "Grouped.mmd");
    expect(await main(["cluster", file, "--accept", "name:nyc", "-o", copy], io)).toBe(0);
    expect(await fs.readFile(file, "utf8")).toBe(source);
    expect(await fs.readFile(copy, "utf8")).toContain('subgraph g_nyc["nyc"]');
    const nested = path.join(dir, "Nested.mmd");
    await fs.writeFile(
      nested,
      [
        "flowchart LR",
        "  subgraph outer[Site]",
        "    subgraph inner[BR]",
        "      A[BR one]",
        "    end",
        "  end",
        "  %% nerdgram:tag C site:BR",
        "  %% nerdgram:tag D site:BR",
        "  C[North]",
        "  D[South]",
      ].join("\n"),
    );
    const nestedOut = path.join(dir, "Nested-out.mmd");
    stdout.length = 0;
    expect(await main(["cluster", nested, "--accept", "site:BR", "-o", nestedOut, "--json"], io)).toBe(0);
    const reported = JSON.parse(stdout.join("")) as { accepted: string[]; skipped: { id: string; reason: string }[] };
    expect(reported.accepted).toEqual([]);
    expect(reported.skipped[0]?.id).toBe("site:BR");
    expect(reported.skipped[0]?.reason).toMatch(/nested subgraph/);
    expect(await fs.readFile(nested, "utf8")).toContain("subgraph inner[BR]");
  });
});
