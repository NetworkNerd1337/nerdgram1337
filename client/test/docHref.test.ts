import { describe, expect, it } from "vitest";
import { resolveDocHref } from "../src/lib/docHref";

describe("bundled doc links", () => {
  it("keeps guides and images local and leaves third-party links outbound", () => {
    expect(resolveDocHref("docs/README.md", "features.md#cable-maps")).toEqual({
      kind: "page",
      path: "docs/features.md",
      hash: "cable-maps",
    });
    expect(resolveDocHref("docs/install.md", "../SECURITY.md")).toEqual({
      kind: "page",
      path: "SECURITY.md",
      hash: "",
    });
    expect(resolveDocHref("docs/features.md", "images/dashboard.png")).toEqual({
      kind: "asset",
      path: "docs/images/dashboard.png",
    });
    expect(resolveDocHref("README.md", "docs/demo.gif")).toEqual({
      kind: "asset",
      path: "docs/demo.gif",
    });
    expect(resolveDocHref("docs/features.md", "#config-explorer")).toEqual({
      kind: "page",
      path: "docs/features.md",
      hash: "config-explorer",
    });
    expect(resolveDocHref("docs/features.md", "https://mermaid.js.org/")).toEqual({
      kind: "external",
      href: "https://mermaid.js.org/",
    });
    expect(resolveDocHref("docs/install.md", "../package.json")).toEqual({
      kind: "repo",
      href: "https://github.com/NetworkNerd1337/NerdGram1337/blob/main/package.json",
    });
    expect(resolveDocHref("docs/install.md", "../compose.yaml")).toEqual({
      kind: "repo",
      href: "https://github.com/NetworkNerd1337/NerdGram1337/blob/main/compose.yaml",
    });
    expect(resolveDocHref("docs/generate-from-data.md", "samples/neighbors")).toEqual({
      kind: "page",
      path: "docs/samples/neighbors",
      hash: "",
    });
    expect(resolveDocHref("docs/samples/neighbors", "cisco-ios-cdp.cdp")).toEqual({
      kind: "asset",
      path: "docs/samples/neighbors/cisco-ios-cdp.cdp",
    });
    expect(resolveDocHref("docs/features.md", "samples/imports/lucid-campus.csv")).toEqual({
      kind: "asset",
      path: "docs/samples/imports/lucid-campus.csv",
    });
    expect(resolveDocHref("docs/features.md", "schema/network.schema.json")).toEqual({
      kind: "asset",
      path: "docs/schema/network.schema.json",
    });
    expect(resolveDocHref("docs/features.md", "images/icon.svg").kind).toBe("repo");
    expect(resolveDocHref("docs/features.md", "../../server/src/app.ts").kind).toBe("none");
    expect(resolveDocHref("README.md", "javascript:alert(1)").kind).toBe("none");
    expect(resolveDocHref("README.md", "data:text/html,hi").kind).toBe("none");
    expect(resolveDocHref("README.md", "vbscript:msgbox(1)").kind).toBe("none");
  });
});
