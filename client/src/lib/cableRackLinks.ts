import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";

/** What the cable map's Rack elevations dialog says the links are for. */
export const CABLE_RACK_LINKS_NOTE =
  "Each run's rack and RU at the A end and Z end are checked against the devices and patch panels in these rack elevations. The rack elevation's Where used panel counts the patch panel ports this map uses. Linking reads the files; it does not change them.";

/** A cable map with these rack elevation links. An empty list drops the key. */
export function withRackLinks(doc: CableMapDocument, paths: readonly string[]): CableMapDocument {
  const { rackElevations: _old, ...rest } = doc;
  void _old;
  return paths.length > 0 ? { ...rest, rackElevations: [...paths] } : rest;
}
