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

/** The guard's history entry is on its way out. `next` is what to do once it is gone. */
let undoing: { next: (() => void) | null } | null = null;

/**
 * While an editor is dirty, Back asks `onBack` first. The guard is one history
 * entry over the page, and it is taken out again when the editor is clean.
 *
 * Taking it out is `history.back()`, which finishes a moment later. An edit in
 * that moment starts a new guard, and the entry leaving would look like the
 * person pressing Back. So a new guard waits for the old entry to go.
 * `leaving` is true when the page is already going back past the guard.
 */
export function guardBack(onBack: () => void, leaving: () => boolean): () => void {
  let live = true;
  let entered = false;
  const push = () => window.history.pushState({ leaveGuard: true }, "");
  const onPop = () => {
    push();
    onBack();
  };
  const enter = () => {
    if (!live) return;
    entered = true;
    push();
    window.addEventListener("popstate", onPop);
  };
  if (undoing) undoing.next = enter;
  else enter();
  return () => {
    live = false;
    if (!entered) return;
    window.removeEventListener("popstate", onPop);
    if (leaving() || !window.history.state?.leaveGuard) return;
    const undo: { next: (() => void) | null } = { next: null };
    undoing = undo;
    window.addEventListener(
      "popstate",
      () => {
        undoing = null;
        undo.next?.();
      },
      { once: true },
    );
    window.history.back();
  };
}
