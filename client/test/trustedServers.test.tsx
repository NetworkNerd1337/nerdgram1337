/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsCardsProvider } from "../src/components/SettingsCard";
import { TrustedServersSettings } from "../src/components/TrustedServersSettings";
import type { TrustedStatus } from "../src/types";

const calls = vi.hoisted(() => ({ trustedServers: vi.fn(), checkTrustedServer: vi.fn(), addTrustedServer: vi.fn(), removeTrustedServer: vi.fn() }));
vi.mock("../src/api", () => ({ api: calls }));

const authority = { id: "aa", subject: "Lab CA", issuer: "Lab CA", fingerprint: "AA:BB", validTo: "2030-01-01T12:00:00.000Z", expired: false, authority: true };
const empty: TrustedStatus = { supported: true, certificates: [], problem: null, restartNeeded: false, local: true, docker: false };

describe("Trusted servers in Settings", () => {
  let host: HTMLElement;
  let root: Root;
  const text = () => document.body.textContent ?? "";
  const button = (name: string) => [...document.querySelectorAll("button")].reverse().find((item) => item.textContent?.trim() === name);
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
  const click = async (name: string) => {
    await act(async () => void button(name)!.click());
    await settle();
  };
  const show = async (status: TrustedStatus) => {
    calls.trustedServers.mockResolvedValue(status);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <SettingsCardsProvider ids={["trusted-servers"]} initialHash="#trusted-servers"><TrustedServersSettings /></SettingsCardsProvider>
        </MemoryRouter>,
      );
    });
  };
  const choose = async () => {
    await act(async () => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="Add a certificate"]')!;
      Object.defineProperty(input, "files", { configurable: true, value: [new File(["data"], "ca.crt")] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();
  };

  beforeEach(() => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    calls.checkTrustedServer.mockResolvedValue({ certificates: [authority] });
    calls.addTrustedServer.mockResolvedValue({ ...empty, certificates: [authority], added: [authority] });
    calls.removeTrustedServer.mockResolvedValue(empty);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("shows the fingerprint and what an authority means before it trusts anything", async () => {
    await show(empty);
    await choose();
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("AA:BB");
    expect(dialog.textContent).toContain("every server it signed");
    await click("Cancel");
    expect(calls.addTrustedServer).not.toHaveBeenCalled();
    await choose();
    await click("Trust");
    expect(calls.addTrustedServer).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('[data-testid="trusted-row"]')).toHaveLength(1);
    expect(text()).toContain("NerdGram trusts Lab CA now");
  });

  it("asks before it removes one", async () => {
    await show({ ...empty, certificates: [authority] });
    await click("Remove");
    expect(calls.removeTrustedServer).not.toHaveBeenCalled();
    await click("Remove");
    expect(calls.removeTrustedServer).toHaveBeenCalledWith("aa");
    expect(text()).toContain("no longer trusted");
  });

  it("says that an empty list can be managed later", async () => {
    await show(empty);
    expect(text()).toContain("you can remove them at any time");
    await choose();
    await click("Trust");
    expect(document.querySelector('[data-testid="trusted-empty"]')).toBeNull();
  });

  it("works in Docker as it does on Node.js when the browser is local", async () => {
    await show({ ...empty, docker: true, certificates: [authority] });
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
    expect(button("Remove")).toBeDefined();
    expect(text()).not.toContain("docker exec");
  });

  it.each([[true, "docker restart nerdgram1337"], [false, "npm restart"]])("gives the restart command when a removal needs one (Docker: %s)", async (docker, command) => {
    await show({ ...empty, docker, restartNeeded: true });
    expect(document.querySelector('[data-testid="trusted-restart-notice"] pre')?.textContent).toBe(command);
  });

  it("says why a file was refused", async () => {
    calls.checkTrustedServer.mockRejectedValue(new Error("Lab CA signed this certificate."));
    await show(empty);
    await choose();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Lab CA signed this certificate.");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("gives commands in Docker, and no controls on another machine", async () => {
    await show({ ...empty, local: false, docker: true, certificates: [{ ...authority, expired: true }] });
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(button("Remove")).toBeUndefined();
    expect(text()).toContain("docker exec -i nerdgram1337 nerdgram trust add - --yes < certificate.pem");
    expect(text()).toContain("docker exec nerdgram1337 nerdgram trust remove aa");
    expect(text()).toContain("NERDGRAM_LOOPBACK_PUBLISH");
    expect(text()).toContain("Expired");
  });
});
