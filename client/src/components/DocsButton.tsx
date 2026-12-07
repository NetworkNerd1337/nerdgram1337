import { Link } from "react-router-dom";
import { docsHref, type DocsPage } from "../lib/docsLinks";

/**
 * Header Docs control. It opens this page's bundled guide in a new tab,
 * the same way Syntax reference opens beside the app.
 */
export function DocsButton({ page }: { page: DocsPage }) {
  return (
    <Link className="docs-header-link" to={docsHref(page)} target="_blank" rel="noopener" aria-label="Docs" title="Docs">
      <DocsIcon />
      <span className="docs-header-label">Docs</span>
    </Link>
  );
}

function DocsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 4h9l3 3v13H6z" />
      <path d="M15 4v3h3" />
      <path d="M9 12h6" />
      <path d="M9 16h6" />
    </svg>
  );
}
