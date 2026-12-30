import { useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { sanitizeSvg } from "../cable/sanitizeSvg";
import { CheckWarnings } from "../components/CheckWarnings";
import { MermaidThumbnail } from "../components/MermaidThumbnail";
import { MoreButton } from "../components/MoreButton";
import {
  addSiteLinks,
  canChooseRows,
  filledSiteDetails,
  linkName,
  linksOfKind,
  moveSiteLink,
  removeSiteLinks,
  SITE_DETAIL_SPECS,
  SITE_LINK_INFO,
  SITE_LINK_KINDS,
  siteLinkKind,
  withSiteField,
  type SiteDetailField,
  type SiteDocument,
  type SiteLink,
  type SiteLinkKind,
} from "../../../server/src/sites/model.ts";
import { siteItemWarnings, type SiteItem, type SiteOverview } from "../../../server/src/sites/page.ts";
import { diagramCardHealth } from "../lib/diagramCardHealth";
import { libraryEditHref } from "../lib/circuitPaths";
import type { FileHealth } from "../lib/libraryHealth";
import { libraryContextMenu, type LibraryMenuItem } from "../lib/libraryMenu";
import { parentPath } from "../lib/paths";
import { targetSearch } from "../lib/valueFindMatches";
import { circuitTable, subnetTable, vlanTable } from "./siteTables";

const DETAILS_KEY = "nerdgram.siteDetails.closed";

function readDetailsClosed(): boolean {
  try {
    return localStorage.getItem(DETAILS_KEY) === "1";
  } catch {
    return false;
  }
}

/** A link's path always names a known type, because the model drops any other. */
function kindOf(link: SiteLink): SiteLinkKind {
  return siteLinkKind(link.path)!;
}

export type SitePageActions = {
  onChange: (doc: SiteDocument) => void;
  /** Open the row chooser. `rows` starts it on Only this site's rows. */
  onInclude: (link: SiteLink, rows?: boolean) => void;
  onReplace: (link: SiteLink) => void;
};

/**
 * The site page. The open package is this page: the building controls sit on
 * the documents themselves. Present shows the same page without them.
 */
export function SitePageView({
  doc,
  overview,
  health,
  cablePreviews,
  readOnly = false,
  presenting = false,
  actions,
}: {
  doc: SiteDocument;
  /** Null until the linked documents were read. */
  overview: SiteOverview | null;
  health?: ReadonlyMap<string, FileHealth> | null;
  /** Card pictures of cable maps, by path. */
  cablePreviews?: ReadonlyMap<string, string>;
  readOnly?: boolean;
  presenting?: boolean;
  actions?: SitePageActions;
}) {
  const baseId = useId();
  const navigate = useNavigate();
  const [detailsClosed, setDetailsClosed] = useState(readDetailsClosed);
  const edit = actions && !readOnly && !presenting ? actions : null;
  const items = new Map((overview?.items ?? []).map((item) => [item.path.toLowerCase(), item]));
  const itemOf = (link: SiteLink) => items.get(link.path.toLowerCase());
  const warnings = overview ? siteItemWarnings(overview.items.filter((item) => doc.links.some((link) => link.path === item.path))) : [];
  const fill = overview?.items.find((item) => item.fill && doc.links.some((link) => link.path === item.path));
  const suggestions = (overview?.suggestions ?? []).filter((item) => !doc.links.some((link) => link.path.toLowerCase() === item.path.toLowerCase()));
  const changes = overview?.changes ?? [];

  /** A link to the document in the app, or its name on its own while presenting. */
  const open = (path: string, text: ReactNode, search = "", label?: string) =>
    presenting ? (
      <span>{text}</span>
    ) : (
      <Link to={libraryEditHref(path) + search} aria-label={label}>
        {text}
      </Link>
    );

  const menu = (link: SiteLink, item: SiteItem | undefined): LibraryMenuItem[] => {
    const group = linksOfKind(doc, kindOf(link));
    const at = group.findIndex((entry) => entry.path === link.path);
    const working = item === undefined || item.status === "ok";
    const out: LibraryMenuItem[] = working
      ? [
          { label: "Open", onSelect: () => navigate(libraryEditHref(link.path)) },
          { label: "Open in new tab", onSelect: () => window.open(libraryEditHref(link.path), "_blank", "noopener") },
        ]
      : [];
    if (!edit) return out;
    if (working && canChooseRows(link.path)) out.push({ label: "Choose what to include", onSelect: () => edit.onInclude(link), separated: true });
    if (at > 0) out.push({ label: "Move up", onSelect: () => edit.onChange(moveSiteLink(doc, link.path, "up")), separated: true });
    if (at < group.length - 1) out.push({ label: "Move down", onSelect: () => edit.onChange(moveSiteLink(doc, link.path, "down")), separated: at === 0 });
    out.push({ label: "Choose another document", onSelect: () => edit.onReplace(link), separated: true });
    out.push({ label: "Remove from site package", onSelect: () => edit.onChange(removeSiteLinks(doc, [link.path])) });
    return out;
  };

  const problems = (path: string) => {
    const found = health?.get(path);
    const state = diagramCardHealth({ errors: found?.errors, warnings: found?.warnings, muted: found?.muted, parseError: found?.parse });
    if (state.tone === "none" || !state.label) return null;
    return open(path, <span className={`site-problems is-${state.tone}`}>{state.label}</span>, "", `${state.label} in ${linkName(path)}`);
  };

  /** What of the document is included, and the buttons that change it. */
  const included = (link: SiteLink, item: SiteItem | undefined) => {
    if (!canChooseRows(link.path) || !item || item.status !== "ok") return null;
    const text = item.rows ? `${item.rows.chosen} of ${item.rows.total} ${item.rows.noun}` : "Whole document";
    return (
      <>
        <p className="site-include">
          <span>
            Included: <strong>{text}</strong>
          </span>
          {edit ? (
            <button type="button" className="btn btn-ghost" aria-label={`Choose what to include from ${item.name}`} onClick={() => edit.onInclude(link)}>
              Change
            </button>
          ) : null}
        </p>
        {item.rows && item.rows.chosen === 0 ? <p className="site-item-note">Nothing matches this site, so nothing from this document is shown or exported.</p> : null}
        {edit && item.hint && !link.rows ? (
          <div className="site-hint">
            <span>
              Only {item.hint.matched} of {item.hint.total} {item.hint.noun} match {doc.fields.siteName.trim()}.
            </span>
            <button type="button" className="btn" onClick={() => edit.onInclude(link, true)}>
              Only this site&apos;s rows
            </button>
          </div>
        ) : null}
      </>
    );
  };

  const broken = (link: SiteLink, item: SiteItem) => (
    <div className="site-broken" role="group" aria-label={`${item.name} is not available`}>
      <p>
        <strong>{item.status === "missing" ? "Missing." : "Can't be read."}</strong> {item.message} <span className="cable-path">{link.path}</span>
      </p>
      {edit ? (
        <div className="site-broken-actions">
          <button type="button" className="btn" onClick={() => edit.onReplace(link)}>
            Choose another
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => edit.onChange(removeSiteLinks(doc, [link.path]))}>
            Remove
          </button>
        </div>
      ) : null}
    </div>
  );

  const card = (link: SiteLink) => {
    const item = itemOf(link);
    const name = item?.name ?? linkName(link.path);
    const ok = !item || item.status === "ok";
    const preview = cablePreviews?.get(link.path);
    return (
      <article key={link.path} className="card site-card" data-path={link.path} onContextMenu={presenting ? undefined : libraryContextMenu(name, () => menu(link, item))}>
        <div className="card-thumb-frame">
          {!ok ? (
            <div className="card-thumb">
              <span className="empty">{item!.status === "missing" ? "Missing" : "Can't be read"}</span>
            </div>
          ) : kindOf(link) === "diagrams" ? (
            item ? (
              <MermaidThumbnail path={link.path} mtimeMs={item.mtimeMs ?? 0} cacheKey={null} />
            ) : (
              <div className="card-thumb" aria-busy="true" />
            )
          ) : preview ? (
            <div className="card-thumb cable-card-preview" dangerouslySetInnerHTML={{ __html: sanitizeSvg(preview) }} />
          ) : (
            <div className="card-thumb">
              <span className="empty">Cable map</span>
            </div>
          )}
          {ok && !presenting ? <Link className="card-thumb-open" to={libraryEditHref(link.path)} aria-label={`Open ${name}`} /> : null}
        </div>
        <div className="card-body">
          <div className="card-name-line">
            <h4>{ok ? open(link.path, name) : name}</h4>
          </div>
          {item && !ok ? (
            broken(link, item)
          ) : (
            <>
              {item?.detail ? <p>{item.detail}</p> : null}
              {parentPath(link.path) ? <p className="card-title-line">{parentPath(link.path)}</p> : null}
              {/* The thumbnail already says that a diagram cannot be drawn. */}
              {health?.get(link.path)?.parse ? null : problems(link.path)}
            </>
          )}
          {presenting ? null : (
            <div className="card-actions">
              <MoreButton label={name} items={() => menu(link, item)} />
            </div>
          )}
        </div>
      </article>
    );
  };

  const row = (link: SiteLink) => {
    const item = itemOf(link);
    const name = item?.name ?? linkName(link.path);
    const ok = !item || item.status === "ok";
    return (
      <li key={link.path} className="site-item" data-path={link.path} onContextMenu={presenting ? undefined : libraryContextMenu(name, () => menu(link, item))}>
        <div className="site-item-head">
          <div className="site-item-text">
            <h4>{ok ? open(link.path, name) : name}</h4>
            {item && ok ? (
              <p className="site-item-meta">
                {item.detail}
                {problems(link.path)}
              </p>
            ) : null}
          </div>
          {presenting ? null : <MoreButton label={name} items={() => menu(link, item)} />}
        </div>
        {item && !ok ? broken(link, item) : included(link, item)}
      </li>
    );
  };

  /** A read-only table whose first column opens the row in its own document. */
  const table = (
    title: string,
    rows: string[][],
    total: number,
    at: (index: number) => { path: string; id: string },
    place: { view?: string; field: string },
    fallback: string,
  ) => {
    const [headings = [], ...body] = rows;
    if (total === 0) return null;
    const several = new Set(body.map((_, index) => at(index).path)).size > 1;
    return (
      <div className="site-table-block">
        <h4>
          {title} <span className="site-count">{total}</span>
        </h4>
        <div className="cable-table-scroll" tabIndex={0} role="region" aria-label={title}>
          <table className="cable-table site-table">
            <thead>
              <tr>
                {headings.map((heading) => (
                  <th key={heading} scope="col">
                    {heading}
                  </th>
                ))}
                {several ? <th scope="col">Document</th> : null}
              </tr>
            </thead>
            <tbody>
              {body.map((cells, index) => {
                const { path, id } = at(index);
                return (
                  <tr key={`${path}\n${id}`}>
                    <th scope="row">{open(path, cells[0]!.trim() || fallback, targetSearch({ ...(place.view ? { view: place.view } : {}), row: id, field: place.field }))}</th>
                    {cells.slice(1).map((cell, column) => (
                      <td key={column}>{cell}</td>
                    ))}
                    {several ? <td>{items.get(path.toLowerCase())?.name ?? linkName(path)}</td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {body.length < total ? (
          <p className="cable-hint">
            The first {body.length} of {total} are listed. The export has all of them.
          </p>
        ) : null}
      </div>
    );
  };

  const section = (kind: SiteLinkKind) => {
    const links = linksOfKind(doc, kind);
    if (links.length === 0) return null;
    const { title } = SITE_LINK_INFO[kind];
    const headingId = `${baseId}-${kind}`;
    return (
      <section key={kind} className="site-section" aria-labelledby={headingId}>
        <h3 id={headingId}>
          {title} <span className="site-count">{links.length}</span>
        </h3>
        {kind === "diagrams" || kind === "cablemaps" ? <div className="card-grid">{links.map(card)}</div> : <ul className="site-items">{links.map(row)}</ul>}
        {kind === "circuits" && overview
          ? table("Circuits", circuitTable(overview.circuits.rows), overview.circuits.total, (index) => overview.circuits.rows[index]!, { field: "circuitId" }, "No circuit ID")
          : null}
        {kind === "ipplans" && overview ? (
          <>
            {table("Subnets", subnetTable(overview.subnets.rows), overview.subnets.total, (index) => overview.subnets.rows[index]!, { view: "subnets", field: "prefix" }, "No prefix")}
            {table("VLANs", vlanTable(overview.vlans.rows), overview.vlans.total, (index) => overview.vlans.rows[index]!, { view: "vlans", field: "vlanId" }, "No VLAN ID")}
          </>
        ) : null}
      </section>
    );
  };

  const details = filledSiteDetails(doc);
  const fillFields = Object.keys(fill?.fill ?? {}) as SiteDetailField[];
  const labelOf = (id: SiteDetailField) => SITE_DETAIL_SPECS.find((spec) => spec.id === id)!.label.toLowerCase();

  return (
    <div className={presenting ? "site-page is-presenting" : "site-page"}>
      {presenting ? null : (
        <CheckWarnings doc={doc} count={warnings.length} onChange={edit?.onChange}>
          {warnings.map((warning) => (
            <p key={warning.message}>{warning.message}</p>
          ))}
        </CheckWarnings>
      )}
      {presenting ? (
        details.length > 0 ? (
          <dl className="runbook-record-list site-details-list">
            {details.map(([label, value]) => (
              <div key={label} className="runbook-record-item">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null
      ) : (
        <section className="runbook-group" aria-labelledby={`${baseId}-details`}>
          <h3 className="runbook-group-title" id={`${baseId}-details`}>
            <button
              type="button"
              className="runbook-group-toggle"
              aria-expanded={!detailsClosed}
              aria-controls={`${baseId}-details-panel`}
              onClick={() => {
                const next = !detailsClosed;
                setDetailsClosed(next);
                try {
                  localStorage.setItem(DETAILS_KEY, next ? "1" : "0");
                } catch {
                  // Private windows can refuse storage. The section still opens and closes.
                }
              }}
            >
              <span className="runbook-group-caret" aria-hidden="true">
                {detailsClosed ? "▸" : "▾"}
              </span>
              Site details
              <span className="runbook-group-count">
                {details.length} of {SITE_DETAIL_SPECS.length}
              </span>
            </button>
          </h3>
          {edit && fill ? (
            <div className="site-hint">
              <span>
                {fill.name} has this site&apos;s {fillFields.map(labelOf).join(", ")}.
              </span>
              <button type="button" className="btn" onClick={() => edit.onChange(fillFields.reduce((next, id) => withSiteField(next, id, fill.fill![id]!), doc))}>
                Fill in the empty details
              </button>
            </div>
          ) : null}
          {detailsClosed ? null : (
            <div className="runbook-group-fields" id={`${baseId}-details-panel`}>
              {SITE_DETAIL_SPECS.map((spec) => {
                const props = {
                  id: `${baseId}-${spec.id}`,
                  "data-record-field": spec.id,
                  value: doc.fields[spec.id],
                  readOnly: !edit,
                  placeholder: spec.placeholder,
                  onChange: (event: { target: { value: string } }) => edit?.onChange(withSiteField(doc, spec.id, event.target.value)),
                };
                return (
                  <div key={spec.id} className={spec.multiline ? "runbook-field is-wide" : "runbook-field"}>
                    <label htmlFor={props.id}>{spec.label}</label>
                    {spec.multiline ? <textarea rows={2} {...props} /> : <input {...props} />}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
      {changes.length > 0 ? (
        <section className="site-section" aria-labelledby={`${baseId}-changes`}>
          <h3 id={`${baseId}-changes`}>
            Upcoming changes <span className="site-count">{changes.length}</span>
          </h3>
          <div className="cable-table-scroll" tabIndex={0} role="region" aria-label="Upcoming changes">
            <table className="cable-table site-table">
              <thead>
                <tr>
                  <th scope="col">Change</th>
                  <th scope="col">State</th>
                  <th scope="col">Planned start</th>
                  <th scope="col">Planned end</th>
                  <th scope="col">Why it is here</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((change) => (
                  <tr key={change.path}>
                    <th scope="row">
                      {open(change.path, change.name)} {change.changeNumber ? <span className="cable-path">{change.changeNumber}</span> : null}
                    </th>
                    <td>
                      {change.state} {change.running ? <span className="site-tag">In progress</span> : null}
                    </td>
                    <td>{change.plannedStart || "Not set"}</td>
                    <td>
                      {change.plannedEnd} {change.past ? <span className="site-tag is-warning">Window passed</span> : null}
                    </td>
                    <td>
                      {change.linked ? "In this package" : null}
                      {change.linked ? null : (
                        <span className="site-change-why">
                          <span>Found by its steps: {change.targets.map((target) => `${target.name} (${target.steps.join(", ")})`).join("; ")}</span>
                          {edit ? (
                            <button type="button" className="btn btn-ghost" aria-label={`Add ${change.name}`} onClick={() => edit.onChange(addSiteLinks(doc, [change.path]))}>
                              Add
                            </button>
                          ) : null}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {SITE_LINK_KINDS.map(section)}
      {doc.links.length === 0 ? (
        <p className="empty-state">
          {edit ? "No documents yet. Choose Add documents to link the diagrams, racks, circuits, and plans of this site." : "This site package has no documents yet."}
        </p>
      ) : null}
      {edit && suggestions.length > 0 ? (
        <section className="site-section" aria-labelledby={`${baseId}-suggested`}>
          <h3 id={`${baseId}-suggested`}>
            Suggested documents <span className="site-count">{suggestions.length}</span>
          </h3>
          <p className="cable-hint">These are connected to the package and not in it.</p>
          <ul className="site-items">
            {suggestions.map((item) => (
              <li key={item.path} className="site-item">
                <div className="site-item-head">
                  <div className="site-item-text">
                    <h4>{open(item.path, item.name)}</h4>
                    <p className="site-item-meta">
                      {SITE_LINK_INFO[item.kind].one}, {item.reasons.join("; ")}
                    </p>
                  </div>
                  <button type="button" className="btn" aria-label={`Add ${item.name}`} onClick={() => edit.onChange(addSiteLinks(doc, [item.path]))}>
                    Add
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
