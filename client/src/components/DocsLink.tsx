type DocsLinkProps = {
  href: string;
  children: string;
};

/** Inline documentation link. The accent and underline follow the active theme. */
export function DocsLink({ href, children }: DocsLinkProps) {
  const external = /^https?:/i.test(href);
  return (
    <a
      className="docs-link"
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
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
