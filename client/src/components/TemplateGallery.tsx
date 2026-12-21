import { Fragment, type MouseEvent, type ReactNode } from "react";
import { SourceThumbnail } from "./MermaidThumbnail";
import { ToolThumbnail } from "./ToolThumbnail";
import type { GalleryTemplate } from "../lib/cableGallery";
import { galleryKey, toolTemplateDocument } from "../lib/cableGallery";
import { CATEGORY_BLURBS, type CategorySummary, subgroupTemplates } from "../lib/templateGallery";
import { CATEGORY_SORTS, isCategorySort, type CategorySort, type TemplateView } from "../lib/templateView";

const TOOL_LABELS: Record<GalleryTemplate["kind"], string> = {
  diagram: "Diagram",
  cable: "Cable map",
  circuit: "Circuit inventory",
  runbook: "Change runbook",
  racks: "Rack elevation",
  ipplan: "IP and VLAN plan",
};

/** Grid or List for the whole gallery, named as on the dashboard. */
export function TemplateViewToggle({ view, onChange }: { view: TemplateView; onChange: (view: TemplateView) => void }) {
  return (
    <div className="view-toggle template-view-toggle" role="group" aria-label="View mode">
      <button type="button" className={view === "grid" ? "active" : ""} aria-pressed={view === "grid"} onClick={() => onChange("grid")}>
        Grid
      </button>
      <button type="button" className={view === "list" ? "active" : ""} aria-pressed={view === "list"} onClick={() => onChange("list")}>
        List
      </button>
    </div>
  );
}

/** The order of categories on the overview, in the rail, and in search results. */
export function CategorySortSelect({ sort, onChange }: { sort: CategorySort; onChange: (sort: CategorySort) => void }) {
  return (
    <label className="template-select template-sort">
      <span>Sort</span>
      <select
        value={sort}
        aria-label="Sort categories"
        onChange={(event) => {
          if (isCategorySort(event.target.value)) onChange(event.target.value);
        }}
      >
        {CATEGORY_SORTS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * A tool template has no Mermaid source, so its thumbnail is drawn from its
 * document. A document with nothing to draw keeps the plain label.
 */
function ToolPreview({ template, compact }: { template: GalleryTemplate; compact?: boolean }) {
  if (template.kind === "diagram") return null;
  const picture = <ToolThumbnail kind={template.kind} document={toolTemplateDocument(template)} compact={compact} />;
  return (
    <div className={`card-thumb tool-template-preview${compact ? " template-row-tool" : ""}`} data-kind={template.kind}>
      {picture}
      <p className="tool-template-fallback">{TOOL_LABELS[template.kind]}</p>
    </div>
  );
}

function Preview({ template, compact }: { template: GalleryTemplate; compact?: boolean }) {
  if (template.kind !== "diagram") return <ToolPreview template={template} compact={compact} />;
  return <SourceThumbnail id={template.id} source={template.source} cacheKey={template.cacheKey} />;
}

function Description({ template }: { template: GalleryTemplate }) {
  return <>{template.malformed ? template.error || "This template could not be read." : template.description}</>;
}

function Meta({ template }: { template: GalleryTemplate }) {
  if (template.kind !== "diagram") {
    return (
      <>
        {template.preview
          .filter((line) => line.trim())
          .map((line, index) => (
            <Fragment key={index}>
              {index > 0 ? <span aria-hidden="true">·</span> : null}
              <span>{line}</span>
            </Fragment>
          ))}
      </>
    );
  }
  return (
    <>
      <span>{template.category || "General"}</span>
      <span aria-hidden="true">·</span>
      <span>{template.diagramType}</span>
    </>
  );
}

function TemplateCard({ template, actions }: { template: GalleryTemplate; actions: ReactNode }) {
  return (
    <article className="card template-card">
      <Preview template={template} />
      <div className="card-body">
        <h3>{template.title}</h3>
        <p className="card-description">
          <Description template={template} />
        </p>
        <p className="template-meta">
          <Meta template={template} />
        </p>
        {template.tags.length > 0 ? (
          <div className="tag-row">
            {template.tags.map((item) => (
              <span className="tag-chip" key={item}>
                {item}
              </span>
            ))}
          </div>
        ) : null}
        <div className="card-actions">{actions}</div>
      </div>
    </article>
  );
}

function TemplateRow({ template, actions }: { template: GalleryTemplate; actions: ReactNode }) {
  const type = template.kind === "diagram" ? template.diagramType : TOOL_LABELS[template.kind];
  return (
    <article className="template-row template-card">
      <div className="template-row-thumb" aria-hidden="true">
        <Preview template={template} compact />
      </div>
      <div className="template-row-main">
        <h3>{template.title}</h3>
        <p className="template-row-description" title={template.malformed ? undefined : template.description}>
          <Description template={template} />
        </p>
        <p className="template-meta">
          {template.kind === "diagram" ? (
            template.tags.map((item, index) => (
              <span key={item}>
                {index > 0 ? <span aria-hidden="true">· </span> : null}
                {item}
              </span>
            ))
          ) : (
            <Meta template={template} />
          )}
        </p>
      </div>
      <div className="template-row-type">
        <span className="template-type-chip">{type}</span>
      </div>
      <div className="card-actions template-row-actions">{actions}</div>
    </article>
  );
}

/** One run of templates in the chosen layout. */
export function TemplateItems({
  templates,
  view,
  actions,
}: {
  templates: readonly GalleryTemplate[];
  view: TemplateView;
  actions: (template: GalleryTemplate) => ReactNode;
}) {
  if (view === "list") {
    return (
      <div className="template-list" role="list">
        {templates.map((template) => (
          <div role="listitem" key={galleryKey(template)}>
            <TemplateRow template={template} actions={actions(template)} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="card-grid template-grid">
      {templates.map((template) => (
        <TemplateCard key={galleryKey(template)} template={template} actions={actions(template)} />
      ))}
    </div>
  );
}

/** A category's templates, under subgroup headings when the templates name one. */
export function TemplateSubgroups({
  templates,
  view,
  actions,
  idPrefix,
}: {
  templates: readonly GalleryTemplate[];
  view: TemplateView;
  actions: (template: GalleryTemplate) => ReactNode;
  idPrefix: string;
}) {
  const groups = subgroupTemplates(templates);
  return (
    <>
      {groups.map((entry, index) =>
        entry.group ? (
          <section className="template-subgroup" key={entry.group} aria-labelledby={`${idPrefix}-group-${index}`}>
            <h3 className="template-subgroup-title" id={`${idPrefix}-group-${index}`}>
              {entry.group} <span className="template-count">{entry.templates.length}</span>
            </h3>
            <TemplateItems templates={entry.templates} view={view} actions={actions} />
          </section>
        ) : (
          <TemplateItems key="all" templates={entry.templates} view={view} actions={actions} />
        ),
      )}
    </>
  );
}

function categoryCountLabel(count: number): string {
  return count === 0 ? "No templates yet" : `${count} ${count === 1 ? "template" : "templates"}`;
}

/** Plain clicks open the category in place. Modified clicks keep the browser's own link behavior. */
function openOnPlainClick(onOpen: () => void) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onOpen();
  };
}

/**
 * A category on the gallery overview, drawn as a folder. It shows the name, a count, and what the
 * category holds, but no template preview, so it never reads as a template itself.
 */
export function CategoryTile({
  summary,
  href,
  onOpen,
}: {
  summary: CategorySummary<GalleryTemplate>;
  href: string;
  onOpen: () => void;
}) {
  const { category, count } = summary;
  const label = categoryCountLabel(count);
  return (
    <a className={`template-tile${count === 0 ? " is-empty" : ""}`} href={href} aria-label={`${category}, ${label}`} onClick={openOnPlainClick(onOpen)}>
      {count > 0 ? <span className="template-tile-papers" aria-hidden="true" /> : null}
      <div className="template-tile-body">
        <div className="template-tile-head">
          <h3>{category}</h3>
          <span className="template-tile-chevron" aria-hidden="true">
            ›
          </span>
        </div>
        {CATEGORY_BLURBS[category] ? <p className="template-tile-blurb">{CATEGORY_BLURBS[category]}</p> : null}
        <p className="template-tile-count">{label}</p>
      </div>
    </a>
  );
}

/** A category as one row of the overview's List layout: a small folder, the name, what it holds, and a count. */
export function CategoryRow({
  summary,
  href,
  onOpen,
}: {
  summary: CategorySummary<GalleryTemplate>;
  href: string;
  onOpen: () => void;
}) {
  const { category, count } = summary;
  const label = categoryCountLabel(count);
  return (
    <a className={`template-category-row${count === 0 ? " is-empty" : ""}`} href={href} aria-label={`${category}, ${label}`} onClick={openOnPlainClick(onOpen)}>
      <span className="template-category-row-icon" aria-hidden="true" />
      <span className="template-category-row-main">
        <span className="template-category-row-name">{category}</span>
        {CATEGORY_BLURBS[category] ? <span className="template-category-row-blurb">{CATEGORY_BLURBS[category]}</span> : null}
      </span>
      <span className="template-category-row-count">{label}</span>
      <span className="template-tile-chevron" aria-hidden="true">
        ›
      </span>
    </a>
  );
}

/** One shelf of categories in the chosen layout: folders for Grid, rows for List. */
export function CategoryCollection({
  summaries,
  view,
  hrefFor,
  onOpen,
}: {
  summaries: readonly CategorySummary<GalleryTemplate>[];
  view: TemplateView;
  hrefFor: (category: string) => string;
  onOpen: (category: string) => void;
}) {
  if (view === "list") {
    return (
      <div className="template-category-list" role="list">
        {summaries.map((summary) => (
          <div role="listitem" key={summary.category}>
            <CategoryRow summary={summary} href={hrefFor(summary.category)} onOpen={() => onOpen(summary.category)} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="template-tiles">
      {summaries.map((summary) => (
        <CategoryTile key={summary.category} summary={summary} href={hrefFor(summary.category)} onOpen={() => onOpen(summary.category)} />
      ))}
    </div>
  );
}
