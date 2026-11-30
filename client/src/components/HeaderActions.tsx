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
  className = "header-actions",
  children,
}: {
  docs: DocsPage;
  backToDashboard?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={className}>
      <AboutButton />
      <DocsButton page={docs} />
      <SupportLink />
      <CommandsButton />
      {backToDashboard ? (
        <Link className="btn btn-ghost" to="/">
          Back to dashboard
        </Link>
      ) : null}
      {children}
    </div>
  );
}
