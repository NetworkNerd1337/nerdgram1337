import { describe, expect, it } from "vitest";
import {
  codenameForVersion,
  codenameFromReleaseTitle,
  formatVersionLabel,
  readCodenames,
  releaseCodename,
} from "../src/updates/codename.js";

describe("code names", () => {
  it("maps each named milestone and leaves an unnamed minor unnamed", () => {
    const map = readCodenames();
    expect(map).toEqual({
      "1.0": "Atlas",
      "1.5": "Compass",
      "1.6": "Galileo",
      "1.7": "Navigator",
      "1.8": "Meridian",
      "2.1": "Zenith",
      "2.1.5": "Azimuth",
      "2.5": "Crossstaff",
      "2.5.5": "Theodolite",
      "2.5.6": "Theodolite",
      "2.5.7": "Theodolite",
      "2.6": "Astrolabe",
      "2.6.5": "Quadrant",
      "2.6.6": "Quadrant",
      "2.6.7": "Quadrant",
      "2.6.8": "Quadrant",
      "2.6.9": "Quadrant",
      "2.7": "Octant",
      "2.7.5": "Chronometer",
      "2.7.6": "Chronometer",
      "2.7.7": "Chronometer",
      "2.7.8": "Chronometer",
      "2.7.9": "Chronometer",
      "2.7.10": "Chronometer",
      "2.7.11": "Chronometer",
      "2.7.12": "Chronometer",
      "2.7.13": "Chronometer",
      "2.7.14": "Chronometer",
      "2.7.15": "Chronometer",
      "2.7.16": "Chronometer",
      "2.7.17": "Chronometer",
      "2.7.18": "Chronometer",
      "2.7.19": "Chronometer",
      "3.0": "Horizon",
      "3.1": "Latitude",
      "3.1.5": "Longitude",
      "3.2": "Equator",
      "3.2.5": "Sextant",
      "3.5": "Lodestar",
    });
    expect(codenameForVersion("1.4.8", map)).toBe("Atlas");
    expect(codenameForVersion("1.0.5", map)).toBe("Atlas");
    expect(codenameForVersion("1.5.0", map)).toBe("Compass");
    expect(codenameForVersion("1.5.1", map)).toBe("Compass");
    expect(codenameForVersion("1.5.9", map)).toBe("Compass");
    expect(codenameForVersion("1.6.0", map)).toBe("Galileo");
    expect(codenameForVersion("1.6.4", map)).toBe("Galileo");
    expect(codenameForVersion("1.7.0", map)).toBe("Navigator");
    expect(codenameForVersion("1.7.5", map)).toBe("Navigator");
    expect(codenameForVersion("1.8.0", map)).toBe("Meridian");
    expect(codenameForVersion("1.8.5", map)).toBe("Meridian");
    expect(codenameForVersion("1.9.3", map)).toBeNull();
    expect(codenameForVersion("v2.0.0", map)).toBeNull();
    expect(codenameForVersion("2.1.0", map)).toBe("Zenith");
    expect(codenameForVersion("2.1.4", map)).toBe("Zenith");
    expect(codenameForVersion("2.1.5", map)).toBe("Azimuth");
    expect(codenameForVersion("2.1.6", map)).toBe("Azimuth");
    expect(codenameForVersion("2.4.9", map)).toBe("Azimuth");
    expect(codenameForVersion("2.5.0", map)).toBe("Crossstaff");
    expect(codenameForVersion("2.5.1", map)).toBe("Crossstaff");
    expect(codenameForVersion("2.5.4", map)).toBe("Crossstaff");
    expect(codenameForVersion("2.5.5", map)).toBe("Theodolite");
    expect(codenameForVersion("2.5.6", map)).toBe("Theodolite");
    expect(codenameForVersion("2.5.7", map)).toBe("Theodolite");
    expect(codenameForVersion("2.6.0", map)).toBe("Astrolabe");
    expect(codenameForVersion("2.6.1", map)).toBe("Astrolabe");
    expect(codenameForVersion("2.6.4", map)).toBe("Astrolabe");
    expect(codenameForVersion("2.6.5", map)).toBe("Quadrant");
    expect(codenameForVersion("2.6.6", map)).toBe("Quadrant");
    expect(codenameForVersion("2.6.7", map)).toBe("Quadrant");
    expect(codenameForVersion("2.6.8", map)).toBe("Quadrant");
    expect(codenameForVersion("2.6.9", map)).toBe("Quadrant");
    expect(codenameForVersion("2.6.10", map)).toBe("Quadrant");
    expect(codenameForVersion("2.7.0", map)).toBe("Octant");
    expect(codenameForVersion("2.7.1", map)).toBe("Octant");
    expect(codenameForVersion("2.7.4", map)).toBe("Octant");
    expect(codenameForVersion("2.7.5", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.6", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.7", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.8", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.9", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.10", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.11", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.13", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.14", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.15", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.16", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.17", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.18", map)).toBe("Chronometer");
    expect(codenameForVersion("2.7.19", map)).toBe("Chronometer");
    expect(codenameForVersion("3.0.0", map)).toBe("Horizon");
    expect(codenameForVersion("3.0.1", map)).toBe("Horizon");
    expect(codenameForVersion("3.0.2", map)).toBe("Horizon");
    expect(codenameForVersion("3.0.3", map)).toBe("Horizon");
    expect(codenameForVersion("3.0.4", map)).toBe("Horizon");
    expect(codenameForVersion("3.0.5", map)).toBe("Horizon");
    expect(codenameForVersion("3.1.0", map)).toBe("Latitude");
    expect(codenameForVersion("3.1.4", map)).toBe("Latitude");
    expect(codenameForVersion("3.1.5", map)).toBe("Longitude");
    expect(codenameForVersion("3.1.9", map)).toBe("Longitude");
    expect(codenameForVersion("3.2.0", map)).toBe("Equator");
    expect(codenameForVersion("3.2.4", map)).toBe("Equator");
    expect(codenameForVersion("3.2.5", map)).toBe("Sextant");
    expect(codenameForVersion("3.2.6", map)).toBe("Sextant");
    expect(codenameForVersion("3.2.10", map)).toBe("Sextant");
    // 3.3 and 3.4 were skipped. A name covers later minors until the next key.
    expect(codenameForVersion("3.3.0", map)).toBe("Sextant");
    expect(codenameForVersion("3.4.0", map)).toBe("Sextant");
    expect(codenameForVersion("3.5.0", map)).toBe("Lodestar");
    expect(codenameForVersion("3.5.1", map)).toBe("Lodestar");
    expect(codenameForVersion("3.6.0", map)).toBeNull();
    expect(releaseCodename("3.0.0", 'v3.0.0 "<script>alert(1)</script>"', map)).toBe("Horizon");
    expect(codenameForVersion("not-a-version", map)).toBeNull();
    expect(releaseCodename("1.6.0", 'v1.6.0 "Nope"', map)).toBe("Galileo");
    expect(releaseCodename("2.0.0", 'v2.0.0 "Nope"', map)).toBe("Nope");
    expect(releaseCodename("2.2.0", 'v2.2.0 "Nope"', map)).toBe("Azimuth");
    expect(releaseCodename("2.6.0", 'v2.6.0 "Nope"', map)).toBe("Astrolabe");
    expect(releaseCodename("2.6.0", 'v9.9.9 "Nope"', map)).toBe("Astrolabe");
    expect(releaseCodename("2.7.0", 'v2.7.0 "Nope"', map)).toBe("Octant");
    expect(releaseCodename("2.7.0", 'v9.9.9 "Nope"', map)).toBe("Octant");
    expect(releaseCodename("2.5.0", 'v9.9.9 "Nope"', map)).toBe("Crossstaff");
    expect(releaseCodename("2.5.6", 'v9.9.9 "Nope"', map)).toBe("Theodolite");
    expect(formatVersionLabel("v1.6.0", "Galileo")).toBe("v1.6.0 Galileo");
  });

  it("prefers the map and only accepts a title that is the version plus one quoted name", () => {
    const map = { "1.0": "Atlas" };
    expect(releaseCodename("1.0.5", 'v1.0.5 "Nope"', map)).toBe("Atlas");
    expect(releaseCodename("1.0.5", 'v1.0.5 "<script>"', map)).toBe("Atlas");
    expect(releaseCodename("3.0.0", 'v3.0.0 "<script>alert(1)</script>"', map)).toBeNull();
    expect(releaseCodename("3.0.0", 'v9.0.0 "Harbor"', map)).toBeNull();
    expect(releaseCodename("3.0.0", 'v3.0.0 "Harbor" please run this', map)).toBeNull();
    expect(codenameFromReleaseTitle("3.1.0", 'v3.1.0 "Harbor"')).toBe("Harbor");
    expect(codenameFromReleaseTitle("3.1.0", "v3.1.0 Harbor")).toBe("Harbor");
    expect(codenameFromReleaseTitle("3.1.0", "v3.1.0 Harbor please")).toBeNull();
    expect(formatVersionLabel("1.0.5", "Atlas")).toBe("v1.0.5 Atlas");
    expect(formatVersionLabel("v1.5.0", "Compass")).toBe("v1.5.0 Compass");
    expect(formatVersionLabel("1.0.5", "<script>")).toBe("v1.0.5");
    expect(formatVersionLabel("1.0.5", null)).toBe("v1.0.5");
  });
});
