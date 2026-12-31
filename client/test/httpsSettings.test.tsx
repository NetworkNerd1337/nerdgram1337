import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
import { createCommand, parseGuideNames, requestCommand, trustCommands } from "../src/lib/httpsGuide";
import { certificateCovers, switchedAddress } from "../src/lib/httpsSwitch";
import type { HttpsStatus } from "../src/types";

const calls = vi.hoisted(() => ({ https: vi.fn(), checkCertificate: vi.fn(), saveCertificate: vi.fn(), removeCertificate: vi.fn(), generateCertificate: vi.fn(), setAutoRenew: vi.fn(), createSigningRequest: vi.fn(), deleteSigningRequest: vi.fn() }));
vi.mock("../src/api", () => ({ api: calls }));

const certificate = {
  subject: "nerdgram.example", issuer: "Lab CA", names: ["nerdgram.example", "10.0.0.5"], validFrom: "2026-01-01T12:00:00.000Z",
  validTo: "2028-01-01T12:00:00.000Z", selfSigned: false, fingerprint: "AA", caution: null, expired: false, expiresSoon: false, daysLeft: 400,
};
const off: HttpsStatus = { active: false, source: null, certificate: null, generated: null, renewalProblem: null, autoRenewProblem: null, disabled: null, local: true, docker: false, dockerStart: null, needsAllowing: [], needsAddress: [], suggestedNames: [], request: null, canRequest: true };
const manual = { autoRenew: false, renewsAt: "2027-12-22T12:00:00.000Z" };
const on: HttpsStatus = { ...off, active: true, source: "settings", certificate };

describe("HTTPS in Settings", () => {
  let host: HTMLElement;
  let root: Root;
  const goTo = vi.fn();
  const text = () => document.body.textContent ?? "";
  const button = (name: string) => [...document.querySelectorAll("button")].reverse().find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
  const click = async (element: HTMLElement | undefined) => act(async () => void element!.click());
  const way = (title: string) => [...document.querySelectorAll<HTMLElement>(".https-choice")].find((item) => item.querySelector("strong")?.textContent === title);
  const pick = (title: string) => click(way(title)?.querySelector<HTMLInputElement>("input") ?? undefined);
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
    calls.checkCertificate.mockResolvedValue({ certificate, needsAllowing: ["nerdgram.example"], needsAddress: ["10.0.0.5"] });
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
    expect(button("Check and turn on")).toBeUndefined();
    await pick("I already have a certificate");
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
    await pick("I already have a certificate");
    await click([...document.querySelectorAll<HTMLInputElement>('.https-kind input[type="radio"]')][1]);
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

  it("warns about a key that some browsers cannot use before it is turned on", async () => {
    calls.checkCertificate.mockResolvedValueOnce({ certificate: { ...certificate, caution: "Chrome cannot open it." }, needsAllowing: [], needsAddress: [] });
    await show(off);
    await pick("I already have a certificate");
    for (const name of ["Identity certificate", "Private key", "CA certificate"]) await choose(name, "a.pem");
    await click(button("Check and turn on"));
    await settle();
    expect(document.querySelector(".modal .https-note")!.textContent).toBe("Chrome cannot open it.");
    await click(button("Cancel"));
    await settle();
    expect(calls.saveCertificate).not.toHaveBeenCalled();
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

  it("makes a certificate with no upload, and says that browsers will warn", async () => {
    calls.generateCertificate.mockResolvedValue({ ...on, generated: { keySize: 8192, ...manual } });
    await show({ ...off, suggestedNames: ["10.0.0.5"] });
    await pick("Quick setup");
    expect(document.querySelector('input[type="file"]')).toBeNull();
    const names = document.querySelector<HTMLInputElement>(".https-generate input")!;
    expect(names.value).toBe("10.0.0.5");
    const type = (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(names, value);
        names.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type("bad!");
    expect(button("Make and turn on")!.disabled).toBe(true);
    await type("Nerdgram.example, 10.0.0.5");
    const size = document.querySelector<HTMLSelectElement>(".https-generate select")!;
    expect(size.value).toBe("4096");
    await act(async () => {
      size.value = "8192";
      size.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(button("Make and turn on"));
    await settle();
    expect(document.querySelector(".modal")!.textContent).toContain("warns the first time");
    expect(calls.generateCertificate).not.toHaveBeenCalled();
    await click(button("Turn on HTTPS"));
    await settle();
    expect(calls.generateCertificate).toHaveBeenCalledWith(["nerdgram.example", "10.0.0.5"], 8192, false);
    expect(goTo.mock.calls[0]![0]).toMatch(/^https:/);
  });

  it("renews a generated certificate with the same names and key size", async () => {
    calls.generateCertificate.mockResolvedValue(on);
    const made = { ...on, generated: { keySize: 3072, ...manual }, certificate: { ...certificate, selfSigned: true, names: ["nerdgram.example", "localhost", "127.0.0.1", "::1"] } };
    await show(made);
    expect(document.querySelector('a[href="/api/https/certificate"]')).not.toBeNull();
    await click(button("Replace certificate"));
    expect(document.querySelector<HTMLInputElement>(".https-generate input")!.value).toBe("nerdgram.example");
    await click(button("Cancel"));
    await click(button("Renew certificate"));
    await settle();
    expect(document.querySelector(".modal")!.textContent).toContain("warns again");
    await click(button("Renew certificate"));
    await settle();
    expect(calls.generateCertificate).toHaveBeenCalledWith(["nerdgram.example"], 3072, false);
    // The page loads again, so the browser can ask about the new certificate.
    expect(goTo).toHaveBeenCalledOnce();
  });

  it("offers automatic renewal only for a certificate that NerdGram made", async () => {
    const box = () => document.querySelector<HTMLInputElement>(".https-auto-renew input");
    const state = () => document.querySelector('[data-testid="https-status"]')!.textContent;
    await show(on);
    expect(box()).toBeNull();
    await again();
    // Not on another computer, where nothing can be changed.
    await show({ ...on, local: false, generated: { keySize: 4096, ...manual } });
    expect(box()).toBeNull();
    await again();

    const ending = { ...on, generated: { keySize: 4096, ...manual }, certificate: { ...certificate, expiresSoon: true, daysLeft: 40 } };
    await show(ending);
    expect(box()!.checked).toBe(false);
    expect(state()).toContain("Expires in 40 days");
    const renewing = { ...ending, generated: { ...ending.generated, autoRenew: true } };
    calls.setAutoRenew.mockResolvedValue(renewing);
    await click(box()!);
    await settle();
    expect(calls.setAutoRenew).toHaveBeenCalledWith(true);
    expect(box()!.checked).toBe(true);
    expect(state()).toContain("NerdGram renews it on");
    expect(document.querySelector(".settings-card-badge")).toBeNull();
    await again();

    await show({ ...renewing, autoRenewProblem: "The disk is full." });
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("The disk is full. NerdGram tries again every hour");
    expect(document.querySelector(".settings-card-badge")!.textContent).toBe("Expires soon");
  });

  it("can turn automatic renewal on while it makes the certificate", async () => {
    calls.generateCertificate.mockResolvedValue(on);
    await show(off);
    await pick("Quick setup");
    await click(document.querySelector<HTMLInputElement>(".https-auto-renew input")!);
    await click(button("Make and turn on"));
    await settle();
    expect(document.querySelector(".modal")!.textContent).toContain("Automatic, 10 days before it ends");
    await click(button("Turn on HTTPS"));
    await settle();
    expect(calls.generateCertificate).toHaveBeenCalledWith([], 4096, true);
  });

  const request = {
    id: "r1", createdAt: "2026-12-30T12:00:00.000Z", names: ["nerdgram.example"], keySize: 4096, subject: { organization: "Lab" }, csr: "CSR TEXT", damaged: false as const,
  };
  const panel = () => document.querySelector('[data-testid="https-request"]');

  it("creates a signing request from the names a person typed, and nothing else", async () => {
    calls.createSigningRequest.mockResolvedValue({ ...off, request });
    await show({ ...off, suggestedNames: ["10.0.0.5", "nerdgram.example"] });
    await pick("Have an authority sign one");
    const inputs = [...document.querySelectorAll<HTMLInputElement>('[data-testid="https-request-form"] input')];
    expect(inputs[0]!.value).toBe("nerdgram.example");
    const type = (input: HTMLInputElement, value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type(inputs[0]!, "");
    expect(button("Create signing request")!.disabled).toBe(true);
    await type(inputs[0]!, "a.example, b.example");
    await type(inputs[4]!, "1");
    expect(button("Create signing request")!.disabled).toBe(true);
    await type(inputs[4]!, "US");
    await click(button("Create signing request"));
    await settle();
    expect(calls.createSigningRequest).toHaveBeenCalledWith({ names: ["a.example", "b.example"], keySize: 4096, organization: "", city: "", state: "", country: "US" });
    expect(panel()!.textContent).toContain("Waiting for a signed certificate");
    expect(document.querySelector('[data-testid="https-request-form"]')).toBeNull();
  });

  it("installs the signed certificate without a key, and says what the authority left out", async () => {
    calls.checkCertificate.mockResolvedValueOnce({ certificate, needsAllowing: [], needsAddress: [], missingNames: ["b.example"], chainMissing: true });
    await show({ ...off, request });
    expect(panel()!.querySelector('a[href="/api/https/request"]')).not.toBeNull();
    expect(document.querySelector('input[aria-label="Private key"]')).toBeNull();
    expect(button("Check and install")!.disabled).toBe(true);
    await choose("Signed certificate", "signed.crt");
    await click(button("Check and install"));
    await settle();
    const upload = { request: true, certificate: btoa("data") };
    expect(calls.checkCertificate).toHaveBeenCalledWith(upload);
    const dialog = document.querySelector(".modal")!.textContent;
    expect(dialog).toContain("You asked for b.example");
    expect(dialog).toContain("No CA certificate came with it");
    await click(button("Turn on HTTPS"));
    await settle();
    expect(calls.saveCertificate).toHaveBeenCalledWith(upload);
    expect(goTo).toHaveBeenCalledOnce();
  });

  it("asks before it deletes a request, and still takes another certificate", async () => {
    calls.deleteSigningRequest.mockResolvedValue(off);
    await show({ ...off, request });
    await click(button("Use another certificate"));
    expect(document.querySelectorAll(".https-choice")).toHaveLength(3);
    expect(way("Have an authority sign one")).toBeUndefined();
    await click(button("Cancel"));
    await click(button("Delete request"));
    await settle();
    expect(document.querySelector(".modal")!.textContent).toContain("never be installed");
    expect(calls.deleteSigningRequest).not.toHaveBeenCalled();
    await click(button("Delete request"));
    await settle();
    expect(calls.deleteSigningRequest).toHaveBeenCalledWith("r1");
    expect(panel()).toBeNull();
  });

  it("shows a request elsewhere without its actions, and offers none where a key cannot be kept", async () => {
    await show({ ...off, local: false, request: { ...request, csr: null } });
    expect(panel()!.textContent).toContain("only on the NerdGram machine");
    expect(panel()!.querySelector("button, a, input")).toBeNull();
    await again();
    await show({ ...off, request: { id: "damaged", damaged: true } });
    expect(panel()!.textContent).toContain("cannot be read");
    expect(button("Delete request")).toBeDefined();
    await again();
    await show({ ...off, canRequest: false });
    await pick("Have an authority sign one");
    expect(button("Create signing request")).toBeUndefined();
    await click(button("Open the guide"));
    expect(document.querySelector(".https-guide")!.textContent).toContain("request.csr");
    expect(document.querySelector(".https-guide")!.textContent).toContain("NERDGRAM_TLS_KEY");
  });

  const again = async () => {
    await act(async () => root.unmount());
    root = createRoot(host);
  };

  it("opens restart steps only when a restart is needed, with this install's own names", async () => {
    await show(off);
    const help = () => document.querySelector<HTMLDetailsElement>(".https-restart")!;
    expect(help().open).toBe(false);
    expect(help().textContent).toContain("No restart");
    // Below the choices, so it is not the first thing a person reads.
    expect(document.querySelector(".https-choices")!.compareDocumentPosition(help()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await again();
    await show({ ...on, needsAllowing: ["nerdgram.example", "bad;name"] });
    expect(help().open).toBe(true);
    expect(help().textContent).toContain('NERDGRAM_ALLOWED_HOSTS="nerdgram.example"');
    expect(help().textContent).toContain("npm start");
    expect(help().textContent).not.toContain("bad;name");
    expect(help().textContent).not.toContain("docker");
  });

  it("tells each kind of container how to use new settings", async () => {
    const commands = () => [...document.querySelectorAll(".https-restart pre")].map((item) => item.textContent);
    await show({ ...off, docker: true, local: false, dockerStart: "compose" });
    expect(document.querySelector<HTMLDetailsElement>(".https-restart")!.open).toBe(false);
    expect(document.querySelector(".https-restart summary")!.textContent).toBe("How to restart NerdGram");
    expect(document.querySelector(".https-restart")!.textContent).toContain("keeps its old settings");
    expect(commands()).toEqual(["docker compose up -d", "docker compose restart"]);
    await again();
    await show({ ...off, docker: true, local: false, dockerStart: "podman" });
    expect(commands()).toEqual(["podman stop nerdgram1337 && podman rm nerdgram1337", "podman restart nerdgram1337"]);
    await again();
    await show({ ...off, docker: true, local: false, dockerStart: "unknown" });
    expect(commands()).toHaveLength(4);
  });

  it("offers no upload where it cannot be used", async () => {
    await show({ ...off, local: false });
    expect(text()).toContain("only be changed on the NerdGram machine");
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(document.querySelector(".https-choices")).toBeNull();
    expect(button("How to make your own CA")).toBeDefined();
  });

  it("works in a container for a browser on its host as it does without one", async () => {
    await show({ ...off, docker: true, dockerStart: "compose" });
    expect(document.querySelector(".https-restart summary")!.textContent).toBe("Do I need to restart NerdGram?");
    await pick("Quick setup");
    expect(button("Make and turn on")).toBeDefined();
    await pick("I already have a certificate");
    expect(document.querySelectorAll('input[type="file"]').length).toBeGreaterThan(0);
    await pick("No browser warnings");
    await click(button("Open the guide"));
    expect(document.querySelector(".https-guide")!.textContent).not.toContain("NERDGRAM_TLS_CERT");
    await click(button("Done"));
    await pick("Have an authority sign one");
    expect(button("Create signing request")).toBeDefined();
    expect(document.querySelector('[data-testid="https-docker-steps"]')).toBeNull();
  });

  it("gives the commands to a browser that may not change a container's certificate", async () => {
    const commands = () => [...document.querySelectorAll('[data-testid="https-docker-manage"] pre')].map((item) => item.textContent);
    const far = { ...on, docker: true, local: false, dockerStart: "run" as const };
    await show({ ...far, generated: { keySize: 4096, ...manual } });
    expect(document.querySelector(".https-choices")).toBeNull();
    expect(button("Turn off HTTPS")).toBeUndefined();
    expect(commands()).toEqual(["renew", "auto-renew on", "off"].map((item) => `docker exec nerdgram1337 nerdgram https ${item}`));
    await again();
    await show(far);
    expect(commands()).toEqual(["docker exec nerdgram1337 nerdgram https off --yes"]);
    await again();
    await show({ ...far, source: "environment" });
    expect(commands()).toEqual([]);
  });

  it("points to Address and port when the certificate covers an address that is not used yet", async () => {
    const next = () => document.querySelector('[data-testid="https-address-next"]');
    await show({ ...on, needsAddress: ["10.0.0.5"] });
    expect(next()!.textContent).toContain("10.0.0.5");
    expect(next()!.querySelector("a")!.getAttribute("href")).toContain("#host");
    expect(next()!.textContent).not.toContain("terminal");
    // Nothing to set in a terminal, so the restart help stays closed.
    expect(document.querySelector<HTMLDetailsElement>(".https-restart")!.open).toBe(false);
    await again();
    await show({ ...on, docker: true, generated: { keySize: 4096, ...manual }, needsAddress: ["10.0.0.5"] });
    expect(next()!.textContent).toContain("choose Renew automatically first");
  });

  it("asks the same question in Docker for any other browser, with the steps for the host", async () => {
    await show({ ...off, docker: true, local: false, canRequest: true });
    const steps = () => document.querySelector('[data-testid="https-docker-steps"]')?.textContent;
    await pick("Quick setup");
    expect(way("Quick setup")!.textContent).toContain("docker exec nerdgram1337 nerdgram https make <lan-ip> --auto-renew");
    expect(button("Make and turn on")).toBeUndefined();
    expect(steps()).toBeUndefined();
    await pick("No browser warnings");
    expect(steps()).toContain("trust the CA certificate once");
    await click(button("Open the guide"));
    expect(document.querySelector(".https-guide")!.textContent).toContain("NERDGRAM_TLS_CERT");
    await click(button("Done"));
    await pick("I already have a certificate");
    expect(steps()).toContain("NERDGRAM_TLS_KEY=/certs/server.key");
    await pick("Have an authority sign one");
    expect(steps()).toContain("NERDGRAM_TLS_KEY=/certs/request.key");
    await click(button("Open the guide"));
    expect(document.querySelector(".https-guide")!.textContent).toContain("Mount the folder");
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("shows the steps of one choice at a time, and no choices once HTTPS is on", async () => {
    await show(off);
    expect(document.querySelector(".https-choice-body")).toBeNull();
    for (const title of ["Quick setup", "No browser warnings", "I already have a certificate", "Have an authority sign one"]) {
      await pick(title);
      expect(document.querySelectorAll(".https-choice-body")).toHaveLength(1);
      expect(way(title)!.querySelector(".https-choice-body")).not.toBeNull();
    }
    await again();
    await show(on);
    expect(document.querySelector(".https-choices")).toBeNull();
    expect(text()).toContain("Lab CA");
    await click(button("Replace certificate"));
    expect(document.querySelectorAll(".https-choice")).toHaveLength(4);
    await pick("I already have a certificate");
    await click(button("Cancel"));
    expect(document.querySelector(".https-choices")).toBeNull();
    // The next time starts with the question again.
    await click(button("Replace certificate"));
    expect(document.querySelector(".https-choice-body")).toBeNull();
  });

  it("keeps the guides when variables name the files", async () => {
    await show({ ...on, source: "environment" });
    expect(document.querySelector(".https-choices")).toBeNull();
    await click(button("How to make a signing request"));
    expect(document.querySelector(".https-guide")!.textContent).toContain("restart NerdGram");
    await click(button("Done"));
    await click(button("How to make your own CA"));
    expect(document.querySelector(".https-guide")!.textContent).toContain("within a minute");
  });

  it("opens a guide with a tab for each system", async () => {
    await show(off);
    await pick("No browser warnings");
    await click(button("Open the guide"));
    const dialog = () => document.querySelector(".https-guide")!.textContent!;
    await click(button("Windows"));
    expect(dialog()).toContain("New-SelfSignedCertificate");
    expect(dialog()).toContain("server.pfx");
    await click(button("macOS"));
    expect(dialog()).toContain("openssl");
    expect(dialog()).toContain("Never upload or share it");
    await click(button("Linux"));
    expect(dialog()).toContain("update-ca-certificates");
    const size = document.querySelector<HTMLSelectElement>(".https-guide select")!;
    expect(size.value).toBe("4096");
    await act(async () => {
      size.value = "8192";
      size.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog()).toContain("rsa:8192");
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(document.querySelector(".https-guide")).toBeNull();
    expect(document.activeElement).toBe(button("Open the guide"));
  });
});

describe("guide commands", () => {
  it("prints the same commands in the documentation", () => {
    const docs = readFileSync(resolve("../docs/https.md"), "utf8");
    const { names } = parseGuideNames("nerdgram.example, 192.168.1.10");
    for (const system of ["mac", "windows"] as const) expect(docs).toContain(createCommand(system, names).command);
    expect(docs).toContain(requestCommand(["nerdgram.example"]).command);
    for (const system of ["mac", "windows", "linux"] as const) {
      for (const item of trustCommands(system)) expect(docs).toContain(item.command);
    }
  });

  it("puts names in the command, and never anything else a person typed", () => {
    const parsed = parseGuideNames("NerdGram.example, 10.0.0.5 [fe80::1] $(reboot) a;b 300.1.1.1 x'y *.lab.example");
    expect(parsed.names).toEqual(["nerdgram.example", "10.0.0.5", "fe80::1", "a", "b", "*.lab.example", "localhost", "127.0.0.1", "::1"]);
    expect(parsed.invalid).toEqual(["$(reboot)", "300.1.1.1", "x'y"]);
    expect(createCommand("mac", ["a.example", "10.0.0.5", "::1"]).command).toContain("subjectAltName = DNS:a.example,IP:10.0.0.5,IP:::1");
    expect(createCommand("windows", ["a.example", "10.0.0.5"]).command).toContain("{text}DNS=a.example&IPAddress=10.0.0.5");
    expect(createCommand("mac", ["a"]).command.match(/rsa:4096/g)).toHaveLength(2);
    expect(createCommand("windows", ["a"], 8192).command.match(/-KeyLength 8192/g)).toHaveLength(2);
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
