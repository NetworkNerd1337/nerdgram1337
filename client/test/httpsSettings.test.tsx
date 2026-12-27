/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsSettings } from "../src/components/HttpsSettings";
import { SettingsCardsProvider } from "../src/components/SettingsCard";
import { createCommand, parseGuideNames, trustCommands } from "../src/lib/httpsGuide";
import { certificateCovers, switchedAddress } from "../src/lib/httpsSwitch";
import type { HttpsStatus } from "../src/types";

const calls = vi.hoisted(() => ({ https: vi.fn(), checkCertificate: vi.fn(), saveCertificate: vi.fn(), removeCertificate: vi.fn() }));
vi.mock("../src/api", () => ({ api: calls }));

const certificate = {
  subject: "nerdgram.example", issuer: "Lab CA", names: ["nerdgram.example", "10.0.0.5"], validFrom: "2026-01-01T12:00:00.000Z",
  validTo: "2028-01-01T12:00:00.000Z", selfSigned: false, fingerprint: "AA", expired: false, expiresSoon: false, daysLeft: 400,
};
const off: HttpsStatus = { active: false, source: null, certificate: null, renewalProblem: null, disabled: null, local: true, docker: false, needsAllowing: [] };
const on: HttpsStatus = { ...off, active: true, source: "settings", certificate };

describe("HTTPS in Settings", () => {
  let host: HTMLElement;
  let root: Root;
  const goTo = vi.fn();
  const text = () => document.body.textContent ?? "";
  const button = (name: string) => [...document.querySelectorAll("button")].reverse().find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
  const click = async (element: HTMLElement | undefined) => act(async () => void element!.click());
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
  const choose = async (label: string, name: string) =>
    act(async () => {
      const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
      Object.defineProperty(input, "files", { configurable: true, value: [new File(["data"], name)] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  const show = async (status: HttpsStatus) => {
    calls.https.mockResolvedValue(status);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <SettingsCardsProvider ids={["https"]} initialHash="#https"><HttpsSettings goTo={goTo} /></SettingsCardsProvider>
        </MemoryRouter>,
      );
    });
  };

  beforeEach(() => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    calls.checkCertificate.mockResolvedValue({ certificate, needsAllowing: ["nerdgram.example"] });
    calls.saveCertificate.mockResolvedValue(on);
    calls.removeCertificate.mockResolvedValue(off);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("needs all three files, shows what the certificate says, and only then turns HTTPS on", async () => {
    await show(off);
    expect(button("Check and turn on")!.disabled).toBe(true);
    await choose("Identity certificate", "server.crt");
    await choose("Private key", "server.key");
    expect(button("Check and turn on")!.disabled).toBe(true);
    await choose("CA certificate", "ca.crt");
    expect(text()).toContain("server.key");
    await click(button("Check and turn on"));
    await settle();
    expect(calls.checkCertificate).toHaveBeenCalledWith({ certificate: btoa("data"), key: btoa("data"), ca: btoa("data") });
    const dialog = document.querySelector(".modal")!;
    expect(dialog.textContent).toContain("Lab CA");
    expect(dialog.textContent).toContain("NERDGRAM_ALLOWED_HOSTS");
    expect(dialog.textContent).toContain("does not list");
    expect(calls.saveCertificate).not.toHaveBeenCalled();
    await click(button("Turn on HTTPS"));
    await settle();
    expect(calls.saveCertificate).toHaveBeenCalledOnce();
    expect(goTo.mock.calls[0]![0]).toMatch(/^https:\/\/.*\/settings#https$/);
  });

  it("saves nothing after Cancel, and shows a refusal", async () => {
    await show(off);
    const pfx = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')][1]!;
    await click(pfx);
    await choose("PFX file", "server.pfx");
    await click(button("Check and turn on"));
    await settle();
    await click(button("Cancel"));
    await settle();
    expect(calls.saveCertificate).not.toHaveBeenCalled();
    calls.checkCertificate.mockRejectedValueOnce(new Error("Check its password."));
    await click(button("Check and turn on"));
    await settle();
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Check its password.");
  });

  it("shows expiry, and asks before it turns off", async () => {
    await show({ ...on, certificate: { ...certificate, expiresSoon: true, daysLeft: 12 } });
    expect(document.querySelector('[data-testid="https-status"]')!.textContent).toContain("Expires in 12 days");
    expect(document.querySelector(".settings-card-badge")!.textContent).toBe("Expires soon");
    await click(button("Turn off HTTPS"));
    await settle();
    expect(calls.removeCertificate).not.toHaveBeenCalled();
    await click(button("Turn off HTTPS"));
    await settle();
    expect(calls.removeCertificate).toHaveBeenCalledOnce();
    expect(goTo.mock.calls[0]![0]).toMatch(/^http:\/\//);
  });

  it("offers no upload where it cannot be used", async () => {
    await show({ ...off, local: false });
    expect(text()).toContain("only be changed on the NerdGram machine");
    expect(document.querySelector('input[type="file"]')).toBeNull();
    await act(async () => root.unmount());
    root = createRoot(host);
    await show({ ...off, docker: true });
    expect(document.querySelector('[data-testid="https-docker-steps"]')).not.toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("opens a guide with a tab for each system", async () => {
    await show(off);
    await click(button("How to get a certificate"));
    const dialog = () => document.querySelector(".https-guide")!.textContent!;
    await click(button("Windows"));
    expect(dialog()).toContain("New-SelfSignedCertificate");
    expect(dialog()).toContain("server.pfx");
    await click(button("macOS"));
    expect(dialog()).toContain("openssl");
    expect(dialog()).toContain("Never upload or share it");
    await click(button("Linux"));
    expect(dialog()).toContain("update-ca-certificates");
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(document.querySelector(".https-guide")).toBeNull();
    expect(document.activeElement).toBe(button("How to get a certificate"));
  });
});

describe("guide commands", () => {
  it("puts names in the command, and never anything else a person typed", () => {
    const parsed = parseGuideNames("NerdGram.example, 10.0.0.5 [fe80::1] $(reboot) a;b 300.1.1.1 x'y *.lab.example");
    expect(parsed.names).toEqual(["nerdgram.example", "10.0.0.5", "fe80::1", "a", "b", "*.lab.example", "localhost", "127.0.0.1", "::1"]);
    expect(parsed.invalid).toEqual(["$(reboot)", "300.1.1.1", "x'y"]);
    expect(createCommand("mac", ["a.example", "10.0.0.5", "::1"]).command).toContain("subjectAltName = DNS:a.example,IP:10.0.0.5,IP:::1");
    expect(createCommand("windows", ["a.example", "10.0.0.5"]).command).toContain("{text}DNS=a.example&IPAddress=10.0.0.5");
    expect(createCommand("linux", ["a"])).toEqual(createCommand("mac", ["a"]));
    for (const system of ["mac", "windows", "linux"] as const) expect(trustCommands(system).map((item) => item.command).join()).not.toContain("ca.key");
  });

  it("keeps the port and page when the scheme changes, and matches names", () => {
    expect(switchedAddress("http://localhost:8787/settings?x=1", true)).toBe("https://localhost:8787/settings#https");
    expect(switchedAddress("https://[::1]:8787/", false)).toBe("http://[::1]:8787/settings#https");
    expect(switchedAddress("http://nerdgram.example/", true)).toBe("https://nerdgram.example:80/settings#https");
    expect(certificateCovers(["*.lab.example"], "a.lab.example")).toBe(true);
    expect(certificateCovers(["::1"], "[::1]")).toBe(true);
    expect(certificateCovers(["*.0.0.5"], "10.0.0.5")).toBe(false);
  });
});
