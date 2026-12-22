import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";
import { createRoot } from "react-dom/client";

export type LibraryMenuItem = {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  /** Draws a line above this item. */
  separated?: boolean;
};

type MenuRequest = {
  title: string;
  items: readonly LibraryMenuItem[];
  /** The pointer position, or the button the menu hangs from. */
  at: { x: number; y: number } | HTMLElement;
  /** Gets the focus back when the menu closes. */
  returnFocus: HTMLElement | SVGElement | null;
  onClose?: () => void;
};

const EDGE = 8;
let current: { anchor: HTMLElement | null; close: (restore: boolean) => void } | null = null;

/** True while the menu that hangs from this button is open. */
export function libraryMenuOpenFor(anchor: HTMLElement): boolean {
  return current?.anchor === anchor;
}

export function closeLibraryMenu(): void {
  current?.close(true);
}

/** Open the menu for one library item. A second menu replaces the first. */
export function openLibraryMenu(request: MenuRequest): void {
  current?.close(false);
  if (request.items.length === 0) return;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const entry = {
    anchor: request.at instanceof HTMLElement ? request.at : null,
    close: (restore: boolean) => {
      if (current !== entry) return;
      current = null;
      // React cannot unmount a root while it is rendering, so the unmount waits a tick.
      host.remove();
      queueMicrotask(() => root.unmount());
      request.onClose?.();
      if (restore && request.returnFocus?.isConnected) request.returnFocus.focus({ preventScroll: true });
    },
  };
  current = entry;
  root.render(<LibraryMenu request={request} close={entry.close} />);
}

/** Right-click, the Menu key, and Shift+F10 on an item. Shift with the right button keeps the browser's menu. */
export function libraryContextMenu(title: string, items: () => readonly LibraryMenuItem[]) {
  return (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented || (event.shiftKey && event.button === 2)) return;
    if (event.target instanceof Element && event.target.closest("input:not([type='checkbox']), textarea, select, [contenteditable='true']")) return;
    const row = event.currentTarget;
    const list = items();
    if (list.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const active = document.activeElement;
    const returnFocus =
      active instanceof HTMLElement && row.contains(active) ? active : row.querySelector<HTMLElement>(".library-more, button, a[href]");
    // The keyboard can report no position. The menu then opens on the item.
    const box = row.getBoundingClientRect();
    const at = event.clientX === 0 && event.clientY === 0 ? { x: box.left + EDGE, y: box.top + EDGE } : { x: event.clientX, y: event.clientY };
    openLibraryMenu({ title, items: list, at, returnFocus });
  };
}

function LibraryMenu({ request, close }: { request: MenuRequest; close: (restore: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { at, items, title } = request;

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const fit = (start: number, size: number, room: number) => Math.max(EDGE, Math.min(start, room - size - EDGE));
    if (at instanceof HTMLElement) {
      const box = at.getBoundingClientRect();
      const below = box.bottom + 4;
      const top = below + height > window.innerHeight - EDGE ? box.top - height - 4 : below;
      panel.style.left = `${fit(box.right - width, width, window.innerWidth)}px`;
      panel.style.top = `${fit(top, height, window.innerHeight)}px`;
    } else {
      panel.style.left = `${fit(at.x, width, window.innerWidth)}px`;
      panel.style.top = `${fit(at.y, height, window.innerHeight)}px`;
    }
    panel.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [at]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Closed, and waiting for React to unmount it.
      if (!ref.current?.isConnected) return;
      const buttons = [...ref.current.querySelectorAll<HTMLElement>("button")];
      const index = buttons.indexOf(document.activeElement as HTMLElement);
      const steps: Record<string, number> = {
        ArrowDown: index + 1,
        ArrowUp: index < 0 ? buttons.length - 1 : index - 1,
        Home: 0,
        End: buttons.length - 1,
      };
      if (event.key === "Escape" || event.key === "Tab") close(true);
      else if (event.key in steps) buttons[(steps[event.key]! + buttons.length) % buttons.length]?.focus({ preventScroll: true });
      else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const order = [...buttons.slice(index + 1), ...buttons.slice(0, index + 1)];
        order.find((button) => button.textContent?.toLowerCase().startsWith(event.key.toLowerCase()))?.focus({ preventScroll: true });
      } else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onPointer = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node) || ref.current?.contains(target)) return;
      // The button closes its own menu, so a second click on it does not open it again.
      if (at instanceof HTMLElement && at.contains(target)) return;
      close(false);
    };
    const onLeave = () => close(false);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("mousedown", onPointer, true);
    document.addEventListener("wheel", onPointer, { capture: true, passive: true });
    window.addEventListener("resize", onLeave);
    window.addEventListener("blur", onLeave);
    window.addEventListener("popstate", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("mousedown", onPointer, true);
      document.removeEventListener("wheel", onPointer, { capture: true });
      window.removeEventListener("resize", onLeave);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("popstate", onLeave);
    };
  }, [at, close]);

  return (
    <div ref={ref} className="library-menu" role="menu" aria-label={`Actions for ${title}`} onContextMenu={(event) => event.preventDefault()}>
      <p className="library-menu-title" role="presentation" title={title}>
        {title}
      </p>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={`bookmark-menu-item${item.danger ? " is-danger" : ""}${item.separated ? " is-separated" : ""}`}
          onClick={() => {
            close(true);
            item.onSelect();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
