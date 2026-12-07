/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocMarkdown } from "../src/components/DocMarkdown";
import { mockHappyFetch } from "./mockHappyFetch";

const MARKDOWN = [
  "# Guide",
  "",
  "See [this section](#guide) and [install](install.md).",
  "",
  "Sample [campus](samples/imports/lucid-campus.csv) and [compose](../compose.yaml).",
  "",
  "| A | B |",
  "| --- | --- |",
  "| 1 | 2 |",
].join("\n");

describe("guide markdown", () => {
  let root: Root | null = null;

  beforeEach(() => {
    mockHappyFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 200, headers: { "Content-Type": "text/plain" } })),
    );
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("keeps guide links in this tab, scrolls same-page anchors, and marks repo files", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <DocMarkdown markdown={MARKDOWN} file="docs/features.md" />
        </MemoryRouter>,
      );
    });
    const same = host.querySelector('a[href="#guide"]');
    expect(same?.getAttribute("target")).toBeNull();
    const install = [...host.querySelectorAll("a")].find((item) => item.textContent === "install");
    expect(install?.getAttribute("href")).toBe("/docs/docs/install.md");
    expect(install?.getAttribute("target")).toBeNull();
    const sample = [...host.querySelectorAll("a")].find((item) => item.textContent === "campus");
    expect(sample?.getAttribute("href")).toContain("lucid-campus.csv");
    expect(sample?.getAttribute("target")).toBeNull();
    const compose = [...host.querySelectorAll("a")].find((item) => item.textContent?.includes("compose"));
    expect(compose?.getAttribute("href")).toBe("https://github.com/NetworkNerd1337/NerdGram1337/blob/main/compose.yaml");
    expect(compose?.getAttribute("target")).toBe("_blank");
    expect(compose?.getAttribute("rel")).toBe("noopener");
    expect(compose?.querySelector("svg")).not.toBeNull();
    expect(host.querySelector(".docs-table-scroll table")).not.toBeNull();

    const scrolled: string[] = [];
    document.getElementById = ((id: string) => {
      scrolled.push(id);
      return { scrollIntoView() {} } as HTMLElement;
    }) as typeof document.getElementById;
    act(() => {
      same?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(scrolled).toContain("guide");
  });
});
