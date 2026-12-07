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
    expect(resolveDocHref("docs/install.md", "../package.json").kind).toBe("none");
    expect(resolveDocHref("docs/features.md", "../../server/src/app.ts").kind).toBe("none");
    expect(resolveDocHref("README.md", "javascript:alert(1)").kind).toBe("none");
    expect(resolveDocHref("README.md", "data:text/html,hi").kind).toBe("none");
    expect(resolveDocHref("README.md", "vbscript:msgbox(1)").kind).toBe("none");
  });
});
