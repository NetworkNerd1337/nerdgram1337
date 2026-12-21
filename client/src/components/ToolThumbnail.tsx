import { useMemo } from "react";
import { toolThumbnail, type ThumbKind, type ThumbTone } from "../lib/toolThumbnails";

/** Every tone is a theme variable, so the picture follows Appearance. */
const TONE_VARS: Record<ThumbTone, string> = {
  ink: "var(--ink)",
  soft: "var(--ink-soft)",
  line: "var(--line)",
  accent: "var(--accent)",
  accentSoft: "var(--accent-soft)",
  elevated: "var(--bg-elevated)",
  muted: "var(--bg-muted)",
  danger: "var(--danger)",
  ok: "var(--ok)",
  t0: "var(--topo-router)",
  t1: "var(--topo-switch)",
  t2: "var(--topo-phone)",
  t3: "var(--topo-bundle)",
  t4: "var(--topo-firewall)",
  t5: "var(--topo-link)",
  t6: "var(--topo-wlan)",
  t7: "var(--topo-station)",
  other: "var(--topo-other)",
};

/**
 * A picture of a tool template drawn from its document. Null when the
 * document has nothing to draw, so the caller keeps its plain label.
 */
export function ToolThumbnail({ kind, document, compact }: { kind: ThumbKind; document: unknown; compact?: boolean }) {
  const scene = useMemo(() => toolThumbnail(kind, document, { compact }), [kind, document, compact]);
  if (!scene) return null;
  return (
    <svg
      className="tool-thumb"
      data-kind={kind}
      viewBox={`0 0 ${scene.width} ${scene.height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      {scene.shapes.map((shape, index) => {
        if (shape.type === "rect") {
          return (
            <rect
              key={index}
              x={shape.x}
              y={shape.y}
              width={shape.w}
              height={shape.h}
              rx={shape.r}
              style={{
                fill: shape.fill ? TONE_VARS[shape.fill] : "none",
                stroke: shape.stroke ? TONE_VARS[shape.stroke] : undefined,
                strokeWidth: shape.stroke ? 1 : undefined,
                opacity: shape.opacity,
              }}
            />
          );
        }
        if (shape.type === "path") {
          return (
            <path
              key={index}
              d={shape.d}
              style={{
                fill: "none",
                stroke: TONE_VARS[shape.stroke],
                strokeWidth: shape.width,
                strokeLinecap: "round",
                strokeDasharray: shape.dashed ? `${Math.max(2, shape.width * 1.6)} ${Math.max(2, shape.width * 1.4)}` : undefined,
                opacity: shape.opacity,
              }}
            />
          );
        }
        return (
          <text
            key={index}
            x={shape.x}
            y={shape.y}
            textAnchor={shape.anchor ?? "start"}
            className={shape.mono ? "tool-thumb-mono" : undefined}
            style={{ fill: TONE_VARS[shape.fill], fontSize: shape.size, fontWeight: shape.bold ? 600 : undefined }}
          >
            {shape.text}
          </text>
        );
      })}
    </svg>
  );
}
