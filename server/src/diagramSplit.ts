import {
  escapeLabel,
  graphNodeId,
  type FlowDirection,
  type GraphModel,
  type GraphNode,
  type SplitFieldIssue,
} from "./diagramData.js";
import { diagramLinkLine } from "./diagramLinks.js";

/** A device with this many neighbors, and no diagram column, only proposes a split. */
export const SPLIT_NEIGHBOR_THRESHOLD = 50;

export type SplitProblem = {
  row?: number;
  device?: string;
  message: string;
  fix: string;
};

export type SplitFilePlan = {
  path: string;
  role: "overview" | "child";
  title: string;
  nodes: string[];
};

export type SplitLinkPlan = {
  nodeId: string;
  nodeLabel: string;
  from: string;
  target: string;
  label: string;
};

export type SplitPlan = {
  mode: "none" | "data" | "proposed";
  threshold: number;
  /** True when confirming may write these files. A proposal stays false until it is accepted. */
  ready: boolean;
  childName: string;
  note: string;
  files: SplitFilePlan[];
  links: SplitLinkPlan[];
  problems: SplitProblem[];
};

export type SplitBody = {
  path: string;
  role: "overview" | "child";
  title: string;
  body: string;
};

type Assignment = Map<string, string>;

type Built = {
  plan: SplitPlan;
  files: SplitBody[];
};

export function planDiagramSplit(
  model: GraphModel,
  options: {
    overviewPath: string;
    existingPaths?: readonly string[];
    threshold?: number;
    acceptProposal?: boolean;
    childName?: string;
    direction?: FlowDirection;
  },
): Built {
  const threshold = options.threshold ?? SPLIT_NEIGHBOR_THRESHOLD;
  const overviewPath = options.overviewPath.trim().replace(/\\/g, "/");
  const existing = new Set((options.existingPaths ?? []).map((item) => item.replace(/\\/g, "/")));
  const direction = options.direction ?? "LR";
  const grouped = model.nodes.filter((node) => node.splitGroup);
  const neighborMap = neighborSets(model);
  const busiest = busiestNode(model.nodes, neighborMap);

  if (grouped.length === 0 && (model.splitIssues?.length ?? 0) === 0) {
    if (!busiest || (neighborMap.get(busiest.id)?.size ?? 0) < threshold) {
      return { plan: emptyPlan(threshold), files: [] };
    }
    const childName = (options.childName ?? "").trim() || `${firstLine(busiest.label)} neighbors`;
    const members = new Set(neighborMap.get(busiest.id) ?? []);
    const assignment: Assignment = new Map();
    for (const id of members) assignment.set(id, childName);
    const built = layout({
      model,
      assignment,
      overviewPath,
      existing,
      direction,
      childTitles: new Map([[childName, childName]]),
    });
    const problems = [...nameProblems(childName, 0, busiest.label), ...built.problems];
    const ready = options.acceptProposal === true && problems.length === 0;
    return {
      plan: {
        mode: "proposed",
        threshold,
        ready,
        childName,
        note: `${firstLine(busiest.label)} has ${neighborMap.get(busiest.id)?.size ?? 0} neighbors. This proposes one child diagram. Accept it, or change the name. Nothing is written until you confirm.`,
        files: built.files,
        links: built.links,
        problems,
      },
      files: ready ? built.bodies : [],
    };
  }

  const problems = fieldProblems(model.splitIssues ?? []);
  if (grouped.length === 0) {
    return {
      plan: {
        mode: "data",
        threshold,
        ready: false,
        childName: "",
        note: "The diagram column chooses the child file. Fix the names below. Nothing is written until you confirm.",
        files: [],
        links: [],
        problems,
      },
      files: [],
    };
  }
  const assignment: Assignment = new Map();
  for (const node of grouped) assignment.set(node.id, node.splitGroup ?? "");
  for (const node of model.nodes) {
    if (assignment.has(node.id) || isDiagramPath(node.diagram)) continue;
    problems.push({
      row: node.splitRow,
      device: firstLine(node.label),
      message: missingMessage(node),
      fix: `Put a diagram name on every row for ${firstLine(node.label)}. Use the same name as the other devices that belong in that file.`,
    });
  }
  problems.push(...missingLibraryPaths(model.nodes, existing));
  const titles = new Map<string, string>();
  for (const name of new Set(assignment.values())) titles.set(name, name);
  const built = layout({ model, assignment, overviewPath, existing, direction, childTitles: titles });
  problems.push(...built.problems);
  const ready = problems.length === 0;
  return {
    plan: {
      mode: "data",
      threshold,
      ready,
      childName: "",
      note: "The diagram column chooses the child file. The same name is one diagram. The overview links to each child. Nothing is written until you confirm.",
      files: built.files,
      links: built.links,
      problems,
    },
    files: ready ? built.bodies : [],
  };
}

function emptyPlan(threshold: number): SplitPlan {
  return {
    mode: "none",
    threshold,
    ready: false,
    childName: "",
    note: "",
    files: [],
    links: [],
    problems: [],
  };
}

function isDiagramPath(value: string | undefined): boolean {
  return /\.mmd$/i.test((value ?? "").trim());
}

function missingLibraryPaths(nodes: readonly GraphNode[], existing: Set<string>): SplitProblem[] {
  const problems: SplitProblem[] = [];
  for (const node of nodes) {
    const target = (node.diagram ?? "").replace(/\\/g, "/").trim();
    if (!isDiagramPath(target) || existing.has(target)) continue;
    const stem = fileTitle(target);
    problems.push({
      row: node.linkRow,
      device: firstLine(node.label),
      message: `${target} isn't in this library.`,
      fix: `Add that diagram first, fix the path, or use a plain name like ${stem} to create it in this split.`,
    });
  }
  return problems;
}

function addExistingLibraryClick(
  node: GraphNode,
  nodeId: string,
  from: string,
  existing: Set<string>,
  clicks: { nodeId: string; target: string; title: string }[],
  links: SplitLinkPlan[],
): void {
  const target = (node.diagram ?? "").replace(/\\/g, "/").trim();
  if (!isDiagramPath(target) || !existing.has(target)) return;
  const title = `Open ${fileTitle(target)}`;
  clicks.push({ nodeId, target, title });
  links.push({
    nodeId,
    nodeLabel: firstLine(node.label),
    from,
    target,
    label: `${firstLine(node.label)} → ${target} (already in this library)`,
  });
}

function missingMessage(node: GraphNode): string {
  const name = firstLine(node.label);
  const row = node.splitRow && node.splitRow > 0 ? `Row ${node.splitRow}: ` : "";
  return `${row}${name} has no diagram name.`;
}

function fieldProblems(issues: readonly SplitFieldIssue[]): SplitProblem[] {
  return issues.map((issue) => {
    const row = issue.row && issue.row > 0 ? `Row ${issue.row}: ` : "";
    if (issue.kind === "conflict") {
      return {
        row: issue.row,
        device: issue.device,
        message: `${row}${issue.device} is already in ${issue.kept}.`,
        fix: `Use ${issue.kept} for every row of ${issue.device}, or pick one diagram name and use it on every row.`,
      };
    }
    return {
      row: issue.row,
      device: issue.device,
      message: `${row}diagram name "${issue.value}" has a character a file name cannot use.`,
      fix: `Rename it to letters, numbers, spaces, and hyphens, such as ${issue.device || "Core"}.`,
    };
  });
}

function nameProblems(name: string, row: number, device: string): SplitProblem[] {
  if (!/[\\/:*?"<>|]/.test(name) && name.trim() && name.trim().length <= 60) return [];
  return [
    {
      row: row > 0 ? row : undefined,
      device,
      message: `diagram name "${name}" has a character a file name cannot use.`,
      fix: "Use letters, numbers, spaces, and hyphens, such as Core neighbors.",
    },
  ];
}

function neighborSets(model: GraphModel): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const add = (id: string, other: string) => {
    if (id === other) return;
    const set = map.get(id) ?? new Set<string>();
    set.add(other);
    map.set(id, set);
  };
  for (const edge of model.edges) {
    add(edge.source, edge.target);
    add(edge.target, edge.source);
  }
  return map;
}

function busiestNode(nodes: readonly GraphNode[], neighbors: Map<string, Set<string>>): GraphNode | null {
  let best: GraphNode | null = null;
  let count = -1;
  for (const node of nodes) {
    const next = neighbors.get(node.id)?.size ?? 0;
    if (next > count) {
      best = node;
      count = next;
    }
  }
  return best;
}

function layout(options: {
  model: GraphModel;
  assignment: Assignment;
  overviewPath: string;
  existing: Set<string>;
  direction: FlowDirection;
  childTitles: Map<string, string>;
}): { files: SplitFilePlan[]; links: SplitLinkPlan[]; problems: SplitProblem[]; bodies: SplitBody[] } {
  const problems: SplitProblem[] = [];
  const byId = new Map(options.model.nodes.map((node) => [node.id, node]));
  const groups = [...options.childTitles.keys()].sort((a, b) => a.localeCompare(b));
  const childPath = new Map<string, string>();
  const usedFiles = new Set<string>();
  for (const name of groups) {
    const path = childFilePath(options.overviewPath, name);
    if (path === options.overviewPath || usedFiles.has(path)) {
      problems.push({
        message: `${path} is the same file as another diagram in this split.`,
        fix: `Choose a different diagram name than ${name}.`,
      });
    }
    if (options.existing.has(path)) {
      problems.push({
        message: `${path} is already in this library.`,
        fix: `Choose another diagram name. ${path} is already a file, and this split will not replace it.`,
      });
    }
    usedFiles.add(path);
    childPath.set(name, path);
  }
  if (options.existing.has(options.overviewPath)) {
    problems.push({
      message: `${options.overviewPath} is already in this library.`,
      fix: `Choose another file name. ${options.overviewPath} is already a file, and this split will not replace it.`,
    });
  }

  const homeOf = (id: string): string => {
    const group = options.assignment.get(id);
    if (group && childPath.has(group)) return childPath.get(group) ?? options.overviewPath;
    return options.overviewPath;
  };

  const links: SplitLinkPlan[] = [];
  const files: SplitFilePlan[] = [];
  const bodies: SplitBody[] = [];

  const overviewNodes: { id: string; label: string }[] = [];
  const overviewEdges: { source: string; target: string }[] = [];
  const overviewClicks: { nodeId: string; target: string; title: string }[] = [];
  const usedOverview = new Set<string>();
  const overviewGroupId = new Map<string, string>();
  for (const name of groups) {
    const id = graphNodeId(name, usedOverview);
    const path = childPath.get(name) ?? "";
    overviewGroupId.set(name, id);
    overviewNodes.push({ id, label: name });
    overviewClicks.push({ nodeId: id, target: path, title: `Open ${name}` });
    links.push({
      nodeId: id,
      nodeLabel: name,
      from: options.overviewPath,
      target: path,
      label: `Open ${name}`,
    });
  }
  const loose = options.model.nodes.filter((node) => !options.assignment.has(node.id));
  const looseId = new Map<string, string>();
  for (const node of loose) {
    const id = graphNodeId(firstLine(node.label), usedOverview);
    looseId.set(node.id, id);
    overviewNodes.push({ id, label: firstLine(node.label) });
    addExistingLibraryClick(node, id, options.overviewPath, options.existing, overviewClicks, links);
  }

  const seenOverviewEdges = new Set<string>();
  const addOverviewEdge = (source: string, target: string) => {
    if (!source || !target || source === target) return;
    const key = [source, target].sort().join("\0");
    if (seenOverviewEdges.has(key)) return;
    seenOverviewEdges.add(key);
    overviewEdges.push({ source, target });
  };
  const overviewEnd = (deviceId: string): string => {
    const group = options.assignment.get(deviceId);
    if (group) return overviewGroupId.get(group) ?? "";
    return looseId.get(deviceId) ?? "";
  };
  for (const edge of options.model.edges) {
    addOverviewEdge(overviewEnd(edge.source), overviewEnd(edge.target));
  }

  files.push({
    path: options.overviewPath,
    role: "overview",
    title: fileTitle(options.overviewPath),
    nodes: overviewNodes.map((node) => node.label),
  });
  bodies.push({
    path: options.overviewPath,
    role: "overview",
    title: fileTitle(options.overviewPath),
    body: flowchart(options.direction, overviewNodes, overviewEdges, overviewClicks, options.overviewPath),
  });

  for (const name of groups) {
    const path = childPath.get(name) ?? "";
    const members = options.model.nodes.filter((node) => options.assignment.get(node.id) === name);
    const used = new Set<string>();
    const nodes = members.map((node) => ({ id: graphNodeId(firstLine(node.label), used), label: firstLine(node.label), device: node.id }));
    const idOf = new Map(nodes.map((node) => [node.device, node.id]));
    const edges: { source: string; target: string }[] = [];
    const clicks: { nodeId: string; target: string; title: string }[] = [];
    for (const node of members) {
      const id = idOf.get(node.id);
      if (id) addExistingLibraryClick(node, id, path, options.existing, clicks, links);
    }
    const stubs = new Map<string, string>();
    const ensureStub = (deviceId: string) => {
      const existing = stubs.get(deviceId);
      if (existing) return existing;
      const label = firstLine(byId.get(deviceId)?.label ?? deviceId);
      const id = graphNodeId(label, used);
      stubs.set(deviceId, id);
      nodes.push({ id, label, device: deviceId });
      const target = homeOf(deviceId);
      const title = `Open ${fileTitle(target)}`;
      clicks.push({ nodeId: id, target, title });
      links.push({ nodeId: id, nodeLabel: label, from: path, target, label: title });
      return id;
    };
    for (const edge of options.model.edges) {
      const leftIn = options.assignment.get(edge.source) === name;
      const rightIn = options.assignment.get(edge.target) === name;
      if (leftIn && rightIn) {
        const source = idOf.get(edge.source);
        const target = idOf.get(edge.target);
        if (source && target) edges.push({ source, target });
      } else if (leftIn) {
        const source = idOf.get(edge.source);
        if (source) edges.push({ source, target: ensureStub(edge.target) });
      } else if (rightIn) {
        const target = idOf.get(edge.target);
        if (target) edges.push({ source: ensureStub(edge.source), target });
      }
    }
    files.push({ path, role: "child", title: name, nodes: nodes.map((node) => node.label) });
    bodies.push({
      path,
      role: "child",
      title: name,
      body: flowchart(options.direction, nodes, edges, clicks, path),
    });
  }

  return { files, links, problems, bodies };
}

function flowchart(
  direction: FlowDirection,
  nodes: { id: string; label: string }[],
  edges: { source: string; target: string }[],
  clicks: { nodeId: string; target: string; title: string }[],
  from: string,
): string {
  const lines = [`flowchart ${direction}`];
  for (const node of nodes) lines.push(`  ${node.id}["${escapeLabel(node.label)}"]`);
  const seen = new Set<string>();
  for (const edge of edges) {
    const key = `${edge.source}\0${edge.target}`;
    if (seen.has(key) || edge.source === edge.target) continue;
    seen.add(key);
    lines.push(`  ${edge.source} --> ${edge.target}`);
  }
  for (const click of clicks) {
    if (click.target === from) continue;
    lines.push(`  ${diagramLinkLine(click.nodeId, click.target, click.title, from)}`);
  }
  return lines.join("\n");
}

function childFilePath(overviewPath: string, name: string): string {
  const slash = overviewPath.lastIndexOf("/");
  const folder = slash >= 0 ? overviewPath.slice(0, slash) : "";
  const file = `${fileStem(name)}.mmd`;
  return folder ? `${folder}/${file}` : file;
}

function fileStem(name: string): string {
  const cleaned = name
    .normalize("NFKC")
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 80);
  return cleaned || "Diagram";
}

function fileTitle(filePath: string): string {
  const base = filePath.split("/").pop() ?? filePath;
  return base.toLowerCase().endsWith(".mmd") ? base.slice(0, -4) : base;
}

function firstLine(label: string): string {
  return label.split("\n")[0]?.trim() || label;
}
