import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { httpError } from "../httpError.js";
import { getDataRoot } from "../paths.js";

/**
 * A picture or an archive is an artifact in the temp directory. Diagram writes stay
 * on the store functions, which keep revisions, locks, and link repair.
 */
export async function writeResultFile(bytes: Buffer, extension: "png" | "zip" | "tar.gz"): Promise<{ filePath: string; uri: string }> {
  const dir = path.join(os.tmpdir(), "nerdgram-mcp");
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const filePath = path.join(dir, `${randomUUID()}.${extension}`);
  await fs.writeFile(filePath, bytes, { mode: 0o600 });
  return { filePath, uri: pathToFileURL(filePath).href };
}

export function toolJson(value: unknown): CallToolResult {
  const structured = structuredObject(value);
  return {
    content: [{ type: "text", text: JSON.stringify(structured) }],
    structuredContent: structured,
  };
}

/** Tool failure the model can read. Diagram source from a conflict is left out. */
export function toolFailure(err: unknown): CallToolResult {
  const { status, body } = httpError(err);
  const current = body.current;
  let currentHash: string | undefined;
  let currentPath: string | undefined;
  if (current && typeof current === "object") {
    const record = current as Record<string, unknown>;
    if (typeof record.hash === "string") currentHash = record.hash;
    if (typeof record.path === "string") currentPath = record.path;
  }
  const payload: Record<string, unknown> = {
    error: typeof body.error === "string" ? body.error : "The request could not be completed.",
    status,
    code: typeof body.code === "string" ? body.code : status === 404 ? "not_found" : status === 403 ? "forbidden" : "invalid",
    ...(currentHash ? { currentHash } : {}),
    ...(currentPath ? { path: currentPath } : {}),
  };
  for (const [key, value] of Object.entries(body)) {
    if (key === "error" || key === "status" || key === "code" || key === "current") continue;
    payload[key] = value;
  }
  const scrubbed = scrubPaths(payload) as Record<string, unknown>;
  return { isError: true, content: [{ type: "text", text: JSON.stringify(scrubbed) }] };
}

function structuredObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return { value };
}

function scrubPaths(value: unknown): unknown {
  const root = getDataRoot();
  return scrub(value, root);
}

function scrub(value: unknown, root: string): unknown {
  if (typeof value === "string") {
    return value.split(root).join("<data>").replace(/\/(?:tmp|home|Users|agent|var|opt|usr|data)(?:\/[\w.@+-]+)+/g, "<data>");
  }
  if (Array.isArray(value)) return value.map((item) => scrub(item, root));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = scrub(item, root);
    return out;
  }
  return value;
}

export async function toolCall(work: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return toolJson(await work());
  } catch (err) {
    return toolFailure(err);
  }
}
