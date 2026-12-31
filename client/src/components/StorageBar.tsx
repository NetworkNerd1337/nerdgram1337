import type { StoragePart } from "../lib/storage";
import { bytesText, percentText, sumBytes } from "../lib/storage";

/**
 * One whole, split into parts in the colors of `data-part`. The table beside it
 * has the same numbers, so the bar is one picture to a screen reader.
 */
export function StorageBar({
  parts,
  label,
  thin = false,
  active = null,
  onActive,
}: {
  parts: readonly StoragePart[];
  label: string;
  thin?: boolean;
  /** The part being pointed at, here or in the table. The others step back. */
  active?: string | null;
  onActive?: (id: string | null) => void;
}) {
  const total = sumBytes(parts);
  const shown = parts.filter((part) => part.bytes > 0);
  const described = shown.map((part) => `${part.label} ${percentText(part.bytes, total)}`).join(", ");
  return (
    <span className={`storage-bar${thin ? " is-thin" : ""}`} role="img" aria-label={described ? `${label}: ${described}` : `${label}: empty`}>
      {shown.map((part) => (
        <span
          key={part.id}
          className="storage-part"
          data-part={part.id}
          data-dim={active !== null && active !== part.id ? true : undefined}
          style={{ flexGrow: part.bytes }}
          title={thin ? undefined : `${part.label}: ${bytesText(part.bytes)}, ${percentText(part.bytes, total)}`}
          onPointerEnter={onActive ? () => onActive(part.id) : undefined}
          onPointerLeave={onActive ? () => onActive(null) : undefined}
        />
      ))}
    </span>
  );
}
