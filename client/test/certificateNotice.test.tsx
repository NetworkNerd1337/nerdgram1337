/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CertificateNotice } from "../src/components/CertificateNotice";
import { certificateNoticeText } from "../src/lib/certificateNotice";
import type { HttpsExpiry } from "../src/types";

const calls = vi.hoisted(() => ({ httpsExpiry: vi.fn() }));
vi.mock("../src/api", () => ({ api: calls }));

const warning = { fingerprint: "AA", validTo: "2027-03-01T00:00:00.000Z", daysLeft: 45, expired: false, source: "settings" as const, autoRenewFailed: false };
const due = (checkedAt: string, more = {}): HttpsExpiry => ({ checkedAt, local: true, warning: { ...warning, ...more } });

describe("certificate notice", () => {
  let host: HTMLElement;
  let root: Root;
  const load = async (path = "/") => {
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(<MemoryRouter initialEntries={[path]}><CertificateNotice /></MemoryRouter>));
  };
  const dismiss = () => act(async () => host.querySelector<HTMLButtonElement>("button")!.click());

  beforeEach(() => {
    localStorage.clear();
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.clearAllMocks();
  });

  it("stays dismissed until the next check, and goes away only when the certificate is replaced", async () => {
    calls.httpsExpiry.mockResolvedValue(due("2027-01-15T00:00:00.000Z"));
    await load();
    expect(host.textContent).toContain("expires in 45 days");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("/settings#https");
    await dismiss();
    expect(host.textContent).toBe("");
    await load();
    expect(host.textContent).toBe("");

    calls.httpsExpiry.mockResolvedValue(due("2027-01-15T12:00:00.000Z", { daysLeft: 44 }));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(host.textContent).toContain("expires in 44 days");

    calls.httpsExpiry.mockResolvedValue({ checkedAt: "2027-01-15T13:00:00.000Z", local: true, warning: null });
    await load();
    expect(host.textContent).toBe("");
  });

  it("is on the dashboard only, and stays quiet when the server cannot be reached", async () => {
    calls.httpsExpiry.mockResolvedValue(due("a"));
    await load("/settings");
    expect(calls.httpsExpiry).not.toHaveBeenCalled();
    calls.httpsExpiry.mockRejectedValue(new Error("offline"));
    await load();
    expect(host.textContent).toBe("");
  });

  it("says what to do for each kind of certificate", () => {
    expect(certificateNoticeText(due("a", { daysLeft: 1 }))).toContain("in 1 day. Renew or replace it in Settings");
    expect(certificateNoticeText(due("a", { daysLeft: 0 }))).toContain("expires today");
    expect(certificateNoticeText(due("a", { expired: true }))).toContain("has expired");
    expect(certificateNoticeText({ ...due("a"), local: false })).toContain("on the NerdGram machine");
    expect(certificateNoticeText(due("a", { source: "environment" }))).toContain("Replace the certificate files");
    expect(certificateNoticeText(due("a", { autoRenewFailed: true }))).toContain("Automatic renewal did not work. Settings says why");
  });
});
