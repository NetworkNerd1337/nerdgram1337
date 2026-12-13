/**
 * Called over stdin inside the image (`node --input-type=module`, cwd
 * /app/server) so the MCP client resolves from that image's node_modules.
 * Renders Welcome.mmd as SVG and PNG through nerdgram_render.
 */
import { existsSync, readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const token = process.env.NERDGRAM_TOKEN || "";
const base = process.env.NERDGRAM_URL || "http://127.0.0.1:8787";
const platform = process.env.SMOKE_PLATFORM || "";
if (!token.startsWith("ng_")) {
  console.error("NERDGRAM_TOKEN is required");
  process.exit(1);
}

function textOf(result) {
  return (result.content || [])
    .filter((item) => item.type === "text")
    .map((item) => item.text || "")
    .join("\n");
}

function payload(result) {
  const structured = result.structuredContent;
  if (structured && typeof structured === "object") return structured;
  try {
    return JSON.parse(textOf(result));
  } catch {
    return null;
  }
}

const client = new Client({ name: "render-smoke", version: "1" });
const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
  requestInit: { headers: { Authorization: `Bearer ${token}` } },
});
await client.connect(transport);
try {
  const svg = await client.callTool({
    name: "nerdgram_render",
    arguments: { path: "Welcome.mmd", format: "svg" },
  });
  const svgBody = payload(svg);
  if (svg.isError || !svgBody || svgBody.format !== "svg" || typeof svgBody.svg !== "string" || !svgBody.svg.includes("<svg")) {
    console.error(textOf(svg) || "mcp svg failed");
    process.exit(1);
  }
  console.log(`render smoke ${platform}: mcp svg ok`);

  const png = await client.callTool({
    name: "nerdgram_render",
    arguments: { path: "Welcome.mmd", format: "png" },
  });
  const pngBody = payload(png);
  const filePath = pngBody && typeof pngBody.path === "string" ? pngBody.path : "";
  if (png.isError || !pngBody || pngBody.format !== "png" || !filePath || !existsSync(filePath)) {
    console.error(textOf(png) || "mcp png failed");
    process.exit(1);
  }
  const bytes = readFileSync(filePath);
  if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    console.error("mcp png is not a png");
    process.exit(1);
  }
  console.log(`render smoke ${platform}: mcp png ok`);
} finally {
  await client.close();
}
