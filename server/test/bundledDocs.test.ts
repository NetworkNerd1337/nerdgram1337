import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { resolveBundledDoc } from "../src/bundledDocs.js";

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

describe("bundled docs", () => {
  it("serves a guide and an image, and rejects a path that leaves the bundle", async () => {
    const page = await request(app()).get("/api/docs/page").query({ path: "docs/features.md" }).set("Host", "127.0.0.1:8787");
    expect(page.status).toBe(200);
    expect(page.body.path).toBe("docs/features.md");
    expect(page.body.markdown).toContain("Config explorer");

    const image = await request(app())
      .get("/api/docs/asset")
      .query({ path: "docs/images/dashboard.png" })
      .set("Host", "127.0.0.1:8787");
    expect(image.status).toBe(200);
    expect(image.headers["content-type"]).toMatch(/image\/png/);
    expect(image.body.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(image.headers["x-content-type-options"]).toBe("nosniff");

    const sample = await request(app())
      .get("/api/docs/asset")
      .query({ path: "docs/samples/imports/lucid-campus.csv" })
      .set("Host", "127.0.0.1:8787");
    expect(sample.status).toBe(200);
    expect(sample.headers["content-type"]).toMatch(/text\/csv/);

    const schema = await request(app())
      .get("/api/docs/asset")
      .query({ path: "docs/schema/network.schema.json" })
      .set("Host", "127.0.0.1:8787");
    expect(schema.status).toBe(200);
    expect(schema.headers["content-type"]).toMatch(/application\/json/);

    const svg = await request(app())
      .get("/api/docs/asset")
      .query({ path: "docs/images/icon.svg" })
      .set("Host", "127.0.0.1:8787");
    expect(svg.status).toBeGreaterThanOrEqual(400);

    for (const folder of ["docs/samples/neighbors", "docs/samples/routes", "docs/samples/translators", "docs/samples/exports/nornir"]) {
      const listing = await request(app()).get("/api/docs/page").query({ path: folder }).set("Host", "127.0.0.1:8787");
      expect(listing.status, folder).toBe(200);
      expect(listing.body.path).toBe(folder);
      expect(listing.body.markdown).toContain(`# ${folder}`);
      expect(listing.body.markdown).not.toContain("package.json");
      const jumped = await request(app()).get("/api/docs/asset").query({ path: folder }).set("Host", "127.0.0.1:8787");
      expect(jumped.status, folder).toBe(302);
      expect(jumped.headers.location).toBe(`/docs/${folder}`);
    }
    const neighbors = await request(app()).get("/api/docs/page").query({ path: "docs/samples/neighbors" }).set("Host", "127.0.0.1:8787");
    expect(neighbors.body.markdown).toContain("cisco-ios-cdp.cdp");
    const outside = await request(app()).get("/api/docs/page").query({ path: "docs/samples/neighbors/../../package.json" }).set("Host", "127.0.0.1:8787");
    expect(outside.status).toBeGreaterThanOrEqual(400);
    expect(outside.status).toBeLessThan(500);

    const readme = await request(app()).get("/api/docs/page").query({ path: "README.md" }).set("Host", "127.0.0.1:8787");
    expect(readme.status).toBe(200);
    expect(readme.body.markdown).toContain("NerdGram1337");

    for (const bad of ["../package.json", "docs/../../package.json", "/etc/passwd", "docs/features.md/../../../package.json", "server/src/app.ts"]) {
      const denied = await request(app()).get("/api/docs/page").query({ path: bad }).set("Host", "127.0.0.1:8787");
      expect(denied.status, bad).toBeGreaterThanOrEqual(400);
      expect(denied.status, bad).toBeLessThan(500);
    }
    expect(() => resolveBundledDoc("docs/features.md\0.png")).toThrow(/Invalid/);
  });
});
