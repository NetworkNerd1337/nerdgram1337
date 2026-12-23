import { parseDocument } from "htmlparser2";
import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "../src/cableMap/sanitizeSvg.js";
import { MAX_SVG_DEPTH, isPlainMarkup, svgNestsDeeperThan } from "../src/svgTree.js";
import { sanitizeThumbnailSvg } from "../src/thumbnails.js";

type Tree = { children?: Tree[]; attribs?: unknown };

/** Depth of the tree the parser builds, counted without recursion. */
function parsedDepth(svg: string): number {
  let deepest = 0;
  const pending: [Tree, number][] = [[parseDocument(svg, { xmlMode: true }) as unknown as Tree, 0]];
  while (pending.length) {
    const [node, depth] = pending.pop()!;
    const here = node.attribs ? depth + 1 : depth;
    deepest = Math.max(deepest, here);
    for (const child of node.children ?? []) pending.push([child, here]);
  }
  return deepest;
}

/** Same numbers on every run, so a failure can be repeated. */
function seeded(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * below);
  };
}

const PIECES = [
  "<g>", "<g>", "<a>", "</g>", "</a>", "</x>", "<g/>", "<g / >", "<a b='", "<a b=\"", "'", '"', ">", "<", "/", "=", " ", "\n",
  "<!--", "-->", "<!-->", "<!---", "--!>", "<![CDATA[", "]]>", "<!DOCTYPE g>", "<!", "<?x", "?>", "<a b=c/>", "<a b = 'x>'>", "< g>", "</ g>",
  "</>", "<<", "</<", "<a ='>'>", "&amp;", "&", "&#x3c;", "text", "<g x", "<a'b>", "--", "]",
];

/** Long enough for a slow machine, far below what the old code needed. */
const QUICK_MS = 5000;

function timed(run: () => void): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

describe("SVG nesting limit", () => {
  it("never reports less depth than the parser builds", () => {
    const next = seeded(20261223);
    for (let round = 0; round < 6000; round += 1) {
      const svg = Array.from({ length: 1 + next(24) }, () => PIECES[next(PIECES.length)]).join("");
      const depth = parsedDepth(svg);
      if (depth > 0) expect(svgNestsDeeperThan(svg, depth - 1), JSON.stringify(svg)).toBe(true);
      // The parser drops a tag that the text cuts off, and the count includes it.
      expect(svgNestsDeeperThan(svg, depth + 1), JSON.stringify(svg)).toBe(false);
    }
  });

  it("accepts the limit and refuses one level more with a 400", () => {
    const nested = (levels: number) => `<svg>${"<g>".repeat(levels - 1)}${"</g>".repeat(levels - 1)}</svg>`;
    expect(sanitizeThumbnailSvg(nested(MAX_SVG_DEPTH))).toBe(nested(MAX_SVG_DEPTH));
    for (const clean of [sanitizeThumbnailSvg, sanitizeSvg]) {
      let error: unknown;
      try {
        clean(nested(MAX_SVG_DEPTH + 1));
      } catch (err) {
        error = err;
      }
      expect(error).toMatchObject({ status: 400, code: "invalid", message: "The SVG is nested too deeply." });
    }
  });
});

describe("SVG markup that HTML and XML read differently", () => {
  const frame = '<iframe src="https://example.test/"></iframe>';
  // Each one hides the frame from an XML parser. A browser that reads it as HTML shows the frame.
  const hidden = [
    `<svg><!-->${frame}--></svg>`,
    `<svg><!--->${frame}--></svg>`,
    `<svg><!-->${frame}</svg>`,
    `<svg><!--a--!>${frame}--></svg>`,
    `<svg><?x >${frame}?></svg>`,
    `<svg><?x >${frame}</svg>`,
    `<svg><!x '>${frame}'></svg>`,
    `<svg><![CDATA[>${frame}</svg>`,
    `<svg><foreignObject><div><![CDATA[>${frame}]]></div></foreignObject></svg>`,
    `<svg><<iframe src="https://example.test/"/></svg>`,
    `<svg><\u00e9 a='>${frame}'/></svg>`,
    `<svg><foreignObject><style><a b='</style>${frame}'/></style></foreignObject></svg>`,
    `<svg><style><a b='</style>${frame}</svg>`,
  ];

  it.each(hidden)("leaves no frame in %s", (svg) => {
    expect(isPlainMarkup(svg)).toBe(false);
    for (const clean of [sanitizeThumbnailSvg, sanitizeSvg]) {
      const cleaned = clean(svg);
      expect(cleaned).not.toMatch(/<iframe/i);
      expect(isPlainMarkup(cleaned)).toBe(true);
    }
  });

  it("returns plain markup unchanged", () => {
    const svg = `<svg viewBox="0 0 9 9"><style>.a>.b{fill:red}</style><g data-id='$'><text x="1">caf\u00e9 &amp; &lt;b&gt;</text><br/></g></svg>`;
    expect(isPlainMarkup(svg)).toBe(true);
    expect(sanitizeThumbnailSvg(svg)).toBe(svg);
  });

  it("accepts only complete tags with quoted attributes", () => {
    for (const svg of ["<g/>", "<g />", '<g a="1" b = \'2\'\n/>', "<g></g >", "a > b"]) expect(isPlainMarkup(svg), svg).toBe(true);
    for (const svg of ["<g", "<g a", "<g a>", "<g a=1>", '<g a="1"b="2">', '<g a="<">', '<g\u00a0a="1">', "<g a='1", "<g / >", "< g>", "</ g>"]) {
      expect(isPlainMarkup(svg), svg).toBe(false);
    }
  });

  it("keeps the text of a CDATA section", () => {
    expect(sanitizeThumbnailSvg("<svg><text><![CDATA[a < b]]></text></svg>")).toBe("<svg><text>a &lt; b</text></svg>");
  });
});

describe("SVG cleanup on crafted documents", () => {
  const count = 60_000;
  const crafted: Record<string, string> = {
    "many top-level elements": "<g/>".repeat(count),
    "many siblings": `<svg>${"<g/>".repeat(count)}</svg>`,
    "many blocked elements": `<svg>${"<iframe/>".repeat(count)}</svg>`,
    "many event handlers": `<svg>${"<g onclick='x'/>".repeat(count)}</svg>`,
    "many stray closing script tags": `<svg>${"</script>".repeat(count)}</svg>`,
    "nested script fragments": `<svg><t>${"<scr".repeat(count)}${"ipt".repeat(count)}</t></svg>`,
    "unclosed comments": `<svg>${"<!--".repeat(count)}`,
    "a long run of spaces before an attribute value": `<svg><g a${" ".repeat(count)}=${" ".repeat(count)}x</svg>`,
    "a long run of spaces in a tag": `<svg><g${" ".repeat(count)}"</svg>`,
    "deep nesting": `<svg>${"<g>".repeat(count)}`,
    "deep nesting behind stray closing tags": `<svg>${"<g></x>".repeat(count)}`,
  };
  for (const [name, svg] of Object.entries(crafted)) {
    it(`finishes quickly: ${name}`, () => {
      let cleaned = "";
      const ms = timed(() => {
        try {
          cleaned = sanitizeThumbnailSvg(svg);
        } catch (err) {
          expect(err).toMatchObject({ status: 400 });
        }
      });
      expect(ms).toBeLessThan(QUICK_MS);
      expect(cleaned).not.toMatch(/<\/?script|<iframe|onclick/i);
    });
  }

  it("removes script tags that a removal would build", () => {
    for (const text of ["<scr</script>ipt>", "<scr<scriptipt", "</scr</script>ipt>x", "<scr</scr</script>ipt>ipt", "<SCR</ScRiPt >IPT>"]) {
      expect(sanitizeThumbnailSvg(`<svg><!--${text}--></svg>`)).not.toMatch(/<\/?script/i);
    }
  });
});
