import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import {
  DEFAULT_TOPOLOGY_SIDE,
  TOPOLOGY_DIVIDER_PX,
  readTopologySide,
  topologySplit,
  writeTopologySide,
  type TopologySplit,
} from "../lib/topologySplit";

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Drag, keyboard, and remembered width for the topology diagram/details divider.
 * The value passed to the divider is the diagram width, so dragging right and
 * the right arrow both widen the diagram. The saved number is the details panel.
 */
export function useTopologySplit(bodyRef: RefObject<HTMLElement | null>) {
  const saved = readTopologySide(storage());
  const preferredRef = useRef(saved);
  const sideRef = useRef(saved);
  const layoutRef = useRef<TopologySplit>(topologySplit(saved, 0));
  const drag = useRef<{ x: number; diagram: number; moved: boolean } | null>(null);
  const [layout, setLayout] = useState<TopologySplit>(() => topologySplit(saved, 0));

  const measuredWidth = useCallback(() => {
    const width = bodyRef.current?.getBoundingClientRect().width ?? 0;
    return width > 0 ? width : 0;
  }, [bodyRef]);

  const applySide = useCallback(
    (nextSide: number, persist: boolean) => {
      const next = topologySplit(nextSide, measuredWidth());
      sideRef.current = next.side;
      layoutRef.current = next;
      if (persist) preferredRef.current = next.side;
      setLayout((prev) =>
        prev.side === next.side &&
        prev.diagram === next.diagram &&
        prev.diagramMin === next.diagramMin &&
        prev.diagramMax === next.diagramMax &&
        prev.viewport === next.viewport
          ? prev
          : next,
      );
      if (persist) writeTopologySide(storage(), next.side);
    },
    [measuredWidth],
  );

  useLayoutEffect(() => {
    applySide(preferredRef.current, false);
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => applySide(preferredRef.current, false));
    observer.observe(body);
    return () => observer.disconnect();
  }, [applySide, bodyRef]);

  const setDiagram = useCallback(
    (diagram: number) => {
      const available = Math.max(0, measuredWidth() - TOPOLOGY_DIVIDER_PX);
      applySide(available - diagram, true);
    },
    [applySide, measuredWidth],
  );

  const onReset = useCallback(() => applySide(DEFAULT_TOPOLOGY_SIDE, true), [applySide]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, diagram: layoutRef.current.diagram, moved: false };
    event.currentTarget.classList.add("is-dragging");
    document.body.classList.add("is-col-resizing");
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = drag.current;
      if (!active) return;
      active.moved = true;
      const available = Math.max(0, measuredWidth() - TOPOLOGY_DIVIDER_PX);
      const diagram = active.diagram + (event.clientX - active.x);
      applySide(available - diagram, false);
    },
    [applySide, measuredWidth],
  );

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    drag.current = null;
    event.currentTarget.classList.remove("is-dragging");
    document.body.classList.remove("is-col-resizing");
    if (!active?.moved) return;
    preferredRef.current = sideRef.current;
    writeTopologySide(storage(), preferredRef.current);
  }, []);

  return {
    side: layout.side,
    diagram: layout.diagram,
    diagramMin: layout.diagramMin,
    diagramMax: layout.diagramMax,
    setDiagram,
    onReset,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
}
