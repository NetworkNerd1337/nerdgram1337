/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TokenSettings } from "../src/components/TokenSettings";

const view = { local: false, docker: false };

vi.mock("../src/api", () => ({
  api: {
    version: vi.fn(async () => ({
      installKind: view.docker ? "docker" : "git",
      isLocalPeer: view.local,
    })),
    listTokens: vi.fn(async () => ({ tokens: [] })),
  },
}));

describe("token settings for a non-local caller", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    view.local = false;
    view.docker = false;
  });

  async function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<TokenSettings />);
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  function buttons(): string[] {
    return [...document.querySelectorAll("button")].map((button) => (button.textContent ?? "").replace(/\s+/g, " ").trim());
  }

  it("hides the token form on a Node browser that is not local", async () => {
    await render();
    const note = document.querySelector("[data-testid='remote-token-note']")?.textContent ?? "";
    expect(note).toContain("GitHub sign-in and tokens can only be changed on the NerdGram machine");
    expect(note).not.toContain("docker exec");
    expect(buttons()).not.toContain("Create token");
  });

  it("shows the docker exec commands in Docker and still hides the form", async () => {
    view.docker = true;
    await render();
    const note = document.querySelector("[data-testid='docker-token-note']")?.textContent ?? "";
    expect(note).toContain("GitHub sign-in and tokens can only be changed on the NerdGram machine");
    expect(note).toContain("docker exec nerdgram1337 nerdgram token create");
    expect(buttons()).not.toContain("Create token");
  });

  it("shows the form on the NerdGram machine", async () => {
    view.local = true;
    await render();
    expect(document.querySelector("[data-testid='remote-token-note']")).toBeNull();
    expect(buttons()).toContain("Create token");
  });
});
