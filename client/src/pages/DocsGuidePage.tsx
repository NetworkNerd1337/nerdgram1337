import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { Brand } from "../components/Brand";
import { DocMarkdown } from "../components/DocMarkdown";
import { HeaderActions } from "../components/HeaderActions";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";

function fileFromPath(pathname: string): string {
  const raw = pathname.replace(/^\/docs\/?/, "");
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function DocsGuidePage() {
  const location = useLocation();
  const file = fileFromPath(location.pathname);
  return <DocsGuideBody key={file} file={file} hash={location.hash} />;
}

function DocsGuideBody({ file, hash }: { file: string; hash: string }) {
  const [markdown, setMarkdown] = useState("");
  const [loadedFile, setLoadedFile] = useState(file);
  const [label, setLabel] = useState("Docs for this version");
  const [error, setError] = useState<string | null>(file ? null : "That page is not in the bundled docs.");
  const placed = useRef(false);
  usePageTitle(pageTitle("Docs"));
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: true,
    conflictOpen: false,
  });

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    void api
      .docPage(file)
      .then((page) => {
        if (cancelled) return;
        setLoadedFile(page.path);
        setMarkdown(page.markdown);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not open that page.");
      });
    void api
      .version()
      .then((info) => {
        if (cancelled) return;
        const name = info.codename ? `v${info.version} ${info.codename}` : `v${info.version}`;
        setLabel(`Docs for ${name}`);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    if (!markdown) return;
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    if (id) {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
      placed.current = true;
      return;
    }
    // A fresh page starts at the top. Back to the unhashed URL keeps the
    // scroll position the browser restored.
    if (!placed.current) window.scrollTo(0, 0);
    placed.current = true;
  }, [markdown, hash]);

  return (
    <div className="reference-layout docs-guide-page">
      <header className="reference-top">
        <div className="reference-top-left">
          <Link to="/" aria-label="NerdGram1337">
            <Brand compact />
          </Link>
          <div>
            <h1>Docs</h1>
            <p className="reference-meta">{label}</p>
          </div>
        </div>
        <HeaderActions className="reference-top-actions header-actions" docs="dashboard" />
      </header>
      <main className="reference-article docs-guide">
        {error ? <p className="docs-guide-error">{error}</p> : null}
        {markdown ? (
          <article className="markdown-body">
            <DocMarkdown markdown={markdown} file={loadedFile || file} />
          </article>
        ) : null}
      </main>
    </div>
  );
}
