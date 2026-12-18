import fs from "node:fs/promises";
import path from "node:path";
import { atomicWriteJson, httpFail, resolveUnder, trimChar } from "../storage.js";
import { getUserTemplatesRoot, USER_TEMPLATE_CATEGORY } from "../templates.js";
import { normalizeIpPlan, type IpPlanDocument } from "./model.js";
import { ipPlanTemplateSummary } from "./templates.js";

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,80}$/;

/** Saved with Create as template. One JSON file each under `<data>/.templates/ipplans/`. */
export type IpPlanUserTemplate = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  summary: string[];
  document: IpPlanDocument;
};

type Stored = { title: string; description: string; tags: string[]; document: IpPlanDocument };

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

function ipPlansRoot(): string {
  return path.join(getUserTemplatesRoot(), "ipplans");
}

function filePath(id: string): string {
  return resolveUnder(ipPlansRoot(), `${assertId(id)}.json`);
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

function requireObject(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpFail(400, "JSON object required", "invalid");
  }
  return input as Record<string, unknown>;
}

async function fileExists(absolute: string): Promise<boolean> {
  try {
    return (await fs.stat(absolute)).isFile();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}

async function readFileTemplate(id: string): Promise<IpPlanUserTemplate> {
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
    throw httpFail(400, "That IP and VLAN plan template is not valid JSON.", "invalid");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw httpFail(400, "That IP and VLAN plan template is not valid JSON.", "invalid");
  }
  const record = parsed as Record<string, unknown>;
  const document = normalizeIpPlan(record.document);
  if (!document) throw httpFail(400, "That IP and VLAN plan template has no IP and VLAN plan.", "invalid");
  const title = typeof record.title === "string" && record.title.trim() ? record.title.trim() : document.name;
  const description = typeof record.description === "string" ? record.description : "";
  return {
    id: safeId,
    title,
    description,
    tags: readTags(record.tags),
    category: USER_TEMPLATE_CATEGORY,
    summary: [...ipPlanTemplateSummary(document)],
    document,
  };
}

async function writeStored(id: string, stored: Stored): Promise<void> {
  const absolute = filePath(id);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  await atomicWriteJson(absolute, stored);
}

/** The stored document takes the template's name, so Use template starts from it. */
function templateDocument(document: IpPlanDocument, title: string): IpPlanDocument {
  return { ...document, name: title };
}

export async function listUserIpPlanTemplates(): Promise<IpPlanUserTemplate[]> {
  let names: string[];
  try {
    names = await fs.readdir(ipPlansRoot());
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const templates: IpPlanUserTemplate[] = [];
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

export async function readUserIpPlanTemplate(id: string): Promise<IpPlanUserTemplate> {
  return readFileTemplate(id);
}

export async function createUserIpPlanTemplate(input: unknown): Promise<IpPlanUserTemplate> {
  const body = requireObject(input);
  const document = normalizeIpPlan(body.document);
  if (!document) throw httpFail(400, "An IP and VLAN plan is required.", "invalid");
  const title = typeof body.name === "string" && body.name.trim() ? body.name.trim() : document.name;
  const description = typeof body.description === "string" ? body.description : "";
  const id = typeof body.id === "string" && body.id.trim() ? assertId(body.id) : slugFromName(title);
  if ((await fileExists(filePath(id))) && body.replace !== true) {
    throw httpFail(409, "An IP and VLAN plan template with that name already exists.", "exists", { id, title });
  }
  await writeStored(id, { title, description, tags: readTags(body.tags), document: templateDocument(document, title) });
  return readFileTemplate(id);
}

export async function renameUserIpPlanTemplate(id: string, input: unknown): Promise<IpPlanUserTemplate> {
  const current = await readFileTemplate(id);
  const body = requireObject(input);
  const requested = typeof body.name === "string" ? body.name.trim() : "";
  if (!requested) throw httpFail(400, "name is required", "invalid");
  const nextId = slugFromName(requested);
  if (nextId !== current.id && (await fileExists(filePath(nextId)))) {
    throw httpFail(409, "An IP and VLAN plan template with that name already exists.", "exists", { id: nextId, title: requested });
  }
  await writeStored(nextId, {
    title: requested,
    description: current.description,
    tags: current.tags,
    document: templateDocument(current.document, requested),
  });
  if (nextId !== current.id) await fs.rm(filePath(current.id), { force: true });
  return readFileTemplate(nextId);
}

export async function deleteUserIpPlanTemplate(id: string): Promise<void> {
  await readFileTemplate(id);
  await fs.rm(filePath(id), { force: true });
}
