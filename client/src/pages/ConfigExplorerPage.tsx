import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { ConfigPlanCheck } from "../components/ConfigPlanCheck";
import { ConfigPlanDialog } from "../components/ConfigPlanDialog";
import { ConfigMap, ConfigPresent, type ConfigMapHandle } from "../components/ConfigMap";
import { EditorDivider } from "../components/EditorDivider";
import { HeaderActions } from "../components/HeaderActions";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { useProgressTask } from "../hooks/useProgressTask";
import { useAppearance } from "../hooks/useAppearance";
import { useConfigSplit } from "../hooks/useConfigSplit";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { useWorkspace } from "../hooks/useWorkspace";
import { NO_CABLE_MAPS } from "../lib/cablePaths";
import { cableCountsByFolder } from "../lib/cableLibrary";
import { circuitCountsByFolder } from "../lib/circuitLibrary";
import { runbookCountsByFolder } from "../lib/runbookLibrary";
import { NO_RUNBOOKS } from "../lib/runbookPaths";
import { racksCountsByFolder } from "../lib/rackLibrary";
import { NO_RACKS } from "../lib/rackPaths";
import { ipPlanCountsByFolder } from "../lib/ipPlanLibrary";
import { siteCountsByFolder } from "../lib/siteLibrary";
import { NO_IPPLANS } from "../lib/ipPlanPaths";
import { NO_SITES } from "../lib/sitePaths";
import { NO_CIRCUIT_INVENTORIES } from "../lib/circuitPaths";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { offlineConfigHtml } from "../lib/configMapTheme";
import type { MapItem } from "../lib/markmapEngine";
import { startPresentation } from "../lib/presentationFullscreen";
import { buildConfigRefs, buildConfigRefsWork, refsToTree, refsToTreeWork, type RefDirection, type RefReport } from "../lib/configRefs";
import {
  configToMapTree,
  countConfigNodes,
  filterConfigTree,
  findConfigNode,
  parseConfig,
  parseConfigWork,
  type ConfigFormat,
  type ConfigNode,
  type ConfigParse,
} from "../lib/configTree";
import { CONFIG_SPLIT_STEP } from "../lib/configSplit";
import { SMALL_TEXT } from "../lib/longWork";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, removeRecent, writeRecent, type RecentEntry } from "../lib/recent";

const LEVELS = [1, 2, 3, 4, 5, 6];
/** From this size the work is long enough that the progress dialog opens at once. */
const LARGE_TEXT = 1_000_000;

/** References of a large configuration, found once and kept while it is shown. */
type LargeRefs = { report: RefReport; trees: Partial<Record<RefDirection, ConfigNode>> };

export function ConfigExplorerPage() {
  usePageTitle(pageTitle("Config explorer"));
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  const { tree, cableMaps: loadedMaps, circuitInventories: loadedInventories, runbooks: loadedRunbooks, rackElevations: loadedRacks, ipPlans: loadedIpPlans, sites: loadedSites, bookmarks, saveBookmarks, loading, revision } = useWorkspace();
  const { attentionCount } = useDiagramLintSummary(revision);
  const cableMaps = loadedMaps ?? NO_CABLE_MAPS;
  const cableCounts = useMemo(() => cableCountsByFolder(cableMaps), [cableMaps]);
  const circuitInventories = loadedInventories ?? NO_CIRCUIT_INVENTORIES;
  const runbooks = loadedRunbooks ?? NO_RUNBOOKS;
  const rackElevations = loadedRacks ?? NO_RACKS;
  const ipPlans = loadedIpPlans ?? NO_IPPLANS;
  const sites = loadedSites ?? NO_SITES;
  const circuitCounts = useMemo(() => circuitCountsByFolder(circuitInventories), [circuitInventories]);
  const runbookCounts = useMemo(() => runbookCountsByFolder(runbooks), [runbooks]);
  const rackCounts = useMemo(() => racksCountsByFolder(rackElevations), [rackElevations]);
  const ipPlanCounts = useMemo(() => ipPlanCountsByFolder(ipPlans), [ipPlans]);
  const siteCounts = useMemo(() => siteCountsByFolder(sites), [sites]);
  const { resolved } = useAppearance();
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent(localStorage));
  const [paste, setPaste] = useState("");
  const [error, setError] = useState("");
  const [root, setRoot] = useState<ConfigNode | null>(null);
  const [source, setSource] = useState("");
  const [format, setFormat] = useState<ConfigFormat | "">("");
  const [platform, setPlatform] = useState<ConfigFormat | "auto">("auto");
  const [view, setView] = useState<"structure" | "references" | "plan">("structure");
  const [planPath, setPlanPath] = useState("");
  const [choosingPlan, setChoosingPlan] = useState(false);
  const [direction, setDirection] = useState<RefDirection>("uses");
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState(2);
  const [selected, setSelected] = useState<string>("");
  const [notice, setNotice] = useState("");
  /** Present is open, with the branches the page map had closed when it opened. */
  const [presenting, setPresenting] = useState<{ folds: string[] } | null>(null);
  const [largeRefs, setLargeRefs] = useState<LargeRefs | null>(null);
  const runProgress = useProgressTask();
  const parsedWith = useRef(platform);
  const mapRef = useRef<ConfigMapHandle | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  // With one plan in the library, check against it until another is chosen.
  const checkedPlan = planPath || (ipPlans.length === 1 ? (ipPlans[0]?.path ?? "") : "");

  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  const knownPaths = useMemo(() => {
    const paths = new Set<string>();
    const walk = (nodes: typeof tree) => {
      for (const node of nodes) {
        if (node.type === "file") paths.add(node.path);
        if (node.children) walk(node.children);
      }
    };
    walk(tree);
    for (const map of cableMaps) paths.add(map.path);
    for (const inventory of circuitInventories) paths.add(inventory.path);
    for (const runbook of runbooks) paths.add(runbook.path);
    for (const elevation of rackElevations) paths.add(elevation.path);
    for (const plan of ipPlans) paths.add(plan.path);
    for (const site of sites) paths.add(site.path);
    return paths;
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks, tree]);

  useEffect(() => {
    if (loading) return;
    const pruned = pruneRecent(readRecent(localStorage), knownPaths);
    writeRecent(localStorage, pruned);
    const remember = () => setRecent(pruned);
    remember();
  }, [knownPaths, loading]);

  const isLarge = source.length > SMALL_TEXT;
  const smallReport = useMemo(
    () => (view === "references" && source && format && !isLarge ? buildConfigRefs(source, format) : null),
    [format, isLarge, source, view],
  );
  const smallRefRoot = useMemo(() => (smallReport ? refsToTree(smallReport, direction) : null), [direction, smallReport]);
  const report = isLarge ? (largeRefs?.report ?? null) : smallReport;
  const refRoot = isLarge ? (largeRefs?.trees[direction] ?? null) : smallRefRoot;
  const active = view === "references" ? refRoot : root;
  const shown = useMemo(() => (active && query.trim() ? filterConfigTree(active, query) : active), [active, query]);
  const mapTree = useMemo(() => (shown ? configToMapTree(shown) : null), [shown]);
  const selectedNode = active && selected ? findConfigNode(active, selected) : null;

  useEffect(() => {
    if (!active) return;
    const choose = () => setSelected(active.id);
    choose();
  }, [active, direction, source, view]);

  const showParsed = useCallback((parsed: ConfigParse, text: string, refs: LargeRefs | null) => {
    setLargeRefs(refs);
    if (!parsed.ok) {
      setRoot(null);
      setSource("");
      setFormat("");
      setSelected("");
      setError(parsed.error);
      return;
    }
    parsedWith.current = platform;
    setError("");
    setSource(text);
    setRoot(parsed.document.root);
    setFormat(parsed.document.format);
    setSelected(parsed.document.root.id);
    setLevel(countConfigNodes(parsed.document.root) > 400 ? 1 : 2);
    setNotice("");
  }, [platform]);

  /** Read `text` and show its map. An opened file also fills the paste box. Resolves false when the user cancels. */
  const applyText = useCallback(async (text: string, opened = false): Promise<boolean> => {
    const override = platform === "auto" ? undefined : platform;
    if (text.length <= SMALL_TEXT) {
      if (opened) setPaste(text);
      showParsed(parseConfig(text, override), text, null);
      return true;
    }
    const outcome = await runProgress(
      "Reading the configuration",
      async (progress) => {
        const parsed = await progress.work("Reading lines", parseConfigWork(text, override));
        let refs: LargeRefs | null = null;
        if (parsed.ok && view === "references") {
          const { format: found } = parsed.document;
          const nextReport = await progress.work("Finding references", buildConfigRefsWork(text, found));
          const nextTree = await progress.work("Arranging references", refsToTreeWork(nextReport, direction));
          refs = { report: nextReport, trees: { [direction]: nextTree } };
        }
        await progress.draw("Drawing the map", () => {
          if (opened) setPaste(text);
          showParsed(parsed, text, refs);
        });
      },
      { now: text.length > LARGE_TEXT },
    );
    return outcome.status !== "cancelled";
  }, [direction, platform, runProgress, showParsed, view]);

  // Parse again when the platform changes. Show map already parsed the text it set,
  // and parsing it twice built the map twice.
  useEffect(() => {
    if (!source || parsedWith.current === platform) return;
    const refresh = async () => {
      // The map still shows the old platform after a cancel, so the list does too.
      if (!(await applyText(source))) setPlatform(parsedWith.current);
    };
    void refresh();
    // Only a new platform reads the text again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform]);

  const showReferences = async (next: RefDirection) => {
    const show = () => {
      setDirection(next);
      setView("references");
    };
    if (!isLarge || !format || largeRefs?.trees[next]) return show();
    await runProgress(
      "Finding references",
      async (progress) => {
        const nextReport = largeRefs?.report ?? (await progress.work("Reading lines", buildConfigRefsWork(source, format)));
        const nextTree = await progress.work("Arranging references", refsToTreeWork(nextReport, next));
        await progress.draw("Drawing the map", () => {
          setLargeRefs({ report: nextReport, trees: { ...largeRefs?.trees, [next]: nextTree } });
          show();
        });
      },
      { now: source.length > LARGE_TEXT },
    );
  };

  return (
    <WorkspaceShell
      docs="config"
      width={sidebar}
      sidebar={
        <Sidebar
          tree={tree}
          bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
          onBookmarks={(next) => void saveBookmarks(next)}
          knownPaths={knownPaths}
          recent={recent}
          onClearRecent={() => {
            writeRecent(localStorage, []);
            setRecent([]);
          }}
          onRemoveRecent={(path) => {
            setRecent((current) => {
              const next = removeRecent(current, path);
              writeRecent(localStorage, next);
              return next;
            });
          }}
          cableMaps={cableMaps}
          attentionCount={attentionCount}
          currentFolder="__config__"
          cableCounts={cableCounts}
          circuitInventories={circuitInventories}
          circuitCounts={circuitCounts}
          runbooks={runbooks}
          rackElevations={rackElevations}
          runbookCounts={runbookCounts}
          rackCounts={rackCounts}
          ipPlans={ipPlans}
          sites={sites}
          ipPlanCounts={ipPlanCounts}
          siteCounts={siteCounts}
          search=""
          onSearch={() => navigate("/")}
          onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => navigate("/")}
        />
      }
    >
      <main className="config-page">
        <header className="config-head">
          <div>
            <h1>Config explorer</h1>
            <p className="reference-meta">A pasted configuration stays in this browser. It is not saved and it is not added to a diagram.</p>
          </div>
          <HeaderActions className="header-actions" docs="config" backToDashboard />
        </header>
        <div className="config-load">
          <label className="config-paste-label">
            Configuration
            <textarea
              className="config-paste"
              value={paste}
              onChange={(event) => setPaste(event.target.value)}
              placeholder="Paste a Cisco IOS, NX-OS, Arista EOS, or Junos configuration"
              spellCheck={false}
              aria-label="Configuration paste"
              ref={pasteRef}
            />
          </label>
          <div className="config-load-actions">
            <label>
              Platform
              <select
                aria-label="Configuration platform"
                value={platform}
                onChange={(event) => setPlatform(event.target.value as ConfigFormat | "auto")}
              >
                <option value="auto">Auto-detect</option>
                <option value="ios">Cisco IOS</option>
                <option value="nxos">Cisco NX-OS</option>
                <option value="eos">Arista EOS</option>
                <option value="junos">Junos</option>
                <option value="junos-set">Junos set</option>
              </select>
            </label>
            <button type="button" className="btn btn-primary" onClick={() => void applyText(paste)}>
              Show map
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
              Open file
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.cfg,.conf,.log,text/plain"
              hidden
              aria-label="Open a configuration file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void file.text().then((text) => applyText(text, true));
              }}
            />
          </div>
        </div>
        {error ? <p className="error-banner" role="alert">{error}</p> : null}
        {active ? (
          <>
            <div className="config-toolbar" role="toolbar" aria-label="Map controls">
              <span className="config-format">{formatLabel(format)}</span>
              <div className="config-view" role="group" aria-label="Explorer view">
                <button type="button" className={`btn ${view === "structure" ? "btn-primary" : "btn-ghost"}`} aria-pressed={view === "structure"} onClick={() => setView("structure")}>Structure</button>
                <button type="button" className={`btn ${view === "references" ? "btn-primary" : "btn-ghost"}`} aria-pressed={view === "references"} onClick={() => void showReferences(direction)}>References</button>
                <button
                  type="button"
                  className={`btn ${view === "plan" ? "btn-primary" : "btn-ghost"}`}
                  aria-pressed={view === "plan"}
                  onClick={() => {
                    setView("plan");
                    if (!checkedPlan) setChoosingPlan(true);
                  }}
                >
                  Check against IP plan
                </button>
              </div>
              {view === "references" ? (
                <div className="config-view" role="group" aria-label="Reference direction">
                  <button type="button" className={`btn ${direction === "uses" ? "btn-primary" : "btn-ghost"}`} aria-pressed={direction === "uses"} onClick={() => void showReferences("uses")}>Uses</button>
                  <button type="button" className={`btn ${direction === "usedBy" ? "btn-primary" : "btn-ghost"}`} aria-pressed={direction === "usedBy"} onClick={() => void showReferences("usedBy")}>Used by</button>
                </div>
              ) : null}
              {view === "plan" ? null : (
              <>
              <button type="button" className="btn btn-ghost" onClick={() => setLevel(6)}>Expand all</button>
              <button type="button" className="btn btn-ghost" onClick={() => setLevel(1)}>Collapse all</button>
              <label>
                Level
                <select aria-label="Expand to level" value={level} onChange={(event) => setLevel(Number(event.target.value))}>
                  {LEVELS.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-ghost" onClick={() => mapRef.current?.fit()}>Fit</button>
              <button type="button" className="btn btn-ghost" onClick={() => mapRef.current?.zoom(1.2)}>Zoom in</button>
              <button type="button" className="btn btn-ghost" onClick={() => mapRef.current?.zoom(0.8)}>Zoom out</button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!mapTree}
                onClick={() => {
                  const folds = mapRef.current?.foldedIds() ?? [];
                  startPresentation(() => setPresenting({ folds }));
                }}
              >
                Present
              </button>
              <label className="config-search">
                Search
                <input aria-label="Search configuration" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a branch" />
              </label>
              <button type="button" className="btn btn-ghost" onClick={() => exportMap("svg", active.label)}>Export SVG</button>
              <button type="button" className="btn btn-ghost" onClick={() => exportMap("html", active.label)}>Export HTML</button>
              </>
              )}
            </div>
            {view === "references" && report ? <RefSummary report={report} /> : null}
            {view === "plan" && format ? (
              <ConfigPlanCheck
                source={source}
                format={format}
                planPath={checkedPlan}
                onChoosePlan={() => setChoosingPlan(true)}
                onShowLine={showLine}
                notice={notice}
              />
            ) : mapTree ? (
            <ConfigStage
              tree={mapTree}
              expandLevel={query.trim() ? 6 : level}
              themeKey={resolved}
              onSelect={setSelected}
              handleRef={mapRef}
              selectedNode={selectedNode}
              notice={notice}
            />
            ) : <p role="status">No matching branch.</p>}
          </>
        ) : null}
        {presenting && mapTree && view !== "plan" ? (
          <ConfigPresent
            tree={mapTree}
            title={active?.label.split("\n")[0] || "Configuration"}
            expandLevel={query.trim() ? 6 : level}
            foldedIds={presenting.folds}
            themeKey={resolved}
            onSelect={setSelected}
            onExit={() => setPresenting(null)}
          />
        ) : null}
        {choosingPlan ? (
          <ConfigPlanDialog
            current={checkedPlan}
            onClose={() => setChoosingPlan(false)}
            onChoose={(path) => {
              setPlanPath(path);
              setChoosingPlan(false);
            }}
          />
        ) : null}
      </main>
    </WorkspaceShell>
  );

  /** Select a line of the configuration in the paste box, the text the check read. */
  function showLine(line: number) {
    const box = pasteRef.current;
    if (!box) return;
    if (paste !== source) {
      setNotice("The paste changed after the check read it. Choose Show map to check the new text, then choose the line again.");
      return;
    }
    setNotice("");
    const lines = box.value.split("\n");
    const start = lines.slice(0, line - 1).reduce((total, text) => total + text.length + 1, 0);
    const end = start + (lines[line - 1]?.length ?? 0);
    box.focus();
    box.setSelectionRange(start, end);
    const lineHeight = Number.parseFloat(getComputedStyle(box).lineHeight) || 18;
    box.scrollTop = Math.max(0, (line - 1) * lineHeight - box.clientHeight / 2);
    box.scrollIntoView({ block: "nearest" });
  }

  function exportMap(kind: "svg" | "html", title: string) {
    const markup = mapRef.current?.svg() ?? "";
    if (!markup) {
      setNotice("Show a map before exporting.");
      return;
    }
    if (kind === "svg") {
      download(`config-explorer.svg`, markup, "image/svg+xml");
      return;
    }
    const html = offlineConfigHtml(markup, title);
    if (/<script[^>]+src=/i.test(html)) {
      setNotice("The HTML export was not saved because it referenced an outside script.");
      return;
    }
    download("config-explorer.html", html, "text/html");
  }
}

function ConfigStage({
  tree,
  expandLevel,
  themeKey,
  onSelect,
  handleRef,
  selectedNode,
  notice,
}: {
  tree: MapItem;
  expandLevel: number;
  themeKey: string;
  onSelect: (id: string) => void;
  handleRef: { current: ConfigMapHandle | null };
  selectedNode: ConfigNode | null;
  notice: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const split = useConfigSplit(stageRef, true);
  return (
    <div
      ref={stageRef}
      className={`config-stage${split.stacked ? " is-stacked" : ""}`}
      style={{ "--config-map-width": `${Math.round(split.width)}px` } as CSSProperties}
    >
      <ConfigMap
        tree={tree}
        expandLevel={expandLevel}
        themeKey={themeKey}
        onSelect={onSelect}
        handleRef={handleRef}
      />
      <EditorDivider
        className="config-split"
        label="Resize map and configuration"
        value={split.width}
        min={split.bounds.min}
        max={split.bounds.max}
        step={CONFIG_SPLIT_STEP}
        valueText={`${Math.round(split.width)} pixels`}
        onChange={split.onChange}
        onReset={split.onReset}
        onHome={split.onReset}
        onPointerDown={split.onPointerDown}
        onPointerMove={split.onPointerMove}
        onPointerUp={split.onPointerUp}
      />
      <aside className="config-detail" aria-label="Configuration lines">
        <h2>{selectedNode ? selectedNode.label.split("\n")[0] : "Lines"}</h2>
        {selectedNode?.masked ? <p className="config-secret">Secret hidden</p> : null}
        {selectedNode ? <pre>{selectedNode.lines.join("\n")}</pre> : <p>Click a node to see its lines.</p>}
        {notice ? <p role="status">{notice}</p> : null}
      </aside>
    </div>
  );
}

function RefSummary({ report }: { report: RefReport }) {
  if (report.missing.length === 0 && report.orphans.length === 0) {
    return <p role="status">No missing or orphaned policy objects.</p>;
  }
  return (
    <ul className="config-ref-summary" aria-label="Missing and orphaned objects">
      {report.missing.map((obj) => (
        <li key={obj.key}>{`Missing: ${obj.kind} ${obj.name}`}</li>
      ))}
      {report.orphans.map((obj) => (
        <li key={obj.key}>{`Orphaned: ${obj.kind} ${obj.name}`}</li>
      ))}
    </ul>
  );
}

function formatLabel(format: string): string {
  if (format === "eos") return "Arista EOS";
  if (format === "nxos") return "Cisco NX-OS";
  if (format === "junos") return "Junos";
  if (format === "junos-set") return "Junos set";
  if (format === "ios") return "Cisco IOS";
  return format;
}

function download(name: string, body: string, type: string) {
  const blob = new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
