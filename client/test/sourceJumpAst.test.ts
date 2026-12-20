/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { inspectMermaid, renderMermaid } from "../src/lib/mermaidRender";
import { anchorsFromElement, sourceLocationFromAst, type SourceLocation } from "../src/lib/sourceJump";

async function drawn(source: string): Promise<HTMLElement> {
  const { svg } = await renderMermaid(source, "dark");
  const host = document.createElement("div");
  host.appendChild(document.importNode(new DOMParser().parseFromString(svg, "image/svg+xml").documentElement, true));
  document.body.appendChild(host);
  return host;
}

async function jump(source: string, host: ParentNode, selector: string): Promise<SourceLocation | null> {
  const target = host.querySelector(selector);
  expect(target, selector).toBeTruthy();
  const prepared = await inspectMermaid(source);
  return sourceLocationFromAst(source, prepared.ok ? prepared.diagram : null, anchorsFromElement(target));
}

function lineOf(source: string, hit: SourceLocation | null): string {
  if (!hit) return "";
  return (source.split("\n")[hit.line - 1] ?? "").slice(hit.column);
}

describe("preview click to source through the Mermaid AST", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("finds a flowchart node, a repeated edge, its label, and a subgraph below front matter", async () => {
    const source = [
      "---",
      "title: Site",
      "---",
      "flowchart LR",
      "  subgraph site [Site A]",
      "    sw[Switch]",
      "  end",
      "  sw -->|Gi0/1| r1((Router))",
      "  sw -->|Gi0/2| r1",
      "",
    ].join("\n");
    const host = await drawn(source);
    const node = await jump(source, host, 'g.node[data-id="r1"] text');
    expect(node?.line).toBe(8);
    expect(lineOf(source, node)).toMatch(/^r1\(\(Router\)\)/);
    const first = await jump(source, host, 'g.node[data-id="sw"] rect');
    expect(first).toEqual({ line: 6, column: 4 });
    const second = await jump(source, host, 'g.edgeLabel[data-id="L_sw_r1_2"] text');
    expect(second?.line).toBe(9);
    const subgraph = await jump(source, host, 'g.cluster[data-id="site"] text');
    expect(subgraph?.line).toBe(5);
  }, 30_000);

  it("goes to a node's definition, not an earlier bare mention, as Mermaid 12 did", async () => {
    const flow = "flowchart LR\n  Core[Core] --> Atlanta\n  Core -->|link| Atlanta\n  Atlanta[Atlanta]\n  Plain --> Core\n";
    const flowHost = await drawn(flow);
    const atlanta = await jump(flow, flowHost, 'g.node[data-id="Atlanta"] text');
    expect(atlanta?.line).toBe(4);
    expect(lineOf(flow, atlanta)).toMatch(/^Atlanta\[Atlanta\]/);
    // A node that is never labeled keeps its first mention.
    expect((await jump(flow, flowHost, 'g.node[data-id="Plain"] text'))?.line).toBe(5);
    document.body.innerHTML = "";

    const er = "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER {\n    int id\n  }\n";
    const erHost = await drawn(er);
    const order = await jump(er, erHost, 'g.node[data-ast="n:ORDER"]');
    expect(order?.line).toBe(3);
    expect(lineOf(er, order)).toMatch(/^ORDER \{/);
    expect((await jump(er, erHost, 'g.node[data-ast="n:CUSTOMER"]'))?.line).toBe(2);
    document.body.innerHTML = "";

    const cls = "classDiagram\n  Animal <|-- Dog\n  class Dog {\n    +bark()\n  }\n";
    const clsHost = await drawn(cls);
    expect((await jump(cls, clsHost, 'g.node[data-ast="n:Dog"]'))?.line).toBe(3);
    expect((await jump(cls, clsHost, 'g.node[data-ast="n:Animal"]'))?.line).toBe(2);
  }, 30_000);

  it("finds a sequence message, a participant, and a note", async () => {
    const source = "sequenceDiagram\n  participant A as Alice\n  A->>B: hello\n  A->>B: again\n  Note right of B: think\n";
    const host = await drawn(source);
    const messages = host.querySelectorAll("g.message text.messageText");
    expect(messages.length).toBe(2);
    const prepared = await inspectMermaid(source);
    const diagram = prepared.ok ? prepared.diagram : null;
    expect(sourceLocationFromAst(source, diagram, anchorsFromElement(messages[1]))?.line).toBe(4);
    expect((await jump(source, host, 'g.participant[data-id="A"] text'))?.line).toBe(2);
    expect((await jump(source, host, "g.notes text.noteText"))?.line).toBe(5);
  }, 30_000);

  it("finds a class member, a state, and an ER attribute", async () => {
    const classes = "classDiagram\n  class Animal {\n    +name: string\n    +eat()\n  }\n  Animal <|-- Dog : inherits\n";
    const classHost = await drawn(classes);
    expect((await jump(classes, classHost, "text.member.method"))?.line).toBe(4);
    expect((await jump(classes, classHost, 'g.edgeLabel[data-id^="id_Animal_Dog"] text'))?.line).toBe(6);
    document.body.innerHTML = "";

    const states = "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : go\n";
    const stateHost = await drawn(states);
    expect((await jump(states, stateHost, 'g.edgeLabel[data-id="edge1"] text'))?.line).toBe(3);
    document.body.innerHTML = "";

    const er = "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  CUSTOMER {\n    string name\n  }\n";
    const erHost = await drawn(er);
    expect((await jump(er, erHost, 'g[data-ast="a:CUSTOMER.name"] text'))?.line).toBe(4);
  }, 30_000);

  it("returns null without a parsed diagram or an AST id", async () => {
    expect(sourceLocationFromAst("flowchart LR\n  A --> B\n", null, [])).toBeNull();
    expect(sourceLocationFromAst("flowchart LR\n  A --> B\n", { parse: {} }, [])).toBeNull();
  });
});
