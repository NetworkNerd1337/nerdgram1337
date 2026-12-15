import type { WizardFormat } from "./generateWizard";

/** Extensions a translator lists when its metadata omits the field. */
export const TRANSLATOR_DEFAULT_EXTENSIONS = [".txt"] as const;

const EXTENSION = /^\.[a-z0-9]+(?:\.[a-z0-9]+)*$/;

const BUILTIN_EXTENSIONS: Record<Exclude<WizardFormat, "auto">, readonly string[]> = {
  csv: [".csv"],
  json: [".json"],
  network: [".json", ".network.json"],
  cdp: [".cdp", ".txt"],
  lldp: [".lldp", ".txt"],
  route: [".route", ".txt"],
  arpmac: [".arpmac", ".txt"],
};

const BUILTIN_ORDER: Exclude<WizardFormat, "auto">[] = ["csv", "json", "network", "cdp", "lldp", "route", "arpmac"];

const MIME_FOR: Record<string, string> = {
  ".csv": "text/csv",
  ".json": "application/json",
  ".network.json": "application/json",
  ".txt": "text/plain",
  ".cdp": "text/plain",
  ".lldp": "text/plain",
  ".route": "text/plain",
  ".arpmac": "text/plain",
};

export type UploadSource = {
  id: string;
  acceptedExtensions?: readonly string[] | null;
};

/** Keep dotted lowercase extensions, in first-seen order. An empty list becomes `.txt`. */
export function normalizeExtensions(values: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of values ?? []) {
    const ext = raw.trim().toLowerCase();
    if (!EXTENSION.test(ext) || out.includes(ext)) continue;
    out.push(ext);
  }
  return out.length > 0 ? out : [...TRANSLATOR_DEFAULT_EXTENSIONS];
}

export function builtinUploadExtensions(format: Exclude<WizardFormat, "auto">): readonly string[] {
  return BUILTIN_EXTENSIONS[format];
}

/** Extensions for the selected From data source. Auto-detect is the union. */
export function sourceUploadExtensions(
  format: WizardFormat,
  translatorId: string,
  translators: readonly UploadSource[],
): string[] {
  if (translatorId) {
    const chosen = translators.find((item) => item.id === translatorId);
    return normalizeExtensions(chosen?.acceptedExtensions);
  }
  if (format !== "auto") return [...builtinUploadExtensions(format)];
  const union: string[] = [];
  for (const id of BUILTIN_ORDER) {
    for (const ext of builtinUploadExtensions(id)) {
      if (!union.includes(ext)) union.push(ext);
    }
  }
  for (const item of translators) {
    for (const ext of normalizeExtensions(item.acceptedExtensions)) {
      if (!union.includes(ext)) union.push(ext);
    }
  }
  return union;
}

export function cableUploadExtensions(source: "labels" | "neighbors" | "netbox" | "csv"): readonly string[] {
  if (source === "labels") return [".txt"];
  if (source === "neighbors") return [".txt", ".cdp", ".lldp"];
  if (source === "netbox") return [".json", ".csv"];
  return [".csv"];
}

/** Visible types are extensions only. `accept` also lists a MIME type when one is known. */
export function uploadFileChoice(extensions: readonly string[]): { label: string; accept: string } {
  const listed = normalizeExtensions(extensions);
  const mimes: string[] = [];
  for (const ext of listed) {
    const mime = MIME_FOR[ext];
    if (mime && !mimes.includes(mime)) mimes.push(mime);
  }
  return {
    label: `Upload a file (supported file types: ${listed.join(", ")})`,
    accept: [...listed, ...mimes].join(","),
  };
}
