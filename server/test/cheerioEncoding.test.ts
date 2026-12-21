import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { describe, expect, it } from "vitest";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

type Lock = { packages: Record<string, { version?: string }> };

function lockfile(): Lock {
  return JSON.parse(readFileSync(path.join(serverRoot, "package-lock.json"), "utf8")) as Lock;
}

describe("cheerio encoding sniffer", () => {
  it("installs encoding-sniffer 1.x, so whatwg-encoding is no longer pulled in", () => {
    const pkg = JSON.parse(readFileSync(path.join(serverRoot, "package.json"), "utf8")) as { overrides?: Record<string, string> };
    // Remove this override once a cheerio release depends on encoding-sniffer 1.x.
    expect(pkg.overrides?.["encoding-sniffer"]).toBe("^1.0.2");
    const packages = lockfile().packages;
    expect(packages["node_modules/encoding-sniffer"]?.version).toMatch(/^1\./);
    expect(Object.keys(packages).filter((key) => /(^|\/)whatwg-encoding$/.test(key))).toEqual([]);
  });

  it("still decodes a buffer by its meta charset", () => {
    const html = Buffer.concat([
      Buffer.from('<meta charset="windows-1252"><p>caf', "latin1"),
      Buffer.from([0xe9]),
      Buffer.from("</p>", "latin1"),
    ]);
    expect(cheerio.loadBuffer(html)("p").text()).toBe("café");
  });

  it("still decodes a buffer by its byte order mark", () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("<p>R\u00e9seau</p>", "utf16le")]);
    expect(cheerio.loadBuffer(utf16)("p").text()).toBe("Réseau");
  });

  it("leaves a string load untouched", () => {
    expect(cheerio.load("<p>caf\u00e9</p>")("p").text()).toBe("café");
  });
});
