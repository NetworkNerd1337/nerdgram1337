import type { ReactNode } from "react";
import { SourceThumbnail } from "./MermaidThumbnail";
import type { GalleryTemplate } from "../lib/cableGallery";
import { galleryKey } from "../lib/cableGallery";
import { CATEGORY_BLURBS, type CategorySummary, subgroupTemplates } from "../lib/templateGallery";
import type { TemplateView } from "../lib/templateView";

const TOOL_LABELS: Record<GalleryTemplate["kind"], string> = {
  diagram: "Diagram",
  cable: "Cable map",
  circuit: "Circuit inventory",
  runbook: "Change runbook",
  racks: "Rack elevation",
  ipplan: "IP and VLAN plan",
};

/** Cards or List for the whole gallery. */
export function TemplateViewToggle({ view, onChange }: { view: TemplateView; onChange: (view: TemplateView) => void }) {
  return (
    <div className="view-toggle template-view-toggle" role="group" aria-label="Template layout">
      <button type="button" className={view === "cards" ? "active" : ""} aria-pressed={view === "cards"} onClick={() => onChange("cards")}>
        Cards
      </button>
      <button type="button" className={view === "list" ? "active" : ""} aria-pressed={view === "list"} onClick={() => onChange("list")}>
        List
      </button>
    </div>
  );
}

function ToolPreview({ template, compact }: { template: GalleryTemplate; compact?: boolean }) {
  if (compact) {
    return (
      <div className="card-thumb cable-template-preview template-row-tool">
        <p>{TOOL_LABELS[template.kind]}</p>
      </div>
    );
  }
  return (
    <div className="card-thumb cable-template-preview">
      {template.preview[1] ? <p>{template.preview[1]}</p> : null}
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
        <span>{template.preview[0]}</span>
        {template.preview[2] ? (
          <>
            <span aria-hidden="true">·</span>
            <span>{template.preview[2]}</span>
          </>
        ) : null}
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

/** A category on the gallery overview. The whole tile opens the category. */
export function CategoryTile({
  summary,
  href,
  onOpen,
}: {
  summary: CategorySummary<GalleryTemplate>;
  href: string;
  onOpen: () => void;
}) {
  const { category, count, types, first } = summary;
  const shownTypes = types.slice(0, 4);
  const moreTypes = types.length - shownTypes.length;
  return (
    <a
      className="template-tile"
      href={href}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        onOpen();
      }}
    >
      <div className="template-tile-art" aria-hidden="true">
        {first ? (
          first.kind === "diagram" ? (
            <SourceThumbnail id={first.id} source={first.source} cacheKey={first.cacheKey} />
          ) : (
            <div className="card-thumb cable-template-preview template-tile-tool">
              <p>{first.title}</p>
              {first.preview[1] ? <p>{first.preview[1]}</p> : null}
            </div>
          )
        ) : (
          <div className="card-thumb template-tile-empty">
            <span className="empty">No templates yet</span>
          </div>
        )}
      </div>
      <div className="template-tile-body">
        <div className="template-tile-head">
          <h3>{category}</h3>
          <span className="template-tile-count" aria-label={`${count} ${count === 1 ? "template" : "templates"}`}>
            {count}
          </span>
        </div>
        {CATEGORY_BLURBS[category] ? <p className="template-tile-blurb">{CATEGORY_BLURBS[category]}</p> : null}
        {shownTypes.length > 0 ? (
          <div className="template-tile-types">
            {shownTypes.map((type) => (
              <span className="template-type-chip" key={type}>
                {type}
              </span>
            ))}
            {moreTypes > 0 ? <span className="template-type-chip is-more">+{moreTypes}</span> : null}
          </div>
        ) : null}
      </div>
    </a>
  );
}
