import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap } from "../src/cableMap/model.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

describe("user cable map templates", () => {
  let cleanup = async () => {};
  const api = app();

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("saves a cable map into the Cable maps category and can open it again", async () => {
    const created = await request(api).post("/api/cable-templates").set(json).send({
      name: "Lab closet",
      description: "A saved closet",
      tags: ["lab"],
      document: emptyCableMap("Old name"),
    });
    expect(created.status).toBe(201);
    expect(created.body.category).toBe("User created");
    expect(created.body.document.name).toBe("Lab closet");
    expect(created.body.id).toBe("lab-closet");

    const again = await request(api).post("/api/cable-templates").set(json).send({
      name: "Lab closet",
      document: emptyCableMap("Lab closet"),
    });
    expect(again.status).toBe(409);

    const listed = await request(api).get("/api/cable-templates").set({ Host: HOST });
    expect(listed.status).toBe(200);
    expect(listed.body.templates).toHaveLength(1);
    expect(listed.body.templates[0].title).toBe("Lab closet");

    const opened = await request(api).get("/api/cable-templates/lab-closet").set({ Host: HOST });
    expect(opened.status).toBe(200);
    expect(opened.body.document.kind).toBe("nerdgram.cablemap");

    const renamed = await request(api).post("/api/cable-templates/lab-closet/rename").set(json).send({ name: "Lab west" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.id).toBe("lab-west");

    const invalid = await request(api).post("/api/cable-templates/lab-west/rename").set(json).send({ name: "!!!" });
    expect(invalid.status).toBe(400);

    const updated = await request(api).put("/api/cable-templates/lab-west").set(json).send({
      name: "Lab west",
      document: emptyCableMap("Lab west"),
    });
    expect(updated.status).toBe(200);
    expect(updated.body.document.name).toBe("Lab west");

    const removed = await request(api).delete("/api/cable-templates/lab-west").set(json);
    expect(removed.status).toBe(204);
    const gone = await request(api).get("/api/cable-templates/lab-west").set({ Host: HOST });
    expect(gone.status).toBe(404);
  });
});
