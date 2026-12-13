import { useEffect, useRef } from "react";
import { windowScrollClearance } from "../components/ListPager";
import { REDUCED_SCROLL_STEP, edgeScrollDelta, useEdgeAutoScroll } from "./bookmarkDrag";
import { ITEM_DRAG_TYPE } from "./drag";

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** True when the browser asks for less motion. The dashboard then uses one slower step. */
export function prefersReducedMotion(): boolean {
  if (typeof matchMedia !== "function") return false;
  return matchMedia(MOTION_QUERY).matches;
}

function boxCanScroll(node: HTMLElement): boolean {
  return node.scrollHeight > node.clientHeight + 1;
}

function applyScroll(box: HTMLElement, delta: number): boolean {
  if (!delta) return false;
  const before = box.scrollTop;
  const max = Math.max(0, box.scrollHeight - box.clientHeight);
  const next = Math.min(max, Math.max(0, before + delta));
  if (next === before) return false;
  box.scrollTop = next;
  return box.scrollTop !== before;
}

function scrollBox(box: HTMLElement, clientY: number, top: number, bottom: number): boolean {
  const step = prefersReducedMotion() ? REDUCED_SCROLL_STEP : undefined;
  const delta = edgeScrollDelta(clientY, top, bottom, step != null ? { constantStep: step } : undefined);
  return applyScroll(box, delta);
}

/**
 * Scroll the sidebar when the pointer is in its own edge band and that box scrolls.
 * Otherwise scroll the window. The window's top band starts below the sticky bar.
 * Returns whether anything moved.
 */
export function nudgeDashboardScroll(target: Element | null, clientY: number): boolean {
  if (!Number.isFinite(clientY)) return false;
  const sidebar = target?.closest(".sidebar");
  if (sidebar instanceof HTMLElement && boxCanScroll(sidebar)) {
    const rect = sidebar.getBoundingClientRect();
    return scrollBox(sidebar, clientY, rect.top, rect.bottom);
  }
  const root = document.scrollingElement;
  if (!(root instanceof HTMLElement) || !boxCanScroll(root)) return false;
  const inset = windowScrollClearance();
  const top = Math.min(inset, window.innerHeight);
  // A pointer in the sticky chrome counts as the top of the band, so the step stays at the ramp's maximum.
  const y = clientY < top ? top : clientY;
  return scrollBox(root, y, top, window.innerHeight);
}

function isItemDrag(event: DragEvent): boolean {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes(ITEM_DRAG_TYPE);
}

/**
 * While a dashboard item drag is active, scroll the window or the sidebar tree
 * from the pointer's edge band. Bookmark drags do not set `active`, so that pop-up is unchanged.
 */
export function useDashboardDragScroll(active: boolean) {
  const { track, stop } = useEdgeAutoScroll((sample) => nudgeDashboardScroll(sample.node, sample.clientY));
  const stopped = useRef(false);

  useEffect(() => {
    if (!active) {
      stopped.current = false;
      stop();
      return;
    }
    stopped.current = false;
    const onOver = (event: DragEvent) => {
      if (stopped.current || !isItemDrag(event)) return;
      const node = event.target instanceof Element ? event.target : document.documentElement;
      track(node, event.clientY);
    };
    const onEnd = () => {
      stopped.current = false;
      stop();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      stopped.current = true;
      stop();
    };
    document.addEventListener("dragover", onOver, true);
    window.addEventListener("dragend", onEnd);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("dragover", onOver, true);
      window.removeEventListener("dragend", onEnd);
      window.removeEventListener("keydown", onKey);
      stop();
    };
  }, [active, track, stop]);
}
