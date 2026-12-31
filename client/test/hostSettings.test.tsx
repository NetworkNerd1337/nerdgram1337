/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ListenHostStatus } from "../src/api";
import { HostSettings } from "../src/components/HostSettings";
import { addressAfterRestart, changePortLines, openNetworkLines, readPort } from "../src/lib/listenAddress";

type Overrides = Partial<Omit<ListenHostStatus, "port">> & { port?: Partial<ListenHostStatus["port"]> };

function status({ port, ...overrides }: Overrides = {}): ListenHostStatus {
  return {
    saved: "127.0.0.1",
    persisted: false,
    invalid: false,
    effectiveHosts: ["127.0.0.1", "::1"],
    savedHosts: ["127.0.0.1", "::1"],
    source: "default",
    envHost: null,
    envOverrides: false,
    docker: false,
    readOnly: false,
    running: "127.0.0.1",
    restartNotice: false,
    acceptedHosts: [],
    network: null,
    container: null,
    ...overrides,
    port: { saved: 8787, persisted: false, invalid: false, running: 8787, source: "default", envPort: null, development: false, restartNotice: false, ...port },
  };
}

const docker = (container: Partial<NonNullable<ListenHostStatus["container"]>> = {}, more: Overrides = {}) =>
  status({
    docker: true,
    readOnly: true,
    envOverrides: true,
    envHost: "0.0.0.0",
    source: "env",
    effectiveHosts: ["0.0.0.0"],
    running: "0.0.0.0",
    container: { start: "compose", allowedHosts: [], ...container },
    ...more,
  });

const byTestId = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const page = { protocol: "http:", hostname: "127.0.0.1", port: "8787" };

describe("Address and port card", () => {
  let root: Root;
  let container: HTMLDivElement;
  let posts: unknown[];

  beforeEach(() => {
    posts = [];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  async function render(first: ListenHostStatus, answers: { status: number; body: unknown }[] = []) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const json = (body: unknown, code: number) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });
        if (init?.method !== "POST") return json(first, 200);
        posts.push(JSON.parse(String(init.body)));
        const next = answers.shift()!;
        return json(next.body, next.status);
      }),
    );
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(HostSettings))));
    await act(async () => undefined);
  }

  async function type(id: string, value: string) {
    const input = document.getElementById(id) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name) as HTMLButtonElement;
  const click = (name: string) =>
    act(async () => {
      button(name).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  it("shows where it listens, and no notice when nothing is waiting", async () => {
    await render(status());
    expect(container.textContent).toContain("Listening now127.0.0.1:8787 and [::1]:8787");
    expect(byTestId("host-restart-notice")).toBeNull();
    expect(byTestId("address-override")).toBeNull();
  });

  it("saves both, then links to the new address", async () => {
    await render(status(), [{ status: 200, body: status({ persisted: true, port: { saved: 8790, persisted: true, restartNotice: true } }) }]);
    await type("listen-port", "8790");
    await click("Save address and port");
    expect(posts).toEqual([{ host: "127.0.0.1", port: 8790 }]);
    const notice = byTestId("host-restart-notice")!;
    expect(notice.textContent).toContain("npm restart");
    expect(notice.querySelector("a")!.getAttribute("href")).toMatch(/:8790\/settings#host$/);
  });

  it("does not save a port that is not a number from 1024 to 65535", async () => {
    await render(status());
    for (const bad of ["80", "65536", "87a", ""]) {
      await type("listen-port", bad);
      expect(button("Save address and port").disabled).toBe(true);
    }
    expect(posts).toEqual([]);
  });

  it("asks before it saves a port that another program uses", async () => {
    const taken = { status: 409, body: { error: "Another program is using port 8790.", code: "port_in_use" } };
    const saved = { status: 200, body: status({ persisted: true, port: { saved: 8790, persisted: true, restartNotice: true } }) };
    await render(status(), [taken, taken, saved]);
    await type("listen-port", "8790");
    await click("Save address and port");
    expect(document.body.textContent).toContain("Port 8790 is in use");
    await click("Cancel");
    expect(posts).toHaveLength(1);
    expect(byTestId("host-restart-notice")).toBeNull();
    await click("Save address and port");
    await click("Save anyway");
    expect(posts.at(-1)).toEqual({ host: "127.0.0.1", port: 8790, allowTaken: true });
    expect(byTestId("host-restart-notice")).not.toBeNull();
  });

  it("says when HOST or PORT wins, and does not ask for a restart that changes nothing", async () => {
    await render(status({ saved: "192.0.2.10", persisted: true, envOverrides: true, envHost: "127.0.0.1", source: "env", port: { saved: 8790, persisted: true, envPort: "8787", source: "env" } }));
    expect(byTestId("address-override")!.textContent).toContain("HOST is set to 127.0.0.1 and PORT is set to 8787");
    expect(byTestId("host-restart-notice")).toBeNull();
  });

  it("shows Docker as information, with nothing to edit", async () => {
    await render(docker());
    expect(container.querySelectorAll("input, select, textarea")).toHaveLength(0);
    expect(button("Save address and port")).toBeUndefined();
    expect(byTestId("docker-address")!.textContent).toContain("Container port8787");
    expect(byTestId("docker-address")!.textContent).toContain("None");
    expect([...container.querySelectorAll("details")].map((item) => [item.querySelector("summary")!.textContent, item.open])).toEqual([
      ["Change the port", false],
      ["Open it to your network", false],
    ]);
    expect(container.textContent).toContain('PORT: "8790"');
    expect(container.textContent).toContain("remove the NERDGRAM_LOOPBACK_PUBLISH line");
    expect(container.textContent).toContain("docker compose up -d");
    expect(container.textContent).not.toMatch(/unset|remove the variable|docker run/i);
  });

  it("follows docker run, and lists the names it answers to", async () => {
    await render(docker({ start: "run", allowedHosts: ["192.0.2.10"] }, { network: { addresses: ["192.0.2.10"], source: "allowed-hosts" } }));
    expect(byTestId("docker-address")!.textContent).toContain("192.0.2.10");
    expect(container.textContent).toContain("Open to a network");
    expect(container.textContent).toContain("Change who can open it");
    expect(container.textContent).toContain("-e PORT=8790");
    expect(container.textContent).not.toContain("docker compose");
  });
});

describe("addresses and lines", () => {
  it("reads a port", () => {
    expect([" 8790 ", "1024", "65535", "1023", "0x22", "-1"].map(readPort)).toEqual([8790, 1024, 65535, null, null, null]);
  });

  it("opens the address that will work after the restart", () => {
    const port = { saved: 8790, persisted: true, restartNotice: true };
    expect(addressAfterRestart(status({ port }), page)).toBe("http://127.0.0.1:8790/settings#host");
    expect(addressAfterRestart(status({ port }), { ...page, hostname: "localhost" })).toBe("http://localhost:8790/settings#host");
    // Every address includes the one in use.
    expect(addressAfterRestart(status({ saved: "0.0.0.0", persisted: true }), page)).toBe("http://127.0.0.1:8787/settings#host");
    expect(addressAfterRestart(status({ saved: "2001:db8::1", persisted: true, port }), page)).toBe("http://[2001:db8::1]:8790/settings#host");
    // HOST wins, so the address stays.
    expect(addressAfterRestart(status({ saved: "192.0.2.10", persisted: true, envOverrides: true, port }), page)).toBe("http://127.0.0.1:8790/settings#host");
  });

  it("uses one number in all three places", () => {
    expect(changePortLines(8790, "localhost").compose.map((item) => item.command)).toEqual(['- "127.0.0.1:8790:8790"', 'PORT: "8790"']);
    expect(changePortLines(8790, "192.0.2.10").run.command).toBe("-p 192.0.2.10:8790:8790 -e PORT=8790");
    expect(changePortLines(8790, "lab.example").run.command).toContain("<lan-ip>:8790:8790");
    expect(openNetworkLines(8790, "https:").compose[1]!.command).toBe("NERDGRAM_ALLOWED_HOSTS=<lan-ip>\nNERDGRAM_CORS_ORIGINS=https://<lan-ip>:8790");
  });
});
