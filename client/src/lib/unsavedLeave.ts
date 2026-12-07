/**
 * While an editor is dirty, a normal in-app link waits for the themed confirm.
 * A guide link still opens beside the editor, the same way Syntax reference does.
 */
export function guardDirtyClick(event: MouseEvent, ask: (href: string) => void): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return;
  if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return;
  }
  if (url.origin !== window.location.origin) return;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return;
  event.preventDefault();
  event.stopPropagation();
  if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
  if (url.pathname === "/docs" || url.pathname.startsWith("/docs/")) {
    window.open(url.href, "_blank", "noopener");
    return;
  }
  ask(`${url.pathname}${url.search}${url.hash}`);
}
