/** Browser routes for site packages, under `/api/sites`. */
import type { Express, Response } from "express";
import { sendError } from "../httpError.js";
import { httpFail } from "../storage.js";
import { linkPackageDocuments } from "./crossLinksStore.js";
import { addToSite, sitesLinking } from "./links.js";
import { siteLinkPath } from "./model.js";
import { listCompanions, previewSiteOverview, readCompanion, readOriginal, type SiteOriginal } from "./overview.js";
import { listSites, readSite, trashSite, writeSite } from "./store.js";

function requiredPath(value: unknown): string {
  if (typeof value !== "string" || !value) throw httpFail(400, "path is required", "invalid");
  return value;
}

/** A saved file as bytes to keep. The browser must not guess a type and open it. */
function sendFile(res: Response, file: SiteOriginal): void {
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", "attachment");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Saved-At", String(file.mtimeMs));
  res.send(file.bytes);
}

export function registerSiteRoutes(app: Express): void {
  app.get("/api/sites", async (_req, res) => {
    try {
      res.json({ sites: await listSites() });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/sites/file", async (req, res) => {
    try {
      res.json(await readSite(requiredPath(req.query.path)));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/sites/file", async (req, res) => {
    try {
      const saved = await writeSite(requiredPath(req.body?.path), req.body?.document, {
        expectedHash: typeof req.body?.expectedHash === "string" ? req.body.expectedHash : undefined,
        force: req.body?.force === true,
        lockToken: typeof req.body?.lockToken === "string" ? req.body.lockToken : null,
      });
      res.json(saved);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/sites/file", async (req, res) => {
    try {
      const lockToken = typeof req.body?.lockToken === "string" ? req.body.lockToken : null;
      res.json(await trashSite(requiredPath(req.query.path || req.body?.path), lockToken));
    } catch (err) {
      sendError(res, err);
    }
  });

  /** The site page for the document in the editor, saved or not. Nothing is written. */
  app.post("/api/sites/overview", async (req, res) => {
    try {
      res.json(await previewSiteOverview(req.body?.path, req.body?.document));
    } catch (err) {
      sendError(res, err);
    }
  });

  /** Link documents of the package in the editor to each other. Only the pairs in `links` are changed. */
  app.post("/api/sites/link", async (req, res) => {
    try {
      res.json(await linkPackageDocuments(req.body?.document, req.body?.links));
    } catch (err) {
      sendError(res, err);
    }
  });

  /** The packages that link a document. */
  app.get("/api/sites/uses", async (req, res) => {
    try {
      const link = siteLinkPath(req.query.path);
      if (!link) throw httpFail(400, "path must be a diagram or a tool document in the library.", "invalid");
      res.json({ sites: await sitesLinking(link) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/sites/add", async (req, res) => {
    try {
      res.json(await addToSite(req.body?.path, req.body?.documents));
    } catch (err) {
      sendError(res, err);
    }
  });

  /** The saved bytes of a document a package can link, for an export. */
  app.get("/api/sites/original", async (req, res) => {
    try {
      sendFile(res, await readOriginal(req.query.path));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/sites/data-files", async (req, res) => {
    try {
      res.json({ files: await listCompanions(req.query.path) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/sites/data-file", async (req, res) => {
    try {
      sendFile(res, await readCompanion(req.query.diagram, req.query.path));
    } catch (err) {
      sendError(res, err);
    }
  });
}
