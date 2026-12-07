type DocsLinkProps = {
  href: string;
  children: string;
};

/**
 * Inline documentation link. A guide on this app opens in a new tab, like
 * Syntax reference. An http(s) link leaves the app and shows the external mark.
 */
export function DocsLink({ href, children }: DocsLinkProps) {
  const external = /^https?:/i.test(href);
  const localDoc = href.startsWith("/docs/");
  const blank = external || localDoc;
  return (
    <a className="docs-link" href={href} {...(blank ? { target: "_blank", rel: "noopener" } : {})}>
      {children}
      {external ? (
        <svg className="docs-link-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M4 4h8v8" />
          <path d="M7 9 12 4" />
          <path d="M6 4H3v9h9v-3" />
        </svg>
      ) : null}
    </a>
  );
}
