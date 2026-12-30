/** Reads the text of a linked document, in the server and in the browser that makes an export. */
import { normalizeDocument } from "../cableMap/model.js";
import { normalizeCircuitInventory } from "../circuits/model.js";
import { parseDiagram } from "../frontMatter.js";
import { ipPlanFileText, normalizeIpPlan } from "../ipplans/model.js";
import { normalizeRackElevation } from "../racks/model.js";
import { normalizeRunbook } from "../runbooks/model.js";
import type { SiteLinkKind } from "./model.js";
import type { SiteContent } from "./page.js";

/** The document in a file's text, or null when it is not what its name says. */
export function parseSiteContent(kind: SiteLinkKind, text: string): SiteContent | null {
  if (kind === "diagrams") {
    let title = "";
    try {
      title = parseDiagram(text).title?.trim() ?? "";
    } catch {
      // A diagram whose front matter does not parse is still a diagram.
    }
    return { kind, source: text, title };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  switch (kind) {
    case "cablemaps": {
      const document = normalizeDocument(value);
      return document && { kind, document };
    }
    case "racks": {
      const document = normalizeRackElevation(value);
      return document && { kind, document };
    }
    case "circuits": {
      const document = normalizeCircuitInventory(value);
      return document && { kind, document };
    }
    case "ipplans": {
      const document = normalizeIpPlan(value);
      return document && { kind, document };
    }
    case "runbooks": {
      const document = normalizeRunbook(value);
      return document && { kind, document };
    }
  }
}

/** The file a document is saved as. Used for the original of a document included in part. */
export function siteContentText(content: SiteContent): string {
  if (content.kind === "diagrams") return content.source;
  return content.kind === "ipplans" ? ipPlanFileText(content.document) : `${JSON.stringify(content.document)}\n`;
}
