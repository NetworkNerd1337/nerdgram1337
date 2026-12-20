import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { main } from "../src/cli.js";
import { planLensRender, type LensRenderPlan } from "../src/diagramLens.js";
import { svgXmlError } from "../src/edgeLabelPadding.js";
import { closeRenderer, renderDiagram } from "../src/renderDiagram.js";
import { makeTempDataDir } from "./helpers.js";

/** Core switches to Dist over l1 and l2, and routes to Edge over l1 and l3. Edge has a second, l1-only link. */
const LAYERED = `---
nerdgram:
  layers: true
---
flowchart LR
  Core[Core] -->|Gi0/1| Dist[Dist]
  Core -->|Gi0/2| Edge[Edge]
  Core -->|Gi0/3| Edge
  %% nerdgram:tag Core l1 l2 l3 site:HQ
  %% nerdgram:tag Dist l1 l2 vlan:10
  %% nerdgram:tag Edge l1 l3
  %% nerdgram:tag Core>Dist#0 l1 l2 vlan:10
  %% nerdgram:tag Core>Edge#0 l1 l3
  %% nerdgram:tag Core>Edge#1 l1
`;

function plan(source: string, request: { lens?: string; view?: string }): LensRenderPlan | null {
  const result = planLensRender(source, request);
  if (!result.ok) throw new Error(result.error);
  return result.plan;
}

function planError(source: string, request: { lens?: string; view?: string }): string {
  const result = planLensRender(source, request);
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

describe("lens render plan", () => {
  it("is null without a lens or view", () => {
    expect(plan(LAYERED, {})).toBeNull();
    expect(plan("flowchart LR\n  A --> B\n", { lens: "", view: " " })).toBeNull();
  });

  it("dims what a lens leaves out and narrows the labels", () => {
    const switching = plan(LAYERED, { lens: "switching" })!;
    expect(switching).toMatchObject({ lens: "switching", view: "l2", name: "Switching lens" });
    expect(switching.caption).toBe("Switching lens. Parts outside it are dimmed.");
    expect(switching.labels).toEqual({ ip: "vlans", cable: false, circuit: false });
    expect(switching.dim.nodes).toEqual(["Edge"]);
    expect(switching.dim.edges).toEqual([
      { from: "Core", to: "Edge", n: 0 },
      { from: "Core", to: "Edge", n: 1 },
    ]);

    const routing = plan(LAYERED, { lens: "routing" })!;
    expect(routing.dim.nodes).toEqual(["Dist"]);
    expect(routing.dim.edges).toEqual([
      { from: "Core", to: "Dist", n: 0 },
      { from: "Core", to: "Edge", n: 1 },
    ]);

    const everything = plan(LAYERED, { lens: "everything" })!;
    expect(everything.dim).toEqual({ nodes: [], edges: [] });
    expect(everything.labels).toBeNull();
  });

  it("draws a finer view, alone or inside a lens", () => {
    const vlan = plan(LAYERED, { view: "vlan:10" })!;
    expect(vlan).toMatchObject({ lens: "everything", view: "vlan:10", name: "VLAN 10", labels: null });
    expect(vlan.dim.nodes).toEqual(["Edge"]);

    const site = plan(LAYERED, { lens: "routing", view: "site:HQ" })!;
    expect(site).toMatchObject({ lens: "routing", view: "site:HQ", name: "Site HQ" });
    expect(site.labels).toEqual({ ip: true, cable: false, circuit: false });

    expect(plan(LAYERED, { view: "l3" })!.name).toBe("L3 view");
    expect(plan(LAYERED, { lens: "physical", view: "l1" })!.name).toBe("Physical lens");
  });

  it("says what the diagram has when it cannot draw the request", () => {
    expect(planError(LAYERED, { lens: "wan" })).toBe("No link has a circuit tag. Lenses this diagram has: physical, switching, routing, everything.");
    expect(planError(LAYERED, { view: "vlan:20" })).toBe("This diagram has nothing tagged for vlan:20. Views it has: l1, l2, l3, vlan:10, site:HQ.");
    expect(planError(LAYERED, { view: "rack" })).toMatch(/^view must be l1, l2, l3, circuits, vlan:<id>/);
    expect(planError(LAYERED, { lens: "optical" })).toBe("lens must be one of physical, switching, routing, wan, everything.");
    expect(planError("flowchart LR\n  A --> B\n", { lens: "physical" })).toMatch(/need layers on/);
    expect(planError("sequenceDiagram\n  A->>B: hi\n", { lens: "physical" })).toBe("Lenses and views need a flowchart.");
  });
});

describe("lens render", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await closeRenderer();
  });

  function app() {
    return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
  }

  function opacityOf(svg: string, pattern: RegExp): string | null {
    const tag = svg.match(pattern)?.[0] ?? "";
    return /\sopacity="([^"]+)"/.exec(tag)?.[1] ?? null;
  }

  it("dims nodes, links, and link labels outside the view and captions the SVG", async () => {
    const lens = plan(LAYERED, { lens: "switching" })!;
    const rendered = await renderDiagram({ source: LAYERED, format: "svg", lens: { dim: lens.dim, caption: lens.caption } });
    const svg = rendered.body.toString("utf8");
    expect(svgXmlError(svg)).toBeNull();
    expect(svg).toMatch(/<svg[^>]*>\s*<desc>Switching lens\. Parts outside it are dimmed\.<\/desc>/);
    expect(opacityOf(svg, /<g class="node[^"]*"[^>]*data-id="Edge"[^>]*>/)).toBe("0.22");
    expect(opacityOf(svg, /<g class="node[^"]*"[^>]*data-id="Dist"[^>]*>/)).toBeNull();
    expect(opacityOf(svg, /<g class="node[^"]*"[^>]*data-id="Core"[^>]*>/)).toBeNull();
    expect(opacityOf(svg, /<g class="edge[^"]*"[^>]*data-id="L_Core_Edge_0"[^>]*>/)).toBe("0.22");
    expect(opacityOf(svg, /<g class="edge[^"]*"[^>]*data-id="L_Core_Edge_2"[^>]*>/)).toBe("0.22");
    expect(opacityOf(svg, /<g class="edge[^"]*"[^>]*data-id="L_Core_Dist_0"[^>]*>/)).toBeNull();
    expect((svg.match(/<g class="edgeLabel"[^>]*opacity="0\.22"/g) ?? []).length).toBe(2);

    const whole = (await renderDiagram({ source: LAYERED, format: "svg" })).body.toString("utf8");
    expect(whole).not.toContain('opacity="0.22"');
    expect(whole).not.toContain("<desc>");

    const png = await renderDiagram({ source: LAYERED, format: "png", lens: { dim: lens.dim, caption: lens.caption } });
    expect(png.body.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  }, 60_000);

  it("renders a lens and a view through the API, and refuses one the diagram does not have", async () => {
    const server = app();
    await request(server).put("/api/file").set("Host", "127.0.0.1:8787").set("Content-Type", "application/json").send({ path: "Core.mmd", content: LAYERED });
    const token = await request(server).post("/api/tokens").set("Host", "127.0.0.1:8787").set("Content-Type", "application/json").send({ name: "lens", scope: "read" });
    expect(token.status).toBe(201);
    const auth = { Host: "127.0.0.1:8787", Authorization: `Bearer ${token.body.token}`, "Content-Type": "application/json" };

    const posted = await request(server).post("/api/v1/render").set(auth).send({ path: "Core.mmd", format: "svg", lens: "routing" });
    expect(posted.status).toBe(200);
    expect(posted.headers["x-nerdgram-view"]).toBe("Routing%20lens");
    const postedSvg = Buffer.isBuffer(posted.body) ? posted.body.toString("utf8") : String(posted.text);
    expect(postedSvg).toContain("<desc>Routing lens. Parts outside it are dimmed.</desc>");
    expect(postedSvg).toMatch(/<g class="node[^"]*"[^>]*data-id="Dist"[^>]*opacity="0\.22"/);

    const got = await request(server).get("/api/v1/render").set(auth).query({ path: "Core.mmd", format: "png", view: "vlan:10" });
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toContain("image/png");
    expect(got.headers["x-nerdgram-view"]).toBe("VLAN%2010");

    const source = await request(server).post("/api/v1/render").set(auth).send({ source: LAYERED, format: "svg", view: "site:HQ" });
    expect(source.status).toBe(200);

    const missing = await request(server).post("/api/v1/render").set(auth).send({ path: "Core.mmd", format: "svg", lens: "wan" });
    expect(missing.status).toBe(400);
    expect(missing.body).toEqual({ error: "No link has a circuit tag. Lenses this diagram has: physical, switching, routing, everything.", code: "invalid" });

    const plain = await request(server).post("/api/v1/render").set(auth).send({ source: "flowchart LR\n  A --> B\n", format: "svg", lens: "physical" });
    expect(plain.status).toBe(400);
    expect(plain.body.error).toMatch(/need layers on/);

    const whole = await request(server).post("/api/v1/render").set(auth).send({ path: "Core.mmd", format: "svg" });
    expect(whole.status).toBe(200);
    expect(whole.headers["x-nerdgram-view"]).toBeUndefined();
  }, 60_000);

  it("renders a lens from the CLI on this computer and says which view it wrote", async () => {
    const work = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-lens-"));
    try {
      const file = path.join(work, "Core.mmd");
      await fs.writeFile(file, LAYERED);
      const stdout: string[] = [];
      const stderr: string[] = [];
      const io = { stdout: (chunk: string) => stdout.push(chunk), stderr: (chunk: string) => stderr.push(chunk), env: {} };
      const output = path.join(work, "Core-l2.svg");
      expect(await main(["render", file, "-o", output, "--lens", "switching"], io)).toBe(0);
      expect(stdout.join("")).toContain("(Switching lens)");
      const svg = await fs.readFile(output, "utf8");
      expect(svg).toContain("<desc>Switching lens. Parts outside it are dimmed.</desc>");
      expect(svg).toContain('opacity="0.22"');

      const html = path.join(work, "Core.html");
      expect(await main(["render", file, "-o", html, "--view", "vlan:10"], io)).toBe(0);
      expect(await fs.readFile(html, "utf8")).toContain('opacity="0.22"');

      expect(await main(["render", file, "-o", output, "--lens", "wan"], io)).toBe(1);
      expect(stderr.join("")).toContain("No link has a circuit tag.");
    } finally {
      await fs.rm(work, { recursive: true, force: true });
    }
  }, 60_000);

  it("lists lens and view on render in the help", async () => {
    const stdout: string[] = [];
    await main(["--help"], { stdout: (chunk: string) => stdout.push(chunk), stderr: () => undefined, env: {} });
    expect(stdout.join("")).toContain("--lens");
    expect(stdout.join("")).toContain("--view");
  });
});
