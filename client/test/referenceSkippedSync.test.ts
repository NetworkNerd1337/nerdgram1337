import { describe, expect, it } from "vitest";
import { skippedSyncMessage } from "../src/lib/referenceSkippedSync";

describe("skippedSyncMessage", () => {
  it("is empty when no synced copy was skipped", () => {
    expect(skippedSyncMessage(null)).toBeNull();
    expect(skippedSyncMessage(undefined)).toBeNull();
  });

  it("names Mermaid 12 for a copy synced before versions were recorded", () => {
    expect(skippedSyncMessage({ mermaidVersion: null, installedVersion: "13.0.0" })).toBe(
      "Your last sync copied the Mermaid 12 docs. NerdGram now draws with Mermaid 13, so this page shows the reference bundled with it. Sync again to replace your copy.",
    );
  });

  it("names both majors from their versions", () => {
    const text = skippedSyncMessage({ mermaidVersion: "14.1.0", installedVersion: "13.0.0" });
    expect(text).toContain("the Mermaid 14 docs");
    expect(text).toContain("draws with Mermaid 13");
  });
});
