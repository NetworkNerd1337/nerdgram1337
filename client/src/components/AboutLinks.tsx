import type { ReactNode } from "react";
import { useContext } from "react";
import { UpdateContext } from "./updateContext";
import { formatVersionLabel } from "../lib/versionLabel";

/** Header About control. The version comes from the update status, not a fixed string. */
export function AboutButton() {
  const updates = useContext(UpdateContext);
  if (!updates) return null;
  const version = updates.status
    ? formatVersionLabel(updates.status.currentVersion, updates.status.codename)
    : updates.versionInfo
      ? formatVersionLabel(updates.versionInfo.version, updates.versionInfo.codename)
      : "";
  return (
    <button
      type="button"
      className="about-link"
      aria-label="About NerdGram1337"
      title={version || "About NerdGram1337"}
      onClick={updates.openAbout}
    >
      <InfoIcon />
      <span className="about-link-label">About</span>
    </button>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="docs-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6" />
      <path d="M12 7.5h.01" />
    </svg>
  );
}
