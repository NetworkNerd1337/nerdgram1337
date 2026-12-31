import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { networkAccess } from "../src/networkAccess.js";
import { makeTempDataDir } from "./helpers.js";

const base = { bindHosts: ["127.0.0.1", "::1"], envHost: undefined, allowedHosts: [] as string[], docker: false };
const interfaceAddresses = ["192.0.2.10", "2001:db8::10"];

describe("networkAccess", () => {
  it.each([
    ["the default bind", {}],
    ["another loopback address", { bindHosts: ["127.0.0.2"] }],
    ["loopback names only", { allowedHosts: ["localhost", "127.0.0.1:8787", ""] }],
    ["a container, which always listens on every address", { docker: true, bindHosts: ["0.0.0.0"], envHost: "0.0.0.0" }],
  ])("is null for %s", (_name, over) => {
    expect(networkAccess({ ...base, interfaceAddresses, ...over })).toBeNull();
  });

  it.each([
    ["a saved address", { bindHosts: ["192.0.2.10"] }, { addresses: ["192.0.2.10"], source: "host-setting" }],
    ["HOST", { bindHosts: ["192.0.2.10"], envHost: "192.0.2.10" }, { addresses: ["192.0.2.10"], source: "host-env" }],
    ["every interface", { bindHosts: ["0.0.0.0"], envHost: "0.0.0.0" }, { addresses: ["192.0.2.10"], source: "host-env" }],
    ["every interface with IPv6 only", { bindHosts: ["::"], interfaceAddresses: ["2001:db8::10"] }, { addresses: ["2001:db8::10"], source: "host-setting" }],
    ["every interface and no address", { bindHosts: ["0.0.0.0"], interfaceAddresses: [] }, { addresses: [], source: "host-setting" }],
    ["a proxy's name", { allowedHosts: ["Nerdgram.example", "nerdgram.example"] }, { addresses: ["nerdgram.example"], source: "allowed-hosts" }],
    ["a container with an allowed address", { docker: true, bindHosts: ["0.0.0.0"], allowedHosts: ["192.0.2.20"] }, { addresses: ["192.0.2.20"], source: "allowed-hosts" }],
  ])("reports %s", (_name, over, expected) => {
    expect(networkAccess({ ...base, interfaceAddresses, ...over })).toEqual(expected);
  });
});

describe("the sync answers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [["192.0.2.10"], { addresses: ["192.0.2.10"], source: "host-setting" }],
    [["127.0.0.1", "::1"], null],
  ])("carry it for %j", async (bindHosts, expected) => {
    vi.stubEnv("HOST", "");
    vi.stubEnv("NERDGRAM_ALLOWED_HOSTS", "");
    vi.stubEnv("NERDGRAM_INSTALL", "git");
    const temp = await makeTempDataDir();
    const server = http.createServer(createApp({ mode: "production", port: 8787, bindHosts }));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const { port } = server.address() as AddressInfo;
      for (const path of ["status", "summary"]) {
        const answer = await new Promise<string>((resolve, reject) => {
          http
            .get({ port, host: "127.0.0.1", path: `/api/sync/${path}`, headers: { Host: "127.0.0.1:8787" } }, (res) => {
              let body = "";
              res.on("data", (chunk) => (body += String(chunk)));
              res.on("end", () => resolve(body));
            })
            .on("error", reject);
        });
        expect((JSON.parse(answer) as { network: unknown }).network).toEqual(expected);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await temp.cleanup();
    }
  });
});
