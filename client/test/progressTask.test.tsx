/**
 * @vitest-environment happy-dom
 */
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useProgressTask, type RunProgress } from "../src/hooks/useProgressTask";
import { buildConfigRefs, buildConfigRefsWork, refsToTree } from "../src/lib/configRefs";
import { countConfigNodes, parseConfig, parseConfigWork } from "../src/lib/configTree";
import { finishWork, workInSlices, type Work } from "../src/lib/longWork";

let root: Root | null = null;
const leave = () => {
  act(() => root?.unmount());
  root = null;
};
afterEach(() => {
  leave();
  document.body.innerHTML = "";
});

const dialog = () => document.querySelector('[role="dialog"]');
const bar = () => document.querySelector('[role="progressbar"]');
const waitFor = (check: () => void) => vi.waitFor(check, { timeout: 5_000, interval: 10 });
const mount = () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<Host />));
  return host.querySelector("button") as HTMLButtonElement;
};

function* slow(parts: number): Work<string> {
  for (let index = 0; index < parts; index += 1) {
    const until = performance.now() + 45;
    while (performance.now() < until);
    yield index / parts;
  }
  return "read";
}

let run: RunProgress;
function Host() {
  const task = useProgressTask();
  useEffect(() => {
    run = task;
  }, [task]);
  return <button type="button">Behind</button>;
}

describe("long work", () => {
  it("reports progress in order and gives the same result as doing it at once", async () => {
    const shares: number[] = [];
    const value = await workInSlices(slow(4), { signal: new AbortController().signal, onProgress: (share) => shares.push(share) });
    expect(value).toBe("read");
    expect(shares).toEqual([0, 0.25, 0.5, 0.75]);
    expect(finishWork(slow(1))).toBe("read");
  });

  it("stops when it is aborted", async () => {
    const abort = new AbortController();
    const work = workInSlices(slow(50), { signal: abort.signal, onProgress: () => abort.abort() });
    await expect(work).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("progress dialog", () => {
  it("shows the step and percentage, then closes and returns the focus", async () => {
    const behind = mount();
    behind.focus();
    const outcome = run("Reading the configuration", (progress) => progress.work("Reading lines", slow(8)), { now: true });
    await waitFor(() => expect(Number(bar()?.getAttribute("aria-valuenow"))).toBeGreaterThan(20));
    expect(dialog()?.getAttribute("aria-modal")).toBe("true");
    expect(dialog()?.textContent).toMatch(/^Reading the configurationReading lines\d+%Cancel$/);
    expect(document.activeElement?.textContent).toBe("Cancel");
    await expect(outcome).resolves.toEqual({ status: "done", value: "read" });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(behind);
  });

  it("shows no number for a step it cannot measure, and Escape cancels its request", async () => {
    mount();
    let signal: AbortSignal | undefined;
    const outcome = run(
      "Reading the data",
      (progress) => {
        progress.step("Finding devices and links");
        signal = progress.signal;
        return new Promise<never>((_, reject) => progress.signal.addEventListener("abort", () => reject(new Error("aborted"))));
      },
      { now: true },
    );
    await waitFor(() => expect(dialog()?.textContent).toBe("Reading the dataFinding devices and linksCancel"));
    expect(bar()?.hasAttribute("aria-valuenow")).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    await expect(outcome).resolves.toEqual({ status: "cancelled" });
    expect(signal?.aborted).toBe(true);
    expect(dialog()).toBeNull();
  });

  it("does not show a dialog for short work, and passes on its error", async () => {
    mount();
    await expect(run("Quick", async () => "ok")).resolves.toEqual({ status: "done", value: "ok" });
    await expect(run("Quick", async () => Promise.reject(new Error("No such map.")))).rejects.toThrow("No such map.");
    expect(dialog()).toBeNull();
  });

  it("has no Cancel for work that must finish, and finishes it after the page is left", async () => {
    mount();
    let finish: (value: string) => void = () => undefined;
    const outcome = run("Creating the diagram", () => new Promise<string>((resolve) => (finish = resolve)), { now: true, cancellable: false });
    await waitFor(() => expect(dialog()?.textContent).toContain("Creating the diagram"));
    expect(dialog()?.querySelector("button")).toBeNull();
    leave();
    expect(dialog()).toBeNull();
    finish("made");
    await expect(outcome).resolves.toEqual({ status: "done", value: "made" });
  });

  it("stops work when the page is left", async () => {
    mount();
    const outcome = run("Reading", (progress) => progress.work("Reading lines", slow(200)));
    leave();
    await expect(outcome).resolves.toEqual({ status: "replaced" });
  });
});

describe("large configurations", () => {
  const quick = (label: string, build: () => void) => {
    const started = performance.now();
    build();
    expect(performance.now() - started, label).toBeLessThan(8_000);
  };

  it("reports a rising share for each format", () => {
    const samples = {
      ios: "interface Vlan1\n ip access-group A in\n".repeat(800),
      "junos-set": "set interfaces ge-0/0/1 unit 0 family inet filter input A\n".repeat(1_200),
      junos: `interfaces {\n${"ge-0/0/1 {\nunit 0;\n}\n".repeat(500)}}\n`,
    } as const;
    for (const [format, text] of Object.entries(samples) as [keyof typeof samples, string][]) {
      for (const work of [parseConfigWork(text, format), buildConfigRefsWork(text, format)]) {
        const shares: number[] = [];
        for (let step = work.next(); !step.done; step = work.next()) shares.push(step.value);
        expect(shares.length, format).toBeGreaterThan(3);
        expect(Math.max(...shares)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("reads thousands of Junos set interfaces quickly", () => {
    let text = "";
    for (let index = 0; index < 20_000; index += 1) text += `set interfaces ge-0/0/${index} unit 0 family inet filter input F${index % 50}\n`;
    quick("set", () => {
      const parsed = parseConfig(text, "junos-set");
      expect(parsed.ok && countConfigNodes(parsed.document.root)).toBeGreaterThan(100_000);
      expect(buildConfigRefs(text, "junos-set").sites).toHaveLength(20_000);
    });
  });

  it("links many trunks to many VLANs quickly", () => {
    let text = "";
    for (let id = 1; id <= 2_000; id += 1) text += `vlan ${id}\n!\n`;
    for (let index = 0; index < 200; index += 1) text += `interface Ethernet${index}\n switchport trunk allowed vlan 1-4094\n!\n`;
    quick("trunks", () => {
      const report = buildConfigRefs(text, "ios");
      expect(report.sites.every((site) => site.uses.length === 2_000)).toBe(true);
      expect(refsToTree(report, "uses").children).toHaveLength(200);
    });
  });

  it("reads one block with hundreds of thousands of lines", () => {
    expect(parseConfig(`hostname a\nip access-list extended BIG\n${" remark x\n".repeat(300_000)}`).ok).toBe(true);
  });
});
