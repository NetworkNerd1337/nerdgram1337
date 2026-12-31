import type { ReactNode } from "react";

/** Line icons for the sidebar, drawn in the text color. */
const ICONS = {
  dashboard: <path d="M2.5 2.5h4.5v5H2.5zM9 2.5h4.5v3H9zM9 7.5h4.5v6H9zM2.5 9.5h4.5v4H2.5z" />,
  recent: <path d="M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2zM8 4.8V8l2.3 1.5" />,
  bookmarks: <path d="M4 2.5h8v11L8 10.6l-4 2.9z" />,
  templates: <path d="M2.5 3h11v3h-11zM2.5 8.5h5V13h-5zM10 8.5h3.5M10 10.8h3.5M10 13h2" />,
  cables: <path d="M2 4.5h3v3H2zM11 8.5h3v3h-3zM5 6h1.5C9 6 7 10 9.5 10H11" />,
  circuits: <path d="M3.5 6.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM12.5 6.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM5.3 8h1.4l1-2 1 4 .7-2h1.3" />,
  runbooks: <path d="M4 3h8v10.5H4zM6 1.8h4V4H6zM6 7.6l1 1 2.4-2.4M6 11h4" />,
  racks: <path d="M3 2h10v12H3zM3 6h10M3 10h10M5.2 4h.1M5.2 8h.1M5.2 12h.1M8 4h3M8 8h3M8 12h3" />,
  sites: <path d="M8 14.2S3.2 9.8 3.2 6.4a4.8 4.8 0 0 1 9.6 0C12.8 9.8 8 14.2 8 14.2zM6.4 6.4a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0" />,
  ipplans: <path d="M6 2.5h4v3H6zM2 10.5h4v3H2zM10 10.5h4v3h-4zM8 5.5V8M4 10.5V8h8v2.5" />,
  config: <path d="M2.5 3h11v10h-11zM5 6.2 7 8l-2 1.8M8.5 10h2.5" />,
  impact: <path d="M8 6.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8zM5 11a4.2 4.2 0 0 1 0-6M11 5a4.2 4.2 0 0 1 0 6M3.2 12.8a6.8 6.8 0 0 1 0-9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" />,
  health: <path d="M1.8 8.5h2.7l1.6-4.3 3 7.6 1.7-3.3h3.4" />,
  editing: <path d="M6 3a2.2 2.2 0 1 1 0 4.4A2.2 2.2 0 0 1 6 3zM2 13c0-2.4 1.7-3.8 4-3.8s4 1.4 4 3.8M10.6 3.3a2.1 2.1 0 0 1 0 3.9M11.8 9.6c1.4.5 2.2 1.7 2.2 3.4" />,
  reference: <path d="M8 4c-1.3-1-3.2-1.3-5.5-1.2v9.7c2.3-.1 4.2.2 5.5 1.2 1.3-1 3.2-1.3 5.5-1.2V2.8C11.2 2.7 9.3 3 8 4zM8 4v9.6" />,
  settings: <path d="M2.5 4.5h5M11 4.5h2.5M9.2 2.8a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM2.5 11.5H5M8.5 11.5h5M6.8 9.8a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z" />,
  storage: <path d="M2.5 9.2 4.3 3.6h7.4l1.8 5.6v3.2h-11zM2.5 9.2h11M9.2 10.9h.1M11.2 10.9h.1" />,
  trash: <path d="M2.8 4.2h10.4M6 4V2.4h4V4M4 4.2l.7 9.3h6.6l.7-9.3M6.7 6.8v4M9.3 6.8v4" />,
} satisfies Record<string, ReactNode>;

export type NavIconName = keyof typeof ICONS;

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg className="nav-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}
