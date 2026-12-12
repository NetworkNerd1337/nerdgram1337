import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import {
  CONFIG_DETAIL_MIN_PX,
  CONFIG_MAP_MIN_PX,
  CONFIG_SPLIT_DIVIDER_PX,
  DEFAULT_CONFIG_MAP_PX,
  clampConfigMapWidth,
  readConfigMapWidth,
  writeConfigMapWidth,
} from "../lib/configSplit";

const STACKED_QUERY = "(max-width: 800px)";

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Drag, keyboard, and remembered width for the config map / Configuration divider.
 * A narrow window stacks the panes and does not apply a width.
 */
export function useConfigSplit(stageRef: RefObject<HTMLDivElement | null>, enabled: boolean) {
  const saved = readConfigMapWidth(storage());
  const preferredRef = useRef(saved);
  const widthRef = useRef(saved);
  const drag = useRef<{ x: number; width: number; moved: boolean } | null>(null);
  const [width, setWidth] = useState(saved);
  const [bounds, setBounds] = useState({ min: CONFIG_MAP_MIN_PX, max: CONFIG_MAP_MIN_PX });
  const [stacked, setStacked] = useState(false);

  const apply = useCallback(
    (next: number, persist: boolean) => {
      const narrow = typeof window !== "undefined" && window.matchMedia(STACKED_QUERY).matches;
      setStacked(narrow);
      const total = stageRef.current?.getBoundingClientRect().width ?? 0;
      const available = total > 0 ? total : CONFIG_MAP_MIN_PX + CONFIG_DETAIL_MIN_PX + CONFIG_SPLIT_DIVIDER_PX;
      const clamped = clampConfigMapWidth(next, available);
      const room = Math.max(0, available - CONFIG_SPLIT_DIVIDER_PX);
      const max = room > CONFIG_MAP_MIN_PX + CONFIG_DETAIL_MIN_PX ? room - CONFIG_DETAIL_MIN_PX : clamped;
      widthRef.current = clamped;
      if (persist && !narrow) preferredRef.current = clamped;
      setBounds((prev) => (prev.min === CONFIG_MAP_MIN_PX && prev.max === max ? prev : { min: CONFIG_MAP_MIN_PX, max }));
      setWidth((prev) => (prev === clamped ? prev : clamped));
      if (persist && !narrow) writeConfigMapWidth(storage(), clamped);
    },
    [stageRef],
  );

  useLayoutEffect(() => {
    if (!enabled) return;
    apply(preferredRef.current, false);
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => apply(preferredRef.current, false));
    observer.observe(stage);
    const media = window.matchMedia(STACKED_QUERY);
    const onMedia = () => apply(preferredRef.current, false);
    media.addEventListener("change", onMedia);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", onMedia);
    };
  }, [apply, enabled, stageRef]);

  const onChange = useCallback((next: number) => apply(next, true), [apply]);
  const onReset = useCallback(() => apply(DEFAULT_CONFIG_MAP_PX, true), [apply]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.currentTarget.hidden) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width: widthRef.current, moved: false };
    event.currentTarget.classList.add("is-dragging");
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = drag.current;
      if (!active) return;
      active.moved = true;
      apply(active.width + (event.clientX - active.x), false);
    },
    [apply],
  );

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    drag.current = null;
    event.currentTarget.classList.remove("is-dragging");
    if (!active?.moved) return;
    preferredRef.current = widthRef.current;
    writeConfigMapWidth(storage(), preferredRef.current);
  }, []);

  return {
    width,
    bounds,
    stacked,
    onChange,
    onReset,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
}
