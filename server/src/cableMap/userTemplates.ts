import fs from "node:fs/promises";
import path from "node:path";
import { httpFail, resolveUnder, trimChar } from "../storage.js";
import { getUserTemplatesRoot } from "../templates.js";
import { CABLE_TEMPLATE_CATEGORY } from "./templates.js";
import { normalizeDocument, type CableMapDocument } from "./model.js";

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,80}$/;

export type CableUserTemplate = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: typeof CABLE_TEMPLATE_CATEGORY;
  summary: string[];
  document: CableMapDocument;
};

function assertId(id: string): string {
  const trimmed = id.trim().toLowerCase();
  if (!ID_PATTERN.test(trimmed)) throw httpFail(400, "Invalid template id", "invalid");
  return trimmed;
}

function slugFromName(name: string): string {
  const slug = trimChar(name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"), "-").slice(0, 80);
  if (!ID_PATTERN.test(slug)) throw httpFail(400, "Template name needs a letter or number", "invalid");
  return slug;
}

function cablesRoot(): string {
  return path.join(getUserTemplatesRoot(), "cables");
}

function filePath(id: string): string {
  return resolveUnder(cablesRoot(), `${assertId(id)}.json`);
}

function summaryOf(doc: CableMapDocument): string[] {
  const lines = [`${doc.runs.length} ${doc.runs.length === 1 ? "run" : "runs"}`];
  const place = doc.runs[0];
  const where = [place?.source.building, place?.source.room].map((part) => part?.trim()).filter(Boolean).join(" ");
  if (where) lines.push(where);
  return lines;
}

function readTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const tags: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const tag = item.trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

async function readFileTemplate(id: string): Promise<CableUserTemplate> {
  const safeId = assertId(id);
  let text: string;
  try {
    text = await fs.readFile(filePath(safeId), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw httpFail(404, "Template not found", "not_found");
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw httpFail(400, "That cable template is not valid JSON.", "invalid");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw httpFail(400, "That cable template is not valid JSON.", "invalid");
  }
  const record = parsed as Record<string, unknown>;
  const document = normalizeDocument(record.document);
  if (!document) throw httpFail(400, "That cable template has no cable map.", "invalid");
  const title = typeof record.title === "string" && record.title.trim() ? record.title.trim() : document.name;
  const description = typeof record.description === "string" ? record.description : "";
  return {
    id: safeId,
    title,
    description,
    tags: readTags(record.tags),
    category: CABLE_TEMPLATE_CATEGORY,
    summary: summaryOf(document),
    document,
  };
}

export async function listUserCableTemplates(): Promise<CableUserTemplate[]> {
  let names: string[];
  try {
    names = await fs.readdir(cablesRoot());
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const templates: CableUserTemplate[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      templates.push(await readFileTemplate(name.slice(0, -".json".length)));
    } catch (err) {
      const status = err && typeof err === "object" && "status" in err ? Number((err as { status: number }).status) : 0;
      if (status === 400 || status === 404) continue;
      throw err;
    }
  }
  return templates.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

export async function readUserCableTemplate(id: string): Promise<CableUserTemplate> {
  return readFileTemplate(id);
}

export async function createUserCableTemplate(input: unknown): Promise<CableUserTemplate> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpFail(400, "JSON object required", "invalid");
  }
  const body = input as Record<string, unknown>;
  const document = normalizeDocument(body.document);
  if (!document) throw httpFail(400, "A cable map document is required.", "invalid");
  const title = typeof body.name === "string" && body.name.trim() ? body.name.trim() : document.name;
  const description = typeof body.description === "string" ? body.description : "";
  const tags = readTags(body.tags);
  const id = typeof body.id === "string" && body.id.trim() ? assertId(body.id) : slugFromName(title);
  const absolute = filePath(id);
  let exists = false;
  try {
    exists = (await fs.stat(absolute)).isFile();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  if (exists && body.replace !== true) {
    throw httpFail(409, "A cable map template with that name already exists", "exists", { id, title });
  }
  const stored = { title, description, tags, document: { ...document, name: title } };
  await writeStored(id, stored);
  return readFileTemplate(id);
}

async function writeStored(
  id: string,
  stored: { title: string; description: string; tags: string[]; document: CableMapDocument },
): Promise<void> {
  const absolute = filePath(id);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.${process.pid}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(stored, null, 2)}\n`, "utf8");
  await fs.rename(temporary, absolute);
}

export async function updateUserCableTemplate(id: string, input: unknown): Promise<CableUserTemplate> {
  const current = await readFileTemplate(id);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpFail(400, "JSON object required", "invalid");
  }
  const body = input as Record<string, unknown>;
  const document = body.document == null ? current.document : normalizeDocument(body.document);
  if (!document) throw httpFail(400, "A cable map document is required.", "invalid");
  const title = typeof body.name === "string" && body.name.trim() ? body.name.trim() : current.title;
  const description = typeof body.description === "string" ? body.description : current.description;
  const tags = body.tags == null ? current.tags : readTags(body.tags);
  await writeStored(current.id, { title, description, tags, document: { ...document, name: title } });
  return readFileTemplate(current.id);
}

export async function renameUserCableTemplate(id: string, input: unknown): Promise<CableUserTemplate> {
  const current = await readFileTemplate(id);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpFail(400, "JSON object required", "invalid");
  }
  const body = input as Record<string, unknown>;
  const requested = typeof body.name === "string" ? body.name : "";
  if (!requested.trim()) throw httpFail(400, "name is required", "invalid");
  const nextId = slugFromName(requested);
  if (nextId !== current.id) {
    let exists = false;
    try {
      exists = (await fs.stat(filePath(nextId))).isFile();
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    if (exists) throw httpFail(409, "A cable map template with that name already exists", "exists", { id: nextId, title: requested.trim() });
  }
  const title = requested.trim();
  await writeStored(nextId, {
    title,
    description: current.description,
    tags: current.tags,
    document: { ...current.document, name: title },
  });
  if (nextId !== current.id) await fs.rm(filePath(current.id), { force: true });
  return readFileTemplate(nextId);
}

export async function deleteUserCableTemplate(id: string): Promise<void> {
  await readFileTemplate(id);
  await fs.rm(filePath(id), { force: true });
}
