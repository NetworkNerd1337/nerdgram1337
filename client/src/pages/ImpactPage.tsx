import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { MAX_IMPACT_ITEMS, type ImpactKind, type ImpactReport, type ImpactSubject } from "../../../server/src/impact.ts";
import { impactRunbook, impactSubjectText, impactTaken } from "../../../server/src/impactRunbook.ts";
import { HeaderActions } from "../components/HeaderActions";
import { ImpactReportView } from "../components/ImpactReportView";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { useWorkspace } from "../hooks/useWorkspace";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { NO_CABLE_MAPS } from "../lib/cablePaths";
import { cableCountsByFolder } from "../lib/cableLibrary";
import { circuitCountsByFolder } from "../lib/circuitLibrary";
import { runbookCountsByFolder } from "../lib/runbookLibrary";
import { NO_RUNBOOKS, RUNBOOK_NEW_HREF } from "../lib/runbookPaths";
import { racksCountsByFolder } from "../lib/rackLibrary";
import { NO_RACKS } from "../lib/rackPaths";
import { ipPlanCountsByFolder } from "../lib/ipPlanLibrary";
import { siteCountsByFolder } from "../lib/siteLibrary";
import { NO_IPPLANS } from "../lib/ipPlanPaths";
import { NO_SITES } from "../lib/sitePaths";
import { NO_CIRCUIT_INVENTORIES } from "../lib/circuitPaths";
import { impactItems, isImpactItem, type ImpactItem } from "../lib/impactItems";
import { IMPACT_KIND_LABELS, impactHref, impactItemsHref } from "../lib/impactLinks";
import { pageTitle } from "../lib/pageTitle";
import { parentPath } from "../lib/paths";
import { pruneRecent, readRecent, removeRecent, writeRecent } from "../lib/recent";
import type { RunbookNewState } from "./RunbookNewPage";

/** Wait this long after a key press before searching. */
const SEARCH_DELAY_MS = 200;

type Search = { query: string; subjects: ImpactSubject[]; more: number; error: string };
/** `taken` is when the report was read, for the runbook draft. */
type Loaded = { key: string; report: ImpactReport | null; error: string; taken: string };

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function itemKey(item: ImpactItem): string {
  return `${item.kind}\n${item.path}\n${item.id}`;
}

function Match({ subject }: { subject: ImpactSubject }) {
  return (
    <>
      <span className="impact-kind">{IMPACT_KIND_LABELS[subject.kind]}</span>
      <strong className="ipplan-mono">{subject.name}</strong>
      <span className="ipplan-use-count">{[subject.detail, subject.document].filter(Boolean).join(" · ")}</span>
    </>
  );
}

/** Pick devices, PDUs, cables, or circuits, and list what the library records as depending on them. */
export function ImpactPage() {
  usePageTitle(pageTitle("Impact view"));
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
  const [recentCleared, setRecentCleared] = useState(false);
  const [recentRevision, setRecentRevision] = useState(0);
  const [params] = useSearchParams();
  const items = useMemo(() => impactItems(params), [params]);
  const [adding, setAdding] = useState(false);
  /** Names for the chips, by item. The address holds row ids. */
  const [names, setNames] = useState<Record<string, string>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState("");
  const [search, setSearch] = useState<Search | null>(null);
  const [pass, setPass] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const chosen = items.map(itemKey).join("\n\n");
  const key = chosen ? `${chosen}\n${pass}` : "";
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: true,
    conflictOpen: false,
  });

  const recent = useMemo(() => {
    if (recentCleared) return [];
    const stored = readRecent(window.localStorage);
    // recentRevision only changes after one item is removed. It is never negative.
    if (loading || recentRevision < 0) return stored;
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
    return pruneRecent(stored, paths);
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks, loading, recentCleared, recentRevision, tree]);

  useEffect(() => {
    if (loading || recentCleared) return;
    writeRecent(window.localStorage, recent);
  }, [loading, recent, recentCleared]);

  const query = text.trim();
  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api.impactSubjects(query).then(
        (result) => {
          if (!cancelled) setSearch({ query, ...result, error: "" });
        },
        (err: unknown) => {
          if (!cancelled) setSearch({ query, subjects: [], more: 0, error: errorText(err, "Could not search the library.") });
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    api.readImpact(items).then(
      (report) => {
        if (cancelled) return;
        setLoaded({ key, report, error: "", taken: impactTaken(new Date()) });
        setNames((last) => {
          const next = { ...last };
          for (const item of items) next[itemKey(item)] = report.subjects.find((subject) => isImpactItem(item, subject))?.name ?? item.id;
          return next;
        });
      },
      (err: unknown) => {
        if (!cancelled) setLoaded({ key, report: null, error: errorText(err, "Could not read the library."), taken: "" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [items, key]);

  const reading = Boolean(key) && loaded?.key !== key;
  // Refresh keeps the last answer for this subject on screen. Another subject's answer is never shown.
  const shown = loaded && chosen && loaded.key.startsWith(`${chosen}\n`) ? loaded : null;
  const report = shown?.report ?? null;
  const several = items.length > 1;
  const full = items.length >= MAX_IMPACT_ITEMS;
  // With nothing chosen, or everything removed, a match starts a new report.
  const toAdd = adding && items.length > 0 && !full;

  const startAdding = () => {
    setAdding(true);
    searchRef.current?.focus();
  };
  const stopAdding = () => {
    setAdding(false);
    setText("");
    addRef.current?.focus();
  };
  const choose = (subject: ImpactSubject) => {
    setText("");
    setAdding(false);
    setNames((last) => ({ ...last, [itemKey(subject)]: subject.name }));
    addRef.current?.focus();
  };
  const remove = (item: ImpactItem) => {
    navigate(impactItemsHref(items.filter((other) => other !== item)));
    addRef.current?.focus();
  };
  const createRunbook = () => {
    if (!report || !shown) return;
    const state: RunbookNewState = { runbook: impactRunbook(report, shown.taken), folder: parentPath(report.subject.path), impactOf: impactSubjectText(report.subjects) };
    navigate(RUNBOOK_NEW_HREF, { state });
  };

  return (
    <WorkspaceShell
      sidebar={
        <Sidebar
          tree={tree}
          bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
          onBookmarks={(next) => void saveBookmarks(next)}
          knownPaths={new Set<string>()}
          recent={recent}
          onClearRecent={() => {
            writeRecent(window.localStorage, []);
            setRecentCleared(true);
          }}
          onRemoveRecent={(path) => {
            writeRecent(window.localStorage, removeRecent(readRecent(window.localStorage), path));
            setRecentRevision((value) => value + 1);
          }}
          cableMaps={cableMaps}
          attentionCount={attentionCount}
          currentFolder="__impact__"
          search=""
          onSearch={() => navigate("/")}
          onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => navigate("/")}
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
        />
      }
      width={sidebar}
      docs="impact"
    >
      <main className="health-page impact-page">
        <header className="health-head">
          <div>
            <h1>Impact view</h1>
            <p className="reference-meta">What the library records as depending on a device, a PDU, a cable, or a circuit, or on several at once.</p>
          </div>
          <HeaderActions className="header-actions" docs="impact" backToDashboard />
        </header>
        <div className="health-filters impact-search">
          <label className="health-search">
            {toAdd ? "Add a device, PDU, cable, or circuit" : "Find a device, PDU, cable, or circuit"}
            <input
              ref={searchRef}
              type="search"
              value={text}
              autoFocus={!chosen}
              placeholder="A device or PDU name, Cable ID, fiber cable, or circuit ID"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !toAdd) return;
                event.preventDefault();
                stopAdding();
              }}
            />
          </label>
          {toAdd ? (
            <button type="button" className="btn btn-ghost" onClick={stopAdding}>
              Stop adding
            </button>
          ) : null}
        </div>
        <div role="status" aria-live="polite">
          {query && search?.query === query && !search.error && search.subjects.length === 0 ? (
            <p className="cable-hint">Nothing in the rack elevations, cable maps, or circuit inventories matches.</p>
          ) : null}
        </div>
        {query && search?.error ? (
          <div className="error-banner" role="alert">
            {search.error}
          </div>
        ) : null}
        {query && search && search.subjects.length > 0 ? (
          <section className="runbook-group" aria-label="Matches">
            <ul className="impact-matches">
              {search.subjects.map((subject) => (
                <li key={`${subject.kind}:${subject.path}:${subject.id}`}>
                  {toAdd && items.some((item) => isImpactItem(item, subject)) ? (
                    <div className="impact-match">
                      <Match subject={subject} />
                      <span className="ipplan-use-count">Already chosen</span>
                    </div>
                  ) : (
                    <Link
                      className="health-finding impact-match"
                      to={toAdd ? impactItemsHref([...items, { kind: subject.kind, path: subject.path, id: subject.id }]) : impactHref(subject.kind, subject.path, subject.id)}
                      onClick={() => choose(subject)}
                    >
                      <Match subject={subject} />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {search.more > 0 ? <p className="cable-hint">{search.more} more match. Type more of the name.</p> : null}
          </section>
        ) : null}
        {!chosen && !query ? (
          <div className="empty-state">
            <p>
              Search above, or choose a row in a cable map, circuit inventory, or rack elevation&apos;s <strong>Devices</strong> or <strong>Power</strong> tab and choose{" "}
              <strong>Impact</strong>.
            </p>
          </div>
        ) : null}
        {chosen ? (
          <div className="impact-head">
            <div>
              <h2 className="impact-subject">
                {several ? `${items.length} items, as one outage` : report ? `${IMPACT_KIND_LABELS[report.subject.kind]} ${report.subject.name}` : reading ? "Reading the library…" : "Not found"}
              </h2>
              {report && !several ? <p className="reference-meta">{[report.subject.detail, report.subject.document].filter(Boolean).join(" · ")}</p> : null}
            </div>
            <div className="impact-actions">
              <button type="button" className="btn btn-ghost" disabled={reading} onClick={() => setPass((value) => value + 1)}>
                {reading ? "Refreshing…" : "Refresh"}
              </button>
              <button ref={addRef} type="button" className="btn btn-ghost" disabled={full} aria-describedby={full ? "impact-full" : undefined} onClick={startAdding}>
                Add another
              </button>
              <button type="button" className="btn btn-primary" disabled={!report || reading} onClick={createRunbook}>
                Create runbook
              </button>
            </div>
            {several ? (
              <ul className="impact-chips" aria-label="Chosen items">
                {items.map((item) => {
                  const name = names[itemKey(item)] ?? item.id;
                  const label = IMPACT_KIND_LABELS[item.kind as ImpactKind] ?? item.kind;
                  return (
                    <li key={itemKey(item)} className="impact-chip" title={item.path}>
                      <span className="impact-chip-kind">{label}</span>
                      <span className="impact-chip-name ipplan-mono">{name}</span>
                      <button type="button" className="impact-chip-remove" aria-label={`Remove ${label} ${name}`} onClick={() => remove(item)}>
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {full ? (
              <p id="impact-full" className="cable-hint">
                {MAX_IMPACT_ITEMS} items is the most one report takes.
              </p>
            ) : null}
          </div>
        ) : null}
        {shown?.error ? (
          <div className="error-banner" role="alert">
            {shown.error}
          </div>
        ) : null}
        {report ? (
          <>
            <p className="cable-hint impact-scope">
              {report.subjects.length > 1
                ? `If these ${report.subjects.length} items are out of service together, these are the recorded connections and power feeds they take with them.`
                : report.subject.kind === "pdu"
                ? `If ${report.subject.name} is out of service, these are the devices it feeds, and what goes with the ones that lose every recorded feed.`
                : `If ${report.subject.name} is out of service, these are the recorded connections it takes with it.`}{" "}
              Cabling is followed through patch
              panels, strands, and splices to the next device. Routing, spanning tree, and failover are not recorded, so check them yourself.
            </p>
            <ImpactReportView report={report} />
          </>
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
