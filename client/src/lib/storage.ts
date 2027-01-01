import { TOOL_KIND_INFO, toolKindOfPath } from "../../../server/src/toolKinds.ts";
import type { DiskUse, DocumentGroup, KeptGroup, StorageReport } from "../types";

/** One part of a bar, and its row in the table under it. */
export type StoragePart = { id: string; label: string; bytes: number; files: number };

/** The order is the order of the colors, so a type keeps its color whatever the library holds. */
const DOCUMENT_LABELS: readonly [DocumentGroup, string][] = [
  ["diagrams", "Diagrams"],
  ["cablemaps", "Cable maps"],
  ["circuits", "Circuit inventories"],
  ["runbooks", "Change runbooks"],
  ["racks", "Rack elevations"],
  ["ipplans", "IP and VLAN plans"],
  ["sites", "Site packages"],
  ["data", "Data beside diagrams"],
  ["other", "Other files"],
];

const KEPT_LABELS: readonly [KeptGroup, string][] = [
  ["history", "Version history"],
  ["trash", "Trash"],
  ["sync", "Git sync copy"],
  ["previews", "Cached previews"],
  ["settings", "Settings and templates"],
];

export function documentParts(report: StorageReport): StoragePart[] {
  return DOCUMENT_LABELS.map(([id, label]) => ({ id, label, ...report.library.documents[id] })).filter((part) => part.files > 0);
}

/** The type of one document, for its name and its color. */
export function documentType(path: string): { id: DocumentGroup; label: string } {
  const kind = toolKindOfPath(path);
  if (!kind) return { id: "diagrams", label: "Diagram" };
  const { label } = TOOL_KIND_INFO[kind];
  return { id: kind, label: label.charAt(0).toUpperCase() + label.slice(1) };
}

export function keptParts(report: StorageReport): StoragePart[] {
  return KEPT_LABELS.map(([id, label]) => ({ id, label, ...report.library.kept[id] })).filter((part) => part.files > 0);
}

export function sumBytes(parts: readonly { bytes: number }[]): number {
  return parts.reduce((sum, part) => sum + part.bytes, 0);
}

const UNITS = ["KB", "MB", "GB", "TB", "PB"];

/** 1 KB is 1,024 bytes, as on the Backups card. */
export function bytesText(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} ${bytes === 1 ? "byte" : "bytes"}`;
  let value = bytes / 1024;
  let unit = 0;
  // 1023.5 would round to 1024, so it is already the next unit.
  while (value >= 1023.5 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, "")} ${UNITS[unit]}`;
}

export function percentText(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return "0%";
  const percent = (part / whole) * 100;
  if (percent < 0.1) return "under 0.1%";
  if (percent > 99.9 && part < whole) return "over 99.9%";
  // From 99, a whole number could say 100% of something that has other parts.
  const fine = percent < 10 || (percent > 99 && percent < 100);
  return `${fine ? percent.toFixed(1).replace(/\.0$/, "") : Math.round(percent)}%`;
}

export function countText(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** A disk that is 90% used is worth a look before NerdGram's own 200 MB warning. */
export function diskLevel(disk: DiskUse): "ok" | "nearly" | "low" | "full" {
  if (!disk.space) return "ok";
  const { level, usedBytes, freeBytes } = disk.space;
  if (level !== "ok") return level;
  return usedBytes / (usedBytes + freeBytes) >= 0.9 ? "nearly" : "ok";
}

export const LEVEL_TEXT = { nearly: "Nearly full", low: "Low on space", full: "Out of space" } as const;

export function placeText(disk: DiskUse, docker: boolean): string {
  switch (disk.fileSystem.place) {
    case "network":
      return "Network share";
    case "host":
      return "Folder shared from the host computer";
    case "container":
      return "Inside the container";
    case "memory":
      return "Memory, not a disk";
    case "local":
      return docker ? "Disk of the Docker host" : "Disk on this computer";
    default:
      return "Disk";
  }
}

/** `placeText` inside a sentence. */
export function placeInText(disk: DiskUse, docker: boolean): string {
  const text = placeText(disk, docker);
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** How the room on the disk compares with the sizes. A file system that compresses can use less. */
export function onDiskText(library: StorageReport["library"]): string | null {
  const { onDiskBytes, total } = library;
  if (!onDiskBytes) return null;
  const why = onDiskBytes >= total.bytes ? "a disk stores them in whole blocks" : "the file system stores some of them in less room";
  return `The files take ${bytesText(onDiskBytes)} on it, because ${why}.`;
}

/** What someone should know about a disk of this kind, or null. */
export function diskNote(disk: DiskUse, docker: boolean): string | null {
  const { place, name } = disk.fileSystem;
  if (place === "container") return "This folder is inside the container and is lost when the container is recreated. Mount a volume for the library.";
  if (place === "memory") return "This folder is in memory and is lost when the computer restarts.";
  if (/^(FAT|FAT32|exFAT)$/.test(name)) return `${name} does not support a library that several NerdGrams share. Use ext4, NTFS, or APFS for that.`;
  if (place === "host") {
    return `${docker ? "Docker" : "The virtual machine"} shares this folder from the host computer and does not say what it is stored on. It can be a network share.`;
  }
  if (docker) return "These are the numbers the container sees. With Docker Desktop, a volume is on the disk of its virtual machine.";
  if (place === "network") return "These are the numbers the server gives this computer. They can be a quota instead of the whole disk.";
  return null;
}
