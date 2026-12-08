import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { DocsPage } from "../lib/docsLinks";
import { CommandsButton } from "./CommandPalette";
import { DocsButton } from "./DocsButton";
import { AboutButton, SupportLink } from "./SupportLink";

/**
 * The standard page header: About, Docs, Support, Commands, then Back to dashboard
 * when this page leaves the dashboard, then any buttons that belong only here.
 */
export function HeaderActions({
  docs,
  backToDashboard = false,
  backHref,
  backLabel = "Back",
  className = "header-actions",
  children,
}: {
  docs: DocsPage;
  backToDashboard?: boolean;
  /** Replaces Back to dashboard when this page returns somewhere else. */
  backHref?: string;
  backLabel?: string;
  className?: string;
  children?: ReactNode;
}) {
  const back = backHref ? { href: backHref, label: backLabel } : backToDashboard ? { href: "/", label: "Back to dashboard" } : null;
  return (
    <div className={className}>
      <AboutButton />
      <DocsButton page={docs} />
      <SupportLink />
      <CommandsButton />
      {back ? (
        <Link className="btn btn-ghost" to={back.href}>
          {back.label}
        </Link>
      ) : null}
      {children}
    </div>
  );
}
