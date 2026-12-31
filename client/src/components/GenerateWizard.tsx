import { useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode } from "react";
import { planDiagramSplit } from "../../../server/src/diagramSplit.ts";
import { DocsLink } from "./DocsLink";
import { SplitPlanDialog } from "./SplitPlanDialog";
import { SPLIT_SAMPLE_CSV, SPLIT_SAMPLE_NAME } from "../lib/splitSample";
import { largeImportAdvice } from "../lib/largeImport";
import { builtinSourceNotice, translatorSourceNotice, type SourceNotice } from "../lib/sourceNotice";
import type { FlowDirection, NetworkView } from "../../../server/src/diagramData.ts";
import {
  canCreate,
  canInspect,
  diagramFilePath,
  edgeFields,
  mermaidPreviewScrollLines,
  fieldsFor,
  isNeighborSource,
  isArpMacSource,
  isRouteSource,
  isNetworkSource,
  issueListTitle,
  listedIssueText,
  noticeStorageKey,
  showEdgeFields,
  type MapperWarning,
  type TranslatorChoice,
  type WizardAction,
  type WizardGroupBy,
  type WizardState,
  type WizardStep,
} from "../lib/generateWizard";
import { sourceUploadExtensions, uploadFileChoice } from "../lib/uploadTypes";

const DIRECTIONS: { value: FlowDirection; label: string }[] = [
  { value: "LR", label: "Left to right" },
  { value: "TD", label: "Top to bottom" },
  { value: "RL", label: "Right to left" },
  { value: "BT", label: "Bottom to top" },
];

type GenerateWizardProps = {
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  busy: boolean;
  translators?: readonly TranslatorChoice[];
  folderControl?: ReactNode;
  styleControl?: ReactNode;
  /** Resolves null when the user cancels. */
  onConvert?: (id: string, text: string) => Promise<{ documentText: string; mapperWarnings: MapperWarning[] } | null>;
  onInspect: (step: "map" | "preview", patch?: { documentText: string; mapperWarnings: MapperWarning[] }) => void;
  libraryPaths?: readonly string[];
  onCreate: (split?: { acceptProposal: boolean; childName: string }) => void;
};

const STEP_ORDER: WizardStep[] = ["input", "map", "preview"];

export function GenerateStepProgress({
  step,
  middle,
  onFinished,
}: {
  step: WizardStep;
  middle: "Options" | "Columns";
  onFinished: (step: WizardStep) => void;
}) {
  const labels: Record<WizardStep, string> = { input: "Data", map: middle, preview: "Preview" };
  const current = STEP_ORDER.indexOf(step);
  return (
    <div className="generate-steps" role="list" aria-label="Steps">
      <span className="generate-steps-mark" aria-hidden="true">[</span>
      {STEP_ORDER.map((id, index) => {
        const state = index === current ? "current" : index < current ? "done" : "upcoming";
        const label = labels[id];
        return (
          <span key={id} className="generate-steps-item" role="listitem">
            {index > 0 ? <span className="generate-steps-sep" aria-hidden="true">&gt;&gt;</span> : null}
            {state === "done" ? (
              <button type="button" className="generate-step is-done" onClick={() => onFinished(id)}>
                <span className="generate-step-check" aria-hidden="true">✓</span>
                {label}
              </button>
            ) : (
              <span className={`generate-step is-${state}`} aria-current={state === "current" ? "step" : undefined}>
                {label}
              </span>
            )}
          </span>
        );
      })}
      <span className="generate-steps-mark" aria-hidden="true">]</span>
    </div>
  );
}

export function GenerateWizard({
  state,
  dispatch,
  busy,
  translators = [],
  folderControl,
  styleControl,
  onConvert,
  onInspect,
  libraryPaths = [],
  onCreate,
}: GenerateWizardProps) {
  const fields = fieldsFor(state);
  const neighbor = isNeighborSource(state);
  const route = isRouteSource(state);
  const layer2 = isArpMacSource(state);
  const network = isNetworkSource(state);
  const translator = translators.find((item) => item.id === state.translatorId) ?? null;
  const upload = uploadFileChoice(sourceUploadExtensions(state.format, state.translatorId, translators));
  const [converting, setConverting] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [childName, setChildName] = useState("");
  const [acceptProposal, setAcceptProposal] = useState(false);
  const splitPlan = useMemo(() => {
    if (!state.model || state.step !== "preview") return null;
    return planDiagramSplit(state.model, {
      overviewPath: diagramFilePath(state),
      existingPaths: libraryPaths,
      acceptProposal,
      childName: childName || undefined,
      direction: state.direction,
    }).plan;
  }, [acceptProposal, childName, libraryPaths, state]);

  const continueFromData = () => {
    void (async () => {
      let patch: { documentText: string; mapperWarnings: MapperWarning[] } | undefined;
      if (translator && !state.documentText) {
        if (!onConvert) {
          dispatch({ type: "fatal", message: "Could not convert that export." });
          return;
        }
        setConverting(true);
        try {
          const converted = await onConvert(translator.id, state.text);
          if (!converted) return;
          dispatch({ type: "translatorResult", documentText: converted.documentText, mapperWarnings: converted.mapperWarnings });
          patch = converted;
        } catch (err) {
          dispatch({ type: "fatal", message: err instanceof Error ? err.message : "Could not convert that export." });
          return;
        } finally {
          setConverting(false);
        }
      } else if (translator && state.documentText) {
        patch = { documentText: state.documentText, mapperWarnings: state.mapperWarnings };
      }
      onInspect("map", patch);
    })();
  };
  return (
    <div className="generate-wizard">
      <GenerateStepProgress
        step={state.step}
        middle={neighbor || route || layer2 || network ? "Options" : "Columns"}
        onFinished={(step) => dispatch({ type: "go", step })}
      />

      {state.fatal ? <DismissibleBanner message={state.fatal} /> : null}
      <IssueList title={issueListTitle(state.translatorId ? "network" : state.format, state.detectedFormat)} issues={state.errors} />
      {state.step !== "input" ? <IssueList title="Warnings" issues={state.warnings} /> : null}

      {state.step === "input" ? (
        <div className="generate-panel">
          <label htmlFor="generate-format">Source</label>
          <select
            id="generate-format"
            value={state.translatorId ? `translator:${state.translatorId}` : state.format}
            onChange={(event) => {
              const value = event.target.value;
              if (value.startsWith("translator:")) dispatch({ type: "translator", id: value.slice("translator:".length) });
              else dispatch({ type: "format", format: value as WizardState["format"] });
            }}
          >
            <option value="auto">Auto-detect</option>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
            <option value="network">Network data (JSON)</option>
            <option value="cdp">Cisco CDP</option>
            <option value="lldp">LLDP neighbors</option>
            <option value="route">Routing (L3)</option>
            <option value="arpmac">ARP and MAC tables (L2)</option>
            {translators.map((item) => (
              <option key={item.id} value={`translator:${item.id}`}>
                {item.name}
              </option>
            ))}
          </select>
          {!translator && state.format === "auto" ? (
            <p className="generate-hint">CSV, JSON, network JSON, Cisco CDP, LLDP neighbors, a routing table, an OSPF database, BGP-LS, or ARP and MAC tables.</p>
          ) : null}
          <DataNotice notice={translator ? translatorSourceNotice(translator.id, translator.name) : builtinSourceNotice(state.format)} />
          {translator ? <p className="generate-hint">{translator.formatHint}</p> : null}
          <label htmlFor="generate-data">{translator ? translator.name : dataLabel(state.format)}</label>
          <textarea
            id="generate-data"
            value={state.text}
            onChange={(event) => dispatch({ type: "text", text: event.target.value })}
            spellCheck={false}
            rows={12}
            placeholder={translator ? translator.placeholder : dataPlaceholder(state.format)}
          />
          <label className="generate-file" htmlFor="generate-upload">
            <span id="generate-upload-types">{upload.label}</span>
            <input
              id="generate-upload"
              type="file"
              accept={upload.accept}
              aria-label="Upload data file"
              aria-describedby="generate-upload-types"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void file.text().then((text) => dispatch({ type: "text", text, fileName: file.name }));
              }}
            />
            {state.format === "route" ? (
              <span className="generate-hint">Upload a .route file, or paste show ip route, an OSPF database, or BGP-LS.</span>
            ) : null}
            {state.format === "arpmac" ? (
              <span className="generate-hint">Upload a .arpmac file, or paste show ip arp and show mac address-table.</span>
            ) : null}
          </label>
          <button type="button" className="btn btn-ghost split-sample" onClick={downloadSplitSample}>
            Download split sample
          </button>
          <p className="generate-hint">
            An optional diagram column names the child diagram for that device. The same name is one file. Without that column, a device with 50 or more neighbors only proposes a split.
          </p>
          {state.format === "route" ? (
            <p className="generate-hint">
              Layer 3. Prompts such as core-rtr#show ip route name each device. A paste that also includes ARP or a MAC table still works, and the preview says so.
            </p>
          ) : null}
          {state.format === "arpmac" ? (
            <p className="generate-hint">
              Layer 2. A MAC address table places hosts on switchports. A port with many MACs is an uplink. ARP alone does not draw links.
            </p>
          ) : null}
          {translator ? <NetworkOptions state={state} dispatch={dispatch} /> : null}
          {!translator && (state.format === "cdp" || state.format === "lldp" || state.format === "network" || state.format === "route" || state.format === "arpmac") ? (
            <label htmlFor="generate-local-device">
              Local device name
              <input
                id="generate-local-device"
                value={state.localDevice}
                onChange={(event) => dispatch({ type: "localDevice", localDevice: event.target.value })}
                placeholder={
                  state.format === "network"
                    ? "Used when embedded CDP or LLDP has no hostname prompt"
                    : "Used when the output has no hostname prompt"
                }
              />
            </label>
          ) : null}
          {!translator && state.format === "network" ? <NetworkOptions state={state} dispatch={dispatch} /> : null}
          {state.format === "arpmac" ? <RouteHostOptions state={state} dispatch={dispatch} /> : null}
          {translator || state.format === "cdp" || state.format === "lldp" || state.format === "network" || state.format === "route" || state.format === "arpmac" ? null : (
            <>
              <label htmlFor="generate-edges">Edges file, if the first file is only nodes</label>
              <textarea
                id="generate-edges"
                value={state.edgesText}
                onChange={(event) => dispatch({ type: "edges", text: event.target.value })}
                spellCheck={false}
                rows={5}
                placeholder="source,target,label"
              />
            </>
          )}
          <div className="generate-actions">
            <button type="button" className="btn btn-primary" disabled={!canInspect(state) || busy || converting} onClick={continueFromData}>
              {busy || converting ? "Reading…" : "Continue"}
            </button>
          </div>
        </div>
      ) : null}

      {state.step === "map" ? (
        <div className="generate-panel">
          {route || layer2 ? (
            <>
              <label htmlFor="generate-route-device">
                Local device name
                <input
                  id="generate-route-device"
                  value={state.localDevice}
                  onChange={(event) => dispatch({ type: "localDevice", localDevice: event.target.value })}
                  placeholder="Used when the paste has no hostname prompt"
                />
              </label>
              {layer2 ? <RouteHostOptions state={state} dispatch={dispatch} /> : (
                <p className="generate-hint">Hosts from an ARP and MAC table in this paste are placed on switchports. Counts are on ARP and MAC tables (L2).</p>
              )}
            </>
          ) : neighbor ? (
            <>
              <label htmlFor="generate-local-device">
                Local device name
                <input
                  id="generate-local-device"
                  value={state.localDevice}
                  onChange={(event) => dispatch({ type: "localDevice", localDevice: event.target.value })}
                  placeholder="Used when the output has no hostname prompt"
                />
              </label>
              <label htmlFor="generate-group-by">Group by</label>
              <select
                id="generate-group-by"
                value={state.groupBy}
                disabled={!state.grouping}
                onChange={(event) => dispatch({ type: "groupBy", groupBy: event.target.value as WizardGroupBy })}
              >
                <option value="platform">Platform</option>
                <option value="capability">Capability</option>
              </select>
              <label className="generate-check" htmlFor="generate-lens-tags">
                <input
                  id="generate-lens-tags"
                  type="checkbox"
                  checked={state.lensTags}
                  onChange={(event) => dispatch({ type: "lensTags", lensTags: event.target.checked })}
                />
                Tag for lenses
              </label>
              <p className="generate-hint">
                Tags every device and link l1, and adds l2 for switches and l3 for routers and firewalls, from the reported capabilities. Turns layers on, so the Physical, Switching, and Routing lenses work. Refresh writes the tags again.
              </p>
            </>
          ) : network ? (
            <NetworkOptions state={state} dispatch={dispatch} />
          ) : (
            <>
          <label htmlFor="generate-shape">Data shape</label>
          <select
            id="generate-shape"
            value={state.shape}
            onChange={(event) => dispatch({ type: "shape", shape: event.target.value as WizardState["shape"] })}
          >
            <option value="auto">Detected ({state.detectedShape || "unknown"})</option>
            <option value="links">Links table</option>
            <option value="nodes">Nodes</option>
            <option value="graph">Nodes and edges</option>
            <option value="edges">Edges</option>
          </select>
          <div className="generate-map">
            {fields.map((field) => (
              <label key={field.field} htmlFor={`map-${field.field}`}>
                {field.label}
                {field.required ? " (required)" : ""}
                <select
                  id={`map-${field.field}`}
                  value={state.mapping[field.field] ?? ""}
                  onChange={(event) => dispatch({ type: "mapping", field: field.field, column: event.target.value })}
                >
                  <option value="">Ignore</option>
                  {state.headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {!neighbor && showEdgeFields(state) ? (
            <div className="generate-map">
              {edgeFields().map((field) => (
                <label key={field.field} htmlFor={`edge-${field.field}`}>
                  Edge {field.label.toLowerCase()}
                  {field.required ? " (required)" : ""}
                  <select
                    id={`edge-${field.field}`}
                    value={state.edgesMapping[field.field] ?? ""}
                    onChange={(event) =>
                      dispatch({ type: "edgesMapping", field: field.field, column: event.target.value })
                    }
                  >
                    <option value="">Ignore</option>
                    {state.edgesHeaders.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          ) : null}
            </>
          )}
          <label htmlFor="generate-direction">Direction</label>
          <select
            id="generate-direction"
            value={state.direction === "TB" ? "TD" : state.direction}
            onChange={(event) => dispatch({ type: "direction", direction: event.target.value as FlowDirection })}
          >
            {DIRECTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <label className="generate-check" htmlFor="generate-grouping">
            <input
              id="generate-grouping"
              type="checkbox"
              checked={state.grouping}
              onChange={(event) => dispatch({ type: "grouping", grouping: event.target.checked })}
            />
            {neighbor || network ? "Group devices" : "Groups become subgraphs"}
          </label>
          <div className="generate-actions">
            <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "back" })}>
              Back
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onInspect("preview")}>
              {busy ? "Building…" : "Preview"}
            </button>
          </div>
        </div>
      ) : null}

      {state.step === "preview" ? (
        <div className="generate-panel">
          <div className="paste-fields">
            <div>
              <label htmlFor="generate-name">File name</label>
              <div className="file-name-row">
                <input
                  id="generate-name"
                  value={state.diagramName}
                  placeholder="Campus core"
                  aria-required="true"
                  onChange={(event) => dispatch({ type: "meta", diagramName: event.target.value })}
                />
                <span className="file-name-suffix" aria-hidden="true">.mmd</span>
              </div>
              {state.diagramName.trim() ? null : (
                <p className="file-name-hint">Enter a file name. A diagram is not created until this is filled in.</p>
              )}
            </div>
            <div>
              <label htmlFor="generate-title">Title</label>
              <input
                id="generate-title"
                value={state.title}
                onChange={(event) => dispatch({ type: "meta", title: event.target.value })}
              />
            </div>
            <div>
              <span className="paste-label" id="generate-folder-label">
                Folder
              </span>
              {folderControl ?? (
                <input
                  aria-labelledby="generate-folder-label"
                  value={state.folder}
                  onChange={(event) => dispatch({ type: "meta", folder: event.target.value })}
                />
              )}
            </div>
          </div>
          {styleControl}
          <p className="generate-counts">
            {state.counts.nodes} {state.counts.nodes === 1 ? "node" : "nodes"}, {state.counts.edges} {state.counts.edges === 1 ? "edge" : "edges"}
            {state.counts.groups > 0 ? `, ${state.counts.groups} ${state.counts.groups === 1 ? "group" : "groups"}` : ""}
          </p>
          <LargeImportChoice state={state} dispatch={dispatch} />
          {splitPlan && splitPlan.mode !== "none" ? (
            <p className="generate-hint">
              {splitPlan.note} Create diagram shows the files, the links, and any problem with the exact fix. Nothing is written until you confirm.
            </p>
          ) : null}
          <label htmlFor="generate-preview">Mermaid preview</label>
          <MermaidPreview value={state.mermaid} />
          <div className="generate-actions">
            <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "back" })}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canCreate(state) || busy}
              onClick={() => {
                if (splitPlan && splitPlan.mode !== "none") {
                  if (!childName && splitPlan.childName) setChildName(splitPlan.childName);
                  setSplitOpen(true);
                  return;
                }
                onCreate();
              }}
            >
              {busy ? "Creating…" : "Create diagram"}
            </button>
          </div>
        </div>
      ) : null}
      {splitOpen && splitPlan && splitPlan.mode !== "none" ? (
        <SplitPlanDialog
          plan={splitPlan}
          childName={childName || splitPlan.childName}
          acceptProposal={acceptProposal || splitPlan.mode === "data"}
          busy={busy}
          onChildName={setChildName}
          onAcceptProposal={setAcceptProposal}
          onClose={() => setSplitOpen(false)}
          onKeepOne={() => {
            setSplitOpen(false);
            onCreate();
          }}
          onConfirm={() => {
            setSplitOpen(false);
            onCreate({
              acceptProposal: acceptProposal || splitPlan.mode === "data",
              childName: childName || splitPlan.childName,
            });
          }}
        />
      ) : null}
    </div>
  );
}

function downloadSplitSample(): void {
  const blob = new Blob([SPLIT_SAMPLE_CSV], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = SPLIT_SAMPLE_NAME;
  link.click();
  URL.revokeObjectURL(url);
}

function previewScrollTop(node: HTMLElement, value: string): number {
  const lines = mermaidPreviewScrollLines(value);
  if (lines <= 0 || node.scrollHeight <= node.clientHeight) return 0;
  const total = Math.max(value.split("\n").length, 1);
  const line = (node.scrollHeight - node.clientHeight) / Math.max(total - 1, 1);
  return lines * line;
}

function MermaidPreview({ value }: { value: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const pin = () => {
      node.scrollTop = previewScrollTop(node, value);
      node.scrollLeft = 0;
    };
    pin();
    const frame = requestAnimationFrame(pin);
    const timer = window.setTimeout(pin, 50);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [value]);
  return (
    <pre ref={ref} id="generate-preview" tabIndex={0}>
      {value}
    </pre>
  );
}

function LargeImportChoice({ state, dispatch }: { state: WizardState; dispatch: Dispatch<WizardAction> }) {
  const advice = largeImportAdvice(state.mermaid, state.counts.nodes);
  if (!advice) return null;
  return (
    <fieldset className="generate-large">
      <legend>Large diagram</legend>
      <p>{advice.message}</p>
      {advice.hubLayout && (
        <>
          <label className="generate-choice">
            <input
              type="radio"
              name="hub-layout"
              checked={state.hubLayout === ""}
              onChange={() => dispatch({ type: "hubLayout", hubLayout: "" })}
            />
            Default rank
          </label>
          <label className="generate-choice">
            <input
              type="radio"
              name="hub-layout"
              checked={state.hubLayout === "compact"}
              onChange={() => dispatch({ type: "hubLayout", hubLayout: "compact" })}
            />
            Compact hub layout
          </label>
          <label className="generate-choice">
            <input
              type="radio"
              name="hub-layout"
              checked={state.hubLayout === "radial"}
              onChange={() => dispatch({ type: "hubLayout", hubLayout: "radial" })}
            />
            Radial hub layout
          </label>
        </>
      )}
    </fieldset>
  );
}

function NetworkOptions({ state, dispatch }: { state: WizardState; dispatch: Dispatch<WizardAction> }) {
  const layer3 = state.view === "l3";
  const layered = state.view === "layered";
  return (
    <>
      <label htmlFor="generate-view">View</label>
      <select
        id="generate-view"
        value={state.view}
        onChange={(event) => {
          const view = event.target.value as NetworkView;
          dispatch({ type: "view", view });
          if (view === "layered") {
            dispatch({ type: "groupBy", groupBy: "" });
            dispatch({ type: "vlan", vlan: "" });
          }
        }}
      >
        <option value="l3">Layer 3 (subnets)</option>
        <option value="l2">Layer 2 (VLANs and trunks)</option>
        <option value="layered">Layered (L2 and L3)</option>
      </select>
      <label className="generate-check" htmlFor="generate-include-down">
        <input
          id="generate-include-down"
          type="checkbox"
          checked={state.includeDown}
          onChange={(event) => dispatch({ type: "includeDown", includeDown: event.target.checked })}
        />
        Include shutdown or down interfaces
      </label>
      <label htmlFor="generate-network-group">Group by</label>
      <select
        id="generate-network-group"
        value={layered ? "" : state.groupBy}
        disabled={!state.grouping || layered}
        onChange={(event) => dispatch({ type: "groupBy", groupBy: event.target.value as WizardGroupBy })}
      >
        <option value="">None</option>
        {layer3 ? <option value="vrf">VRF</option> : null}
        {layer3 ? null : <option value="site">Site</option>}
        {layer3 ? null : <option value="role">Role</option>}
        {layer3 ? null : <option value="platform">Platform</option>}
      </select>
      {layer3 || layered ? null : (
        <label htmlFor="generate-vlan">
          VLAN filter
          <input
            id="generate-vlan"
            inputMode="numeric"
            value={state.vlan}
            placeholder="All VLANs"
            onChange={(event) => dispatch({ type: "vlan", vlan: event.target.value })}
          />
        </label>
      )}
    </>
  );
}

function readDismissed(id: string): boolean {
  try {
    return localStorage.getItem(noticeStorageKey(id)) === "1";
  } catch {
    return false;
  }
}

function DataNotice({ notice }: { notice: SourceNotice }) {
  const [dismissedId, setDismissedId] = useState("");
  if (readDismissed(notice.id) || dismissedId === notice.id) return null;
  return (
    <aside className="data-notice" role="note">
      <button
        type="button"
        className="banner-dismiss"
        aria-label="Dismiss message"
        onClick={() => setDismissedId(notice.id)}
      >
        ×
      </button>
      <div className="data-notice-title">
        <svg className="data-notice-icon" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 9.2v5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="10" cy="6.2" r="0.9" fill="currentColor" />
        </svg>
        <strong>Your diagram reflects your data</strong>
      </div>
      <p>{notice.body}</p>
      <div className="data-notice-actions">
        <DocsLink href={notice.href}>{notice.tipsLabel}</DocsLink>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            try {
              localStorage.setItem(noticeStorageKey(notice.id), "1");
            } catch {
              // Dismissal still applies for this view when storage is blocked.
            }
            setDismissedId(notice.id);
          }}
        >
          Don't show again
        </button>
      </div>
    </aside>
  );
}

function RouteHostOptions({ state, dispatch }: { state: WizardState; dispatch: Dispatch<WizardAction> }) {
  return (
    <label htmlFor="generate-hosts">
      Hosts
      <select
        id="generate-hosts"
        value={state.hosts}
        onChange={(event) => dispatch({ type: "hosts", hosts: event.target.value as WizardState["hosts"] })}
      >
        <option value="ports">On switchports</option>
        <option value="port-counts">Counts per port</option>
        <option value="vlan-counts">Counts per VLAN</option>
      </select>
      <span className="generate-hint">
        The MAC table places hosts. A port with many MACs is an uplink stub. ARP alone does not draw links. Counts keep a large access layer from becoming a starburst.
      </span>
    </label>
  );
}

function dataLabel(format: WizardState["format"]): string {
  if (format === "cdp") return "Cisco CDP output";
  if (format === "lldp") return "LLDP neighbor output";
  if (format === "route") return "Routing (L3)";
  if (format === "arpmac") return "ARP and MAC tables (L2)";
  if (format === "network") return "Network data (JSON)";
  if (format === "json") return "JSON";
  if (format === "csv") return "CSV";
  return "Data";
}

function dataPlaceholder(format: WizardState["format"]): string {
  if (format === "cdp") {
    return "core-sw#show cdp neighbors detail\nDevice ID: dist-sw\nInterface: Gi1/0/1, Port ID (outgoing port): Gi1/0/48";
  }
  if (format === "lldp") {
    return "core-sw#show lldp neighbors detail\nLocal Intf: Gi1/0/1\nPort id: Gi1/0/48\nSystem Name: dist-sw";
  }
  if (format === "route") {
    return "core-rtr#show ip route\nC        10.1.0.0/30 is directly connected, GigabitEthernet0/0\nL        10.1.0.1/32 is directly connected, GigabitEthernet0/0\nO        10.2.0.0/24 [110/2] via 10.1.0.2, GigabitEthernet0/0";
  }
  if (format === "arpmac") {
    return "dist-sw#show ip arp\nInternet  10.2.0.10  4  0011.2233.4401  ARPA  Vlan20\ndist-sw#show mac address-table\n20  0011.2233.4401  DYNAMIC  Gi1/0/5";
  }
  if (format === "network") {
    return '{"schemaVersion":1,"devices":[{"name":"core-rtr"}],"interfaces":[{"device":"core-rtr","name":"Loopback0","ipv4":[{"address":"10.255.0.1","prefix":32}]}]}';
  }
  return "Local Device,Local Port,Remote Device,Remote Port\nCore,Gi0/0,Atlanta,Gi0/1";
}

function DismissibleBanner({ message }: { message: string }) {
  const [hidden, setHidden] = useState<string | null>(null);
  if (hidden === message) return null;
  return (
    <div className="error-banner banner-row" role="alert">
      <p>{message}</p>
      <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setHidden(message)}>
        ×
      </button>
    </div>
  );
}

function IssueList({ title, issues }: { title: string; issues: { row?: number; path?: string; message: string }[] }) {
  const [open, setOpen] = useState(true);
  if (!open || issues.length === 0) return null;
  return (
    <div className="error-banner banner-row" role="alert">
      <div>
        <strong>{title}</strong>
        <ul>
          {issues.map((issue) => {
            const text = listedIssueText(issue);
            return <li key={`${issue.path ?? ""}-${issue.row ?? ""}-${text}`}>{text}</li>;
          })}
        </ul>
      </div>
      <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setOpen(false)}>
        ×
      </button>
    </div>
  );
}
