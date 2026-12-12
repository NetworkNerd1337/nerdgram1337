import type { CSSProperties, ReactNode } from "react";
import type { useSidebarWidth } from "../hooks/useSidebarWidth";
import { SIDEBAR_STEP } from "../lib/sidebarWidth";
import { EditorDivider } from "./EditorDivider";
import type { DocsPage } from "../lib/docsLinks";
import { CommandsButton } from "./CommandPalette";
import { DocsButton } from "./DocsButton";
import { AboutButton, SupportLink } from "./SupportLink";

type SidebarWidth = ReturnType<typeof useSidebarWidth>;

/**
 * Sidebar, the 8px resize column, then the page.
 * `.app-shell` is a three-column grid. A page that omits the divider
 * drops its main region into the 8px track.
 *
 * Library pages use this shell: the dashboard, the Tools pages, Settings,
 * the Template gallery, and Syntax reference.
 * Focused full-screen flows stay outside it and have no sidebar: the Mermaid
 * editor, the cable map editor, Present, template Present, Paste Mermaid
 * (`/new`), Generate, New cable map, and the topology view.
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
  return (
    <div className="app-shell" style={{ "--sidebar-width": `${width.width}px` } as CSSProperties}>
      {sidebar}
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
      <div className="narrow-app-bar">
        <AboutButton />
        <DocsButton page={docs} />
        <SupportLink />
        <CommandsButton />
      </div>
    </div>
  );
}
