/** Browser routes for the Storage page, under `/api/storage`. Emptying Trash is `/api/trash/empty`. */
import type { Express } from "express";
import { sendError } from "../httpError.js";
import { REVISION_RETENTION, httpFail } from "../storage.js";
import { thinHistory } from "../history.js";
import { listEditing } from "../locks.js";
import { loadConfig } from "../sync/configStore.js";
import { getRepoSize } from "../sync/github.js";
import { readToken } from "../sync/secrets.js";
import { clearThumbnails } from "../thumbnails.js";
import { canCleanUp, forgetStorageReport, storageReport } from "./measure.js";

function readKeep(body: unknown): number {
  const keep = (body as { keep?: unknown } | undefined)?.keep;
  if (typeof keep !== "number" || !Number.isInteger(keep) || keep < 1 || keep >= REVISION_RETENTION) {
    throw httpFail(400, `keep must be a whole number from 1 to ${REVISION_RETENTION - 1}.`, "invalid");
  }
  return keep;
}

/** Another window or another NerdGram may be saving a version of an open document right now. */
async function openPaths(): Promise<Set<string>> {
  return new Set((await listEditing()).filter((row) => !row.stale).map((row) => row.path));
}

async function assertCanCleanUp(): Promise<void> {
  if (!(await canCleanUp())) throw httpFail(503, "NerdGram cannot write to the data folder, so nothing was cleaned up.", "not_writable");
}

export function registerStorageRoutes(app: Express): void {
  app.get("/api/storage", async (req, res) => {
    try {
      res.json(await storageReport(req.query.fresh === "1"));
    } catch (err) {
      sendError(res, err);
    }
  });

  // Asks GitHub, so it is apart from the report. Null when GitHub does not say, or another server is used.
  app.get("/api/storage/remote", async (_req, res) => {
    try {
      const config = await loadConfig();
      const token = config.enabled && config.provider === "github" ? (await readToken()).token : null;
      const bytes = token && config.owner && config.repo ? await getRepoSize(token, config.owner, config.repo).catch(() => null) : null;
      res.json({ bytes });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/storage/previews/clear", async (_req, res) => {
    try {
      await assertCanCleanUp();
      const removed = await clearThumbnails();
      forgetStorageReport();
      res.json({ removed });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/storage/history/preview", async (req, res) => {
    try {
      res.json(await thinHistory({ keep: readKeep(req.body), skip: await openPaths(), dryRun: true }));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/storage/history/thin", async (req, res) => {
    try {
      const keep = readKeep(req.body);
      await assertCanCleanUp();
      const result = await thinHistory({ keep, skip: await openPaths(), dryRun: false });
      forgetStorageReport();
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });
}
