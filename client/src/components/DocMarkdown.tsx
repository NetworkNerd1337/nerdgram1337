import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import { Link } from "react-router-dom";
import remarkGfm from "remark-gfm";
import { docAssetUrl, githubSlug, resolveDocHref } from "../lib/docHref";
import { localDocHref } from "../lib/docsLinks";

type MdNode = { type?: string; value?: string; children?: MdNode[]; data?: { hProperties?: Record<string, string> } };

function nodeText(node: MdNode): string {
  if (node.value) return node.value;
  return (node.children ?? []).map(nodeText).join("");
}

function remarkHeadingIds() {
  return (tree: MdNode) => {
    const seen = new Map<string, number>();
    const walk = (node: MdNode) => {
      if (node.type === "heading") {
        const base = githubSlug(nodeText(node));
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        const id = count === 0 ? base : `${base}-${count}`;
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
      }
      for (const child of node.children ?? []) walk(child);
    };
    walk(tree);
  };
}

function ExternalMark() {
  return (
    <svg className="docs-link-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M4 4h8v8" />
      <path d="M7 9 12 4" />
      <path d="M6 4H3v9h9v-3" />
    </svg>
  );
}

function scrollToSection(id: string) {
  const next = `${window.location.pathname}${window.location.search}${id ? `#${id}` : ""}`;
  const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (here !== next) window.history.pushState(window.history.state, "", next);
  if (!id) {
    window.scrollTo(0, 0);
    return;
  }
  document.getElementById(id)?.scrollIntoView({ block: "start" });
}

export function DocMarkdown({ markdown, file }: { markdown: string; file: string }) {
  const components: Components = {
    a: ({ href, children }) => {
      const resolved = resolveDocHref(file, typeof href === "string" ? href : "");
      if (resolved.kind === "page" && resolved.path === file) {
        return (
          <a
            className="docs-link"
            href={resolved.hash ? `#${resolved.hash}` : "#top"}
            onClick={(event) => {
              event.preventDefault();
              scrollToSection(resolved.hash);
            }}
          >
            {children}
          </a>
        );
      }
      if (resolved.kind === "page") {
        const to = `${localDocHref(resolved.path)}${resolved.hash ? `#${resolved.hash}` : ""}`;
        return (
          <Link className="docs-link" to={to}>
            {children}
          </Link>
        );
      }
      if (resolved.kind === "asset") {
        return (
          <a className="docs-link" href={docAssetUrl(resolved.path)}>
            {children}
          </a>
        );
      }
      if (resolved.kind === "repo" || resolved.kind === "external") {
        return (
          <a className="docs-link" href={resolved.href} target="_blank" rel="noopener" title="Opens outside this app">
            {children}
            <ExternalMark />
            <span className="visually-hidden"> (opens outside this app)</span>
          </a>
        );
      }
      return <span>{children}</span>;
    },
    img: ({ src, alt }) => {
      const resolved = resolveDocHref(file, typeof src === "string" ? src : "");
      if (resolved.kind !== "asset") {
        return alt ? <span>{alt}</span> : null;
      }
      return <img src={docAssetUrl(resolved.path)} alt={alt ?? ""} />;
    },
    table: ({ children }) => (
      <div className="docs-table-scroll">
        <table>{children}</table>
      </div>
    ),
  };

  return (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkHeadingIds]} components={components}>
      {markdown}
    </ReactMarkdown>
  );
}
