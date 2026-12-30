import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import type { ImpactReport, ImpactSubject } from "../../../server/src/impact.ts";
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
import { NO_RUNBOOKS } from "../lib/runbookPaths";
import { racksCountsByFolder } from "../lib/rackLibrary";
import { NO_RACKS } from "../lib/rackPaths";
import { ipPlanCountsByFolder } from "../lib/ipPlanLibrary";
import { siteCountsByFolder } from "../lib/siteLibrary";
import { NO_IPPLANS } from "../lib/ipPlanPaths";
import { NO_SITES } from "../lib/sitePaths";
import { NO_CIRCUIT_INVENTORIES } from "../lib/circuitPaths";
import { IMPACT_KIND_LABELS, impactHref } from "../lib/impactLinks";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, removeRecent, writeRecent } from "../lib/recent";

/** Wait this long after a key press before searching. */
const SEARCH_DELAY_MS = 200;

type Search = { query: string; subjects: ImpactSubject[]; more: number; error: string };
type Loaded = { key: string; report: ImpactReport | null; error: string };

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Pick a device, cable, fiber cable, or circuit, and list what the library records as depending on it. */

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
  const kind = params.get("kind") ?? "";
  const path = params.get("path") ?? "";
  const id = params.get("id") ?? "";
  const [text, setText] = useState("");
  const [search, setSearch] = useState<Search | null>(null);
  const [pass, setPass] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const chosen = kind && path && id ? `${kind}\n${path}\n${id}` : "";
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
    api.readImpact({ kind, path, id }).then(
      (report) => {
        if (!cancelled) setLoaded({ key, report, error: "" });
      },
      (err: unknown) => {
        if (!cancelled) setLoaded({ key, report: null, error: errorText(err, "Could not read the library.") });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, key, kind, path]);

  const reading = Boolean(key) && loaded?.key !== key;
  // Refresh keeps the last answer for this subject on screen. Another subject's answer is never shown.
  const shown = loaded && chosen && loaded.key.startsWith(`${chosen}\n`) ? loaded : null;
  const report = shown?.report ?? null;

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
            <p className="reference-meta">What the library records as depending on a device, a PDU, a cable, or a circuit.</p>
          </div>
          <HeaderActions className="header-actions" docs="impact" backToDashboard />
        </header>
        <div className="health-filters impact-search">
          <label className="health-search">
            Find a device, PDU, cable, or circuit
            <input
              type="search"
              value={text}
              autoFocus={!chosen}
              placeholder="A device or PDU name, Cable ID, fiber cable, or circuit ID"
              onChange={(event) => setText(event.target.value)}
            />
          </label>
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
                  <Link className="health-finding impact-match" to={impactHref(subject.kind, subject.path, subject.id)} onClick={() => setText("")}>
                    <span className="impact-kind">{IMPACT_KIND_LABELS[subject.kind]}</span>
                    <strong className="ipplan-mono">{subject.name}</strong>
                    <span className="ipplan-use-count">{[subject.detail, subject.document].filter(Boolean).join(" · ")}</span>
                  </Link>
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
                {report ? `${IMPACT_KIND_LABELS[report.subject.kind]} ${report.subject.name}` : reading ? "Reading the library…" : "Not found"}
              </h2>
              {report ? <p className="reference-meta">{[report.subject.detail, report.subject.document].filter(Boolean).join(" · ")}</p> : null}
            </div>
            <button type="button" className="btn" disabled={reading} onClick={() => setPass((value) => value + 1)}>
              {reading ? "Refreshing…" : "Refresh"}
            </button>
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
              {report.subject.kind === "pdu"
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
