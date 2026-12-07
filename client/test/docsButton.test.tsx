/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockHappyFetch } from "./mockHappyFetch";
import { DocsButton } from "../src/components/DocsButton";
import { PAGE_DOCS, docsHref } from "../src/lib/docsLinks";

describe("Docs button", () => {
  let root: Root | null = null;

  beforeEach(() => {
    mockHappyFetch();
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it.each(Object.keys(PAGE_DOCS) as Array<keyof typeof PAGE_DOCS>)(
    "opens the %s guide in a new tab, like Syntax reference",
    (page) => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      act(() => {
        root?.render(
          <MemoryRouter>
            <DocsButton page={page} />
          </MemoryRouter>,
        );
      });
      const link = host.querySelector("a.docs-header-link");
      expect(link?.getAttribute("href")).toBe(docsHref(page));
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(link?.getAttribute("rel")).toBe("noopener");
      expect(link?.getAttribute("aria-label")).toBe("Docs");
    },
  );
});
