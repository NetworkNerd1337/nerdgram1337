import { Link, useLocation } from "react-router-dom";
import { useStorageLoad, useStorageReport } from "../hooks/useStorageReport";
import { bytesText, diskLevel, documentParts, LEVEL_TEXT, sumBytes } from "../lib/storage";
import { NavIcon } from "./NavIcon";
import { StorageBar } from "./StorageBar";

/** The library's size and the room left, above the links at the bottom of the sidebar. It opens the Storage page. */
export function StorageMeter({ reloadKey }: { reloadKey: unknown }) {
  const active = useLocation().pathname === "/storage";
  const { report } = useStorageReport();
  useStorageLoad(reloadKey);
  // Nothing is drawn until there are numbers, and a failure is for the page to explain.
  if (!report) return null;
  const documents = documentParts(report);
  const kept = report.library.total.bytes - sumBytes(documents);
  const parts = [...documents, { id: "kept", label: "Kept by NerdGram", bytes: Math.max(0, kept), files: 0 }];
  const level = diskLevel(report.disk);
  const free = report.disk.space ? `${bytesText(report.disk.space.freeBytes)} free` : null;
  return (
    <Link className={`storage-meter${active ? " active" : ""}`} to="/storage" aria-current={active ? "page" : undefined} data-testid="storage-meter">
      <span className="storage-meter-text">
        <NavIcon name="storage" />
        <span className="visually-hidden">Storage: library </span>
        <strong>{bytesText(report.library.total.bytes)}</strong>
        {free ? (
          <span className="storage-meter-free" data-level={level}>
            {level === "ok" ? null : <span className="storage-meter-level">{LEVEL_TEXT[level]}, </span>}
            {free}
          </span>
        ) : null}
      </span>
      <StorageBar thin parts={parts} label="Library by type" />
    </Link>
  );
}
