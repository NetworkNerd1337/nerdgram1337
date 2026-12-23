/**
 * What messages call the other side of a sync: "GitHub", or the host of
 * another Git server. `configStore` sets it whenever it reads or saves the
 * connection, so an error names the server the person chose.
 */
let current = "GitHub";
let held: string | null = null;

export function setPlace(name: string): void {
  current = name;
}

/** Name a server while someone signs in to it, before its settings are saved. Null lets go. */
export function holdPlace(name: string | null): void {
  held = name;
}

export function place(): string {
  return held ?? current;
}
