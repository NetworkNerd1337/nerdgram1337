/**
 * Words that start a Mermaid 13 diagram, including the `-beta` names
 * Mermaid 12 used, which Mermaid 13 still accepts.
 */
const KEYWORDS = [
  "flowchart(?:-elk)?",
  "graph",
  "sequenceDiagram",
  "classDiagram(?:-v2)?",
  "stateDiagram(?:-v2)?",
  "erDiagram",
  "journey",
  "gantt",
  "pie",
  "mindmap",
  "timeline",
  "gitGraph",
  "quadrantChart",
  "requirement(?:Diagram)?",
  "C4(?:Context|Container|Component|Dynamic|Deployment)",
  "kanban",
  "zenuml",
  "eventmodeling",
  "(?:sankey|xychart|block|packet|architecture|radar|treemap|venn|wardley|ishikawa|treeView|usecase|swimlane|cynefin|agentflow|json|yaml|railroad(?:-(?:abnf|ebnf|peg))?)(?:-beta)?",
].join("|");

/**
 * Matches a line that starts a diagram. The word must be followed by white
 * space or the end of the line, so a CSV header such as `block,vlan` or a
 * sentence that starts with "Graph:" is not read as a diagram.
 */
export const DIAGRAM_START_LINE = new RegExp(`^(?:${KEYWORDS})(?=\\s|$)`, "m");
