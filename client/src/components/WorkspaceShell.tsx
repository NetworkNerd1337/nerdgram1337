import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { useSidebarWidth } from "../hooks/useSidebarWidth";
import { SIDEBAR_NARROW_QUERY, SIDEBAR_STEP } from "../lib/sidebarWidth";
import { EditorDivider } from "./EditorDivider";
import type { DocsPage } from "../lib/docsLinks";
import { CommandsButton } from "./CommandPalette";
import { DocsButton } from "./DocsButton";
import { AboutButton, SupportLink } from "./SupportLink";

type SidebarWidth = ReturnType<typeof useSidebarWidth>;

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useNarrowLayout(): boolean {
  const [narrow, setNarrow] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia(SIDEBAR_NARROW_QUERY).matches;
  });
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(SIDEBAR_NARROW_QUERY);
    const onChange = () => setNarrow(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

/**
 * Sidebar, the 8px resize column, then the page.
 * `.app-shell` is a three-column grid. A page that omits the divider
 * drops its main region into the 8px track.
 *
 * Library pages use this shell: the dashboard, the Tools pages, Settings,
 * and the Template gallery.
 * Focused full-screen flows stay outside it and have no sidebar: the Mermaid
 * editor, the cable map editor, Present, template Present, Paste Mermaid
 * (`/new`), Generate, New cable map, and the topology view. Syntax reference
 * and the docs guide open in their own tab and stay outside it too.
 *
 * At the narrow breakpoint the sidebar leaves the page flow. Library in the
 * top bar opens it as a drawer. Desktop keeps the sidebar in the grid.
 */
export function WorkspaceShell({
  sidebar,
  width,
  docs,
  children,
}: {
  sidebar: ReactNode;
  width: SidebarWidth;
  docs: DocsPage;
  children: ReactNode;
}) {
  const narrow = useNarrowLayout();
  const [libraryOpen, setLibraryOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollY = useRef(0);
  const narrowRef = useRef(narrow);
  narrowRef.current = narrow;

  const restoreScroll = () => {
    window.scrollTo(window.scrollX, scrollY.current);
  };

  const closeLibrary = () => {
    scrollY.current = window.scrollY;
    setLibraryOpen(false);
    if (!narrowRef.current) return;
    toggleRef.current?.focus({ preventScroll: true });
    restoreScroll();
  };

  const openLibrary = () => {
    if (!narrowRef.current) return;
    scrollY.current = window.scrollY;
    setLibraryOpen(true);
  };

  useEffect(() => {
    if (!narrow) setLibraryOpen(false);
  }, [narrow]);

  useEffect(() => {
    if (!libraryOpen || !narrow) return;
    const root = panelRef.current;
    const y = scrollY.current;
    root?.querySelector<HTMLElement>(".library-drawer-close")?.focus({ preventScroll: true });
    window.scrollTo(window.scrollX, y);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (event.defaultPrevented || document.querySelector(".modal[role='dialog']")) return;
        event.preventDefault();
        closeLibrary();
        return;
      }
      if (event.key !== "Tab" || !root) return;
      if (!root.contains(document.activeElement)) return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => !item.hasAttribute("disabled"));
      if (items.length === 0) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? items[(index <= 0 ? items.length : index) - 1]
        : items[index < 0 || index === items.length - 1 ? 0 : index + 1];
      next?.focus({ preventScroll: true });
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-testid='library-root'], [data-testid^='folder-link-']")) closeLibrary();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [libraryOpen, narrow]);

  const drawerOpen = narrow && libraryOpen;

  return (
    <div
      className={drawerOpen ? "app-shell is-library-open" : "app-shell"}
      data-narrow={narrow ? "true" : "false"}
      style={{ "--sidebar-width": `${width.width}px` } as CSSProperties}
    >
      <div
        id="library-drawer"
        ref={panelRef}
        className="library-drawer"
        inert={narrow && !libraryOpen ? true : undefined}
        role={drawerOpen ? "dialog" : undefined}
        aria-modal={drawerOpen ? true : undefined}
        aria-labelledby={drawerOpen ? "library-drawer-title" : undefined}
      >
        {narrow ? (
          <div className="library-drawer-head">
            <span id="library-drawer-title" className="library-drawer-title">
              Library
            </span>
            <button type="button" className="btn btn-ghost library-drawer-close" aria-label="Close library" onClick={closeLibrary}>
              ×
            </button>
          </div>
        ) : null}
        {sidebar}
      </div>
      <EditorDivider
        className="app-split"
        label="Resize sidebar"
        value={width.width}
        min={width.bounds.min}
        max={width.bounds.max}
        step={SIDEBAR_STEP}
        valueText={`${Math.round(width.width)} pixels`}
        onChange={width.onChange}
        onReset={width.onReset}
        onHome={width.onReset}
        onPointerDown={width.onPointerDown}
        onPointerMove={width.onPointerMove}
        onPointerUp={width.onPointerUp}
      />
      {children}
      {drawerOpen ? (
        <button type="button" className="library-backdrop" aria-label="Close library" onClick={closeLibrary} />
      ) : null}
      <div className="narrow-app-bar">
        <button
          ref={toggleRef}
          type="button"
          className="btn btn-ghost library-toggle"
          aria-expanded={narrow ? libraryOpen : undefined}
          aria-controls="library-drawer"
          onClick={() => (libraryOpen ? closeLibrary() : openLibrary())}
        >
          <svg className="library-toggle-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <path
              fill="currentColor"
              d="M1.6 4.2A1.4 1.4 0 0 1 3 2.8h2.9l1.15 1.35H13a1.4 1.4 0 0 1 1.4 1.4v6.15A1.4 1.4 0 0 1 13 13.1H3a1.4 1.4 0 0 1-1.4-1.4V4.2Z"
            />
          </svg>
          Library
        </button>
        <AboutButton />
        <DocsButton page={docs} />
        <SupportLink />
        <CommandsButton />
      </div>
    </div>
  );
}
