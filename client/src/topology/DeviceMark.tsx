import type { CSSProperties, ReactNode } from "react";
import { ROLE_COLOR_VAR, type DeviceRole, type DeviceShape } from "./look";

/** Marks are drawn on a 100 by 100 grid around the device, then scaled to diagram units. */
const MARK_SCALE = 0.0122;

type Box = { x: number; y: number; width: number; height: number; rx: number };

const CHASSIS: Partial<Record<DeviceShape, Box>> = {
  switch: { x: -47, y: -21, width: 94, height: 42, rx: 6 },
  router: { x: -43, y: -28, width: 86, height: 56, rx: 8 },
  firewall: { x: -45, y: -25, width: 90, height: 50, rx: 9 },
  ap: { x: -30, y: -30, width: 60, height: 60, rx: 17 },
  phone: { x: -34, y: -30, width: 68, height: 60, rx: 8 },
  server: { x: -31, y: -42, width: 62, height: 84, rx: 8 },
  other: { x: -34, y: -26, width: 68, height: 52, rx: 13 },
  port: { x: -27, y: -27, width: 54, height: 54, rx: 7 },
};

const CLOUD = "M-26 22C-40 22-46 13-46 4C-46-6-38-13-28-13C-25-25-14-32-2-32C11-32 21-25 24-14C37-15 46-6 46 4C46 14 38 22 27 22Z";
const SHIELD = "M-27-13L-18-9.5C-18 3-20 9-27 13.5C-34 9-36 3-36-9.5Z";

function row(count: number, draw: (index: number) => ReactNode): ReactNode[] {
  return Array.from({ length: count }, (_, index) => draw(index));
}

/** What is on the front of each device. */
function Front({ shape }: { shape: DeviceShape }) {
  if (shape === "switch") {
    return (
      <>
        <rect className="topology-face" x={-42} y={-13.5} width={84} height={23} rx={3} />
        {row(18, (index) => (
          <rect key={index} className="topology-jack" x={-39 + (index % 9) * 6.3} y={index < 9 ? -9 : 0.5} width={4.8} height={5.5} rx={0.8} />
        ))}
        {row(4, (index) => (
          <rect key={index} className="topology-jack" x={20.5 + (index % 2) * 10.5} y={index < 2 ? -8.5 : 1} width={8.5} height={4.5} rx={0.8} />
        ))}
        <rect className="topology-light" x={-42} y={13.6} width={84} height={2} rx={1} />
        <circle className="topology-led is-a" cx={-37} cy={-11.4} r={1.4} />
        <circle className="topology-led is-b" cx={-24} cy={-11.4} r={1.4} />
      </>
    );
  }
  if (shape === "router") {
    return (
      <>
        <rect className="topology-face" x={-37} y={-21} width={74} height={39} rx={4} />
        <circle className="topology-dial" cx={-17} cy={-1.5} r={15.5} />
        {row(4, (index) => (
          <path key={index} className="topology-light" d="M-2-12h4v4h3l-5 5.5l-5-5.5h3z" transform={`translate(-17 -1.5) rotate(${index * 90})${index % 2 ? " rotate(180 0 -7)" : ""}`} />
        ))}
        {row(8, (index) => (
          <rect key={index} className="topology-jack" x={5 + (index % 4) * 7.4} y={index < 4 ? -14 : -5} width={5.8} height={6} rx={0.8} />
        ))}
        <rect className="topology-screen" x={5} y={6} width={28} height={6.5} rx={1.4} />
        <rect className="topology-light" x={-37} y={20.4} width={74} height={2} rx={1} />
        <circle className="topology-led is-a" cx={7} cy={-17.4} r={1.4} />
        <circle className="topology-led is-b" cx={14.4} cy={-17.4} r={1.4} />
      </>
    );
  }
  if (shape === "firewall") {
    const bricks = [[-12, 14], [4, 14], [20, 14], [-12, 6], [-4, 14], [12, 14], [28, 6], [-12, 14], [4, 14], [20, 14]];
    return (
      <>
        <rect className="topology-face" x={-39} y={-18} width={77} height={35} rx={4} />
        <path className="topology-light" d={SHIELD} />
        {bricks.map(([x, width], index) => (
          <rect key={index} className="topology-light is-soft" x={x} y={index < 3 ? -14 : index < 7 ? -7.5 : -1} width={width} height={5} rx={0.8} />
        ))}
        {row(6, (index) => (
          <rect key={index} className="topology-jack" x={-12 + index * 7} y={7.5} width={5.6} height={5.6} rx={0.8} />
        ))}
        <circle className="topology-led is-b" cx={33} cy={10.4} r={1.8} />
      </>
    );
  }
  if (shape === "ap") {
    return (
      <>
        <rect className="topology-rim" x={-24.5} y={-24.5} width={49} height={49} rx={13} />
        {[6.5, 12.5, 18.5].map((radius) => (
          <path key={radius} className="topology-wave" d={`M${-radius * 0.72} ${7 - radius * 0.72}A${radius} ${radius} 0 0 1 ${radius * 0.72} ${7 - radius * 0.72}`} />
        ))}
        <circle className="topology-light" cy={8} r={2.8} />
        <circle className="topology-led is-a" cx={16} cy={17} r={1.8} />
      </>
    );
  }
  if (shape === "phone") {
    return (
      <>
        <rect className="topology-face" x={-29} y={-25} width={15} height={50} rx={7} />
        <rect className="topology-light" x={-22.4} y={-12} width={1.8} height={24} rx={0.9} />
        <rect className="topology-face" x={-8.5} y={-25} width={38} height={23} rx={3} />
        <rect className="topology-screen" x={-5.5} y={-22} width={32} height={17} rx={1.6} />
        {row(9, (index) => (
          <rect key={index} className="topology-key" x={-8 + (index % 3) * 9.6} y={3 + Math.floor(index / 3) * 7.6} width={7.4} height={5.2} rx={1.6} />
        ))}
        <rect className="topology-led is-a" x={23} y={3} width={5.5} height={3} rx={1.5} />
      </>
    );
  }
  if (shape === "server") {
    return (
      <>
        <rect className="topology-face" x={-23} y={-35} width={46} height={70} rx={3} />
        {row(4, (unit) => (
          <g key={unit} transform={`translate(0 ${-26.3 + unit * 17.4})`}>
            <rect className="topology-bay" x={-20} y={-6.9} width={40} height={13.8} rx={1.8} />
            {row(4, (bay) => (
              <rect key={bay} className="topology-jack" x={-17.5 + bay * 6.6} y={-4.6} width={5} height={9.2} rx={0.8} />
            ))}
            <circle className={`topology-led ${unit % 2 ? "is-b" : "is-a"}`} cx={14.8} cy={-2.4} r={1.6} />
            <rect className="topology-light" x={11.8} y={2.2} width={6} height={1.6} rx={0.8} />
          </g>
        ))}
      </>
    );
  }
  if (shape === "port") {
    return (
      <>
        <path className="topology-face" d="M-19-14H19V10H9V18H-9V10H-19Z" />
        {row(8, (index) => (
          <rect key={index} className="topology-key" x={-15.4 + index * 4.1} y={-12} width={2} height={8} rx={0.5} />
        ))}
        <circle className="topology-led is-a" cx={-17} cy={-20.5} r={2.2} />
        <circle className="topology-led is-b" cx={17} cy={-20.5} r={2.2} />
      </>
    );
  }
  if (shape === "cloud") {
    return (
      <>
        <path className="topology-wave" d="M-24 4H22M14-4L23 4L14 12" />
        <circle className="topology-led is-a" cx={-30} cy={4} r={2.2} />
      </>
    );
  }
  return (
    <>
      <rect className="topology-face" x={-17} y={-19} width={34} height={12} rx={4} />
      <circle className="topology-led is-a" cx={-8} cy={-13} r={2} />
      <circle className="topology-led is-b" cy={-13} r={2} />
      <circle className="topology-led is-c" cx={8} cy={-13} r={2} />
      <rect className="topology-light" x={-34} y={-1.4} width={68} height={2.8} />
      {row(4, (index) => (
        <rect key={index} className="topology-jack" x={-17 + index * 9.2} y={8} width={6.8} height={7.4} rx={1} />
      ))}
    </>
  );
}

function cloudOr(shape: DeviceShape, className: string) {
  const box = CHASSIS[shape];
  return box ? <rect className={className} {...box} /> : <path className={className} d={CLOUD} />;
}

/** Gradients the marks share. Put this once in the picture. */
export function DeviceMarkDefs() {
  return (
    <defs>
      <linearGradient id="topology-gloss" x1="0" y1="0" x2="0" y2="1">
        <stop className="topology-gloss-top" offset="0" />
        <stop className="topology-gloss-middle" offset="0.45" />
        <stop className="topology-gloss-bottom" offset="1" />
      </linearGradient>
      <radialGradient id="topology-under">
        <stop className="topology-under-in" offset="0" />
        <stop className="topology-under-out" offset="1" />
      </radialGradient>
    </defs>
  );
}

/** One device in the 2-D view, drawn from the front. */
export function DeviceMark({
  shape,
  role,
  source,
  selected,
  hot,
  unknown,
  traced,
}: {
  shape: DeviceShape;
  role: DeviceRole;
  source: boolean;
  selected: boolean;
  hot: boolean;
  unknown?: boolean;
  traced?: boolean;
}) {
  const state = `${selected ? " is-selected" : ""}${hot ? " is-hot" : ""}${unknown ? " is-unknown" : ""}${traced ? " is-traced" : ""}`;
  const box = CHASSIS[shape] ?? { y: -32, height: 54, width: 92 };
  return (
    <g className="topology-mark" transform={`scale(${MARK_SCALE})`} style={{ "--device": `var(${ROLE_COLOR_VAR[role]})` } as CSSProperties}>
      <ellipse className="topology-under" cy={box.y + box.height + 1} rx={box.width * 0.6} ry={9} />
      {source ? <circle className="topology-source" r={61} /> : null}
      {cloudOr(shape, `topology-node${state}`)}
      {unknown ? null : cloudOr(shape, "topology-gloss")}
      <g className={unknown ? "topology-front is-unknown" : "topology-front"}>
        <Front shape={shape} />
      </g>
    </g>
  );
}

const ICON: Record<DeviceShape, ReactNode> = {
  switch: <path d="M4 9h13l-3-3M20 15H7l3 3" />,
  router: <path d="M12 3v6M9.5 6.500L12 9l2.5-2.500M12 21v-6M9.5 17.500L12 15l2.5 2.500M9 12H3M5.5 9.500L3 12l2.5 2.500M15 12h6M18.5 9.500L21 12l-2.5 2.5" />,
  firewall: <path d="M12 3l7 2.500V11c0 5-3 8-7 10c-4-2-7-5-7-10V5.500Z" />,
  ap: <path d="M4 10a11.5 11.5 0 0 1 16 0M7.5 14a6.5 6.5 0 0 1 9 0M12 18.200v.1" />,
  phone: <path d="M5 4h4l1.5 5L8 10.500a11 11 0 0 0 5.5 5.500L15 13.500l5 1.500v4a1.5 1.5 0 0 1-1.5 1.500C10.5 20.5 3.5 13.5 3.5 5.500A1.5 1.5 0 0 1 5 4Z" />,
  server: <path d="M5 4h14v6.500H5zM5 13.500h14V20H5zM8.5 7.200v.1M8.5 16.700v.1" />,
  other: <path d="M5 7h14v10H5zM9 12v.1M12 12v.1M15 12v.1" />,
  cloud: <path d="M7 18a4 4 0 0 1-.5-8a6 6 0 0 1 11.3 1A3.6 3.6 0 0 1 17 18Z" />,
  port: <path d="M5 5h14v10h-3.500v4h-7v-4H5zM9 5v3M12 5v3M15 5v3" />,
};

/** The small colour and symbol beside a name, in the legend and the neighbor list. */
export function DeviceSwatch({ shape, role, unknown }: { shape: DeviceShape; role: DeviceRole; unknown?: boolean }) {
  return (
    <span className={`topology-swatch${unknown ? " is-unknown" : ""}`} style={unknown ? undefined : { background: `var(${ROLE_COLOR_VAR[role]})` }} aria-hidden="true">
      <svg viewBox="0 0 24 24">{ICON[shape]}</svg>
    </span>
  );
}
