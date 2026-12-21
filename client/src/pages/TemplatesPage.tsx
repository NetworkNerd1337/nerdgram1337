import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { HeaderActions } from "../components/HeaderActions";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { WorkspaceSidebar } from "../components/WorkspaceSidebar";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { FolderPicker } from "../components/FolderPicker";
import { Modal } from "../components/Modal";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";
import { useWorkspace } from "../hooks/useWorkspace";
import { FileNameField } from "../components/FileNameField";
import { StylePresetChoice, type PresetChoice } from "../components/StylePresetChoice";
import { fileNameIssue } from "../lib/fileName";
import { cableRenameMessage, cableRenameTarget } from "../lib/cableLibrary";
import { circuitRenameMessage, circuitRenameTarget } from "../lib/circuitLibrary";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import { runbookRenameMessage, runbookRenameTarget } from "../lib/runbookLibrary";
import { runbookEditHref } from "../lib/runbookPaths";
import { racksRenameMessage, racksRenameTarget } from "../lib/rackLibrary";
import { racksEditHref } from "../lib/rackPaths";
import { ipPlanRenameMessage, ipPlanRenameTarget } from "../lib/ipPlanLibrary";
import { ipPlanEditHref } from "../lib/ipPlanPaths";
import { joinPath } from "../lib/paths";
import {
  cableGalleryCards,
  cableTemplateById,
  circuitGalleryCards,
  runbookGalleryCards,
  racksGalleryCards,
  ipPlanGalleryCards,
  ipPlanTemplateById,
  isIpPlanTemplateId,
  userIpPlanGalleryCards,
  racksTemplateById,
  isRacksTemplateId,
  runbookTemplateById,
  isRunbookTemplateId,
  userRunbookGalleryCards,
  userRacksGalleryCards,
  circuitTemplateById,
  diagramGalleryCards,
  galleryKey,
  isCableTemplateId,
  isCircuitTemplateId,
  userCircuitGalleryCards,
  type GalleryTemplate,
} from "../lib/cableGallery";
import { normalizeDocument } from "../../../server/src/cableMap/model.ts";
import { normalizeCircuitInventory } from "../../../server/src/circuits/model.ts";
import { normalizeRunbook } from "../../../server/src/runbooks/model.ts";
import { normalizeRackElevation } from "../../../server/src/racks/model.ts";
import { normalizeIpPlan } from "../../../server/src/ipplans/model.ts";
import type { CircuitTemplateRecord, IpPlanTemplateRecord, RacksTemplateRecord, RunbookTemplateRecord } from "../api";
import {
  CATEGORY_BLURBS,
  TEMPLATE_SHELVES,
  USER_TEMPLATE_CATEGORY,
  canonicalCategory,
  categoryForHash,
  categorySummaries,
  extraCategories,
  folderInTree,
  groupTemplateSections,
  templateEditHref,
  templatePresentHref,
  templateSectionId,
  uniqueSorted,
} from "../lib/templateGallery";
import {
  readCategorySort,
  readTemplateView,
  sortCategories,
  writeCategorySort,
  writeTemplateView,
  type CategorySort,
  type TemplateView,
} from "../lib/templateView";
import { browserStorage } from "../components/DashboardSection";
import { CategoryCollection, CategorySortSelect, TemplateItems, TemplateSubgroups, TemplateViewToggle } from "../components/TemplateGallery";
import type { TemplateSummary } from "../types";
import { contentWithStyle } from "../lib/stylePresets";

export function TemplatesPage() {
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  usePageTitle(pageTitle("Template gallery"));
  const [searchParams, setSearchParams] = useSearchParams();
  const { tree, loading: treeLoading } = useWorkspace();
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const [query, setQuery] = useState("");
  const category = searchParams.get("category") ?? "";
  const [diagramType, setDiagramType] = useState("");
  const [tag, setTag] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [namedFor, setNamedFor] = useState<string | null>(null);
  const [folderChoice, setFolderChoice] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preset, setPreset] = useState<PresetChoice>({ id: "", style: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [renameTarget, setRenameTarget] = useState<(TemplateSummary & { kind?: GalleryTemplate["kind"] }) | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<(TemplateSummary & { kind?: GalleryTemplate["kind"] }) | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const savingRef = useRef(false);
  const requestedFolder = searchParams.get("folder") ?? "";
  const folder =
    folderChoice ??
    (treeLoading || folderInTree(tree, requestedFolder) ? requestedFolder : "");

  useCommandHost({
    route: "other",
    actions: {
      newDiagram: () => navigate("/?new=diagram"),
    },
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  useEffect(() => {
    let cancelled = false;
    void api
      .templates()
      .then((result) => {
        if (cancelled) return;
        setTemplates(result.templates);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load templates");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const [userCables, setUserCables] = useState<TemplateSummary[]>([]);
  const [userCircuits, setUserCircuits] = useState<CircuitTemplateRecord[]>([]);
  const [userRunbooks, setUserRunbooks] = useState<RunbookTemplateRecord[]>([]);
  const [userRacks, setUserRacks] = useState<RacksTemplateRecord[]>([]);
  const [userIpPlans, setUserIpPlans] = useState<IpPlanTemplateRecord[]>([]);
  const gallery = useMemo(
    () => [
      ...diagramGalleryCards(templates),
      ...cableGalleryCards(),
      ...circuitGalleryCards(),
      ...runbookGalleryCards(),
      ...racksGalleryCards(),
      ...ipPlanGalleryCards(),
      ...userCables.map((item) => ({ ...item, kind: "cable" as const, preview: [] })),
      ...userCircuitGalleryCards(userCircuits),
      ...userRunbookGalleryCards(userRunbooks),
      ...userRacksGalleryCards(userRacks),
      ...userIpPlanGalleryCards(userIpPlans),
    ],
    [templates, userCables, userCircuits, userRunbooks, userRacks, userIpPlans],
  );
  const extras = useMemo(() => extraCategories(gallery), [gallery]);
  const activeCategory = category
    ? (canonicalCategory(category, extras) ?? category.trim())
    : (categoryForHash(location.hash, extras) ?? "");
  const inCategory = activeCategory !== "";
  const scoped = useMemo(
    () => (inCategory ? gallery.filter((item) => item.category.trim().toLowerCase() === activeCategory.toLowerCase()) : gallery),
    [gallery, inCategory, activeCategory],
  );
  // Search, Type, and Tag always cover the whole gallery, on the overview and inside a category.
  const types = useMemo(() => uniqueSorted(gallery.map((item) => item.diagramType)), [gallery]);
  const tags = useMemo(() => uniqueSorted(gallery.flatMap((item) => item.tags)), [gallery]);
  const typeFilter = types.find((item) => item.toLowerCase() === diagramType.toLowerCase()) ?? "";
  const tagFilter = tags.find((item) => item.toLowerCase() === tag.toLowerCase()) ?? "";
  const filtering = Boolean(query.trim() || typeFilter || tagFilter);
  const [categorySort, setCategorySort] = useState<CategorySort>(() => readCategorySort(browserStorage()));
  const chooseCategorySort = (next: CategorySort) => {
    setCategorySort(next);
    writeCategorySort(browserStorage(), next);
  };
  /** A shelf's categories with their counts, in the chosen order. */
  const shelfSummaries = (categories: readonly string[]) => sortCategories(categorySummaries(gallery, categories), categorySort);
  const resultSections = useMemo(() => {
    if (!filtering) return [];
    const sections = sortCategories(
      groupTemplateSections(gallery, { query, diagramType: typeFilter, tag: tagFilter }).map((section) => ({
        ...section,
        count: section.templates.length,
      })),
      categorySort,
    );
    if (!inCategory) return sections;
    // Inside a category, its own matches come first.
    const key = activeCategory.toLowerCase();
    return [
      ...sections.filter((section) => section.category.toLowerCase() === key),
      ...sections.filter((section) => section.category.toLowerCase() !== key),
    ];
  }, [gallery, inCategory, activeCategory, filtering, query, typeFilter, tagFilter, categorySort]);
  const resultCount = resultSections.reduce((total, section) => total + section.templates.length, 0);
  const requestedUse = searchParams.get("use") ?? "";
  const linked = templates.find((item) => item.id === requestedUse) ?? null;
  const picked = gallery.find((item) => galleryKey(item) === pickedId) ?? null;
  const selected = (picked ?? linked) as GalleryTemplate | null;
  const selectedKey = picked ? galleryKey(picked) : linked ? `diagram:${linked.id}` : null;
  const cableUse = requestedUse.length > 0 && (isCableTemplateId(requestedUse) || isCircuitTemplateId(requestedUse) || isRunbookTemplateId(requestedUse) || isRacksTemplateId(requestedUse) || isIpPlanTemplateId(requestedUse));
  const unknownTemplate = !loading && requestedUse.length > 0 && !linked && !picked && !cableUse;

  useEffect(() => {
    let dead = false;
    void api.cableTemplates().then(
      (result) => {
        if (dead) return;
        setUserCables(
          result.templates.map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            tags: item.tags,
            category: item.category,
            theme: null,
            diagramType: "Cable map",
            cacheKey: item.id,
            malformed: false,
            error: null,
            source: "",
            origin: "user" as const,
            document: item.document,
          })),
        );
      },
      () => {
        if (!dead) setUserCables([]);
      },
    );
    return () => {
      dead = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let dead = false;
    const load = typeof api.circuitTemplates === "function" ? api.circuitTemplates() : Promise.resolve({ templates: [] });
    void load.then(
      (result) => {
        if (!dead) setUserCircuits(result.templates);
      },
      () => {
        if (!dead) setUserCircuits([]);
      },
    );
    return () => {
      dead = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let dead = false;
    const load = typeof api.runbookTemplates === "function" ? api.runbookTemplates() : Promise.resolve({ templates: [] });
    void load.then(
      (result) => {
        if (!dead) setUserRunbooks(result.templates);
      },
      () => {
        if (!dead) setUserRunbooks([]);
      },
    );
    return () => {
      dead = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let dead = false;
    const load = typeof api.racksTemplates === "function" ? api.racksTemplates() : Promise.resolve({ templates: [] });
    void load.then(
      (result) => {
        if (!dead) setUserRacks(result.templates);
      },
      () => {
        if (!dead) setUserRacks([]);
      },
    );
    return () => {
      dead = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let dead = false;
    const load = typeof api.ipPlanTemplates === "function" ? api.ipPlanTemplates() : Promise.resolve({ templates: [] });
    void load.then(
      (result) => {
        if (!dead) setUserIpPlans(result.templates);
      },
      () => {
        if (!dead) setUserIpPlans([]);
      },
    );
    return () => {
      dead = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!requestedUse) return;
    if (isIpPlanTemplateId(requestedUse)) {
      navigate(`/tools/ipplans/new?template=${encodeURIComponent(requestedUse)}`, { replace: true });
      return;
    }
    if (isRacksTemplateId(requestedUse)) {
      navigate(`/tools/racks/new?template=${encodeURIComponent(requestedUse)}`, { replace: true });
      return;
    }
    if (isRunbookTemplateId(requestedUse)) {
      navigate(`/tools/runbooks/new?template=${encodeURIComponent(requestedUse)}`, { replace: true });
      return;
    }
    if (isCircuitTemplateId(requestedUse)) {
      navigate(`/tools/circuits/new?template=${encodeURIComponent(requestedUse)}`, { replace: true });
      return;
    }
    const builtin = isCableTemplateId(requestedUse) ? cableTemplateById(requestedUse) : null;
    if (builtin) {
      navigate("/tools/cables/new", { replace: true, state: { cableMap: builtin, cableTemplateId: requestedUse } });
      return;
    }
    if (isCableTemplateId(requestedUse)) return;
    let dead = false;
    void api.readCableTemplate(requestedUse).then(
      (loaded) => {
        if (dead) return;
        const doc = normalizeDocument(loaded.document);
        if (!doc) return;
        navigate("/tools/cables/new", { replace: true, state: { cableMap: doc, cableTemplateId: requestedUse } });
      },
      () => undefined,
    );
    return () => {
      dead = true;
    };
  }, [requestedUse, navigate]);

  const [view, setView] = useState<TemplateView>(() => readTemplateView(browserStorage()));
  const chooseView = (next: TemplateView) => {
    setView(next);
    writeTemplateView(browserStorage(), next);
  };
  const galleryHref = (next: string) => {
    const params = new URLSearchParams(searchParams);
    params.delete("use");
    if (next) params.set("category", next);
    else params.delete("category");
    const search = params.toString();
    return `/templates${search ? `?${search}` : ""}`;
  };
  const clearFilters = () => {
    setQuery("");
    setDiagramType("");
    setTag("");
  };
  // Opening a category, or going back to the overview, starts browsing again.
  const openCategory = (next: string) => {
    clearFilters();
    navigate(galleryHref(next));
  };
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = railRef.current;
    const current = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!rail || !current) return;
    // Keep the open category in sight inside the rail, without scrolling the page.
    if (rail.scrollWidth > rail.clientWidth) {
      rail.scrollLeft = Math.max(0, current.offsetLeft - (rail.clientWidth - current.offsetWidth) / 2);
    } else if (rail.scrollHeight > rail.clientHeight) {
      rail.scrollTop = Math.max(0, current.offsetTop - (rail.clientHeight - current.offsetHeight) / 2);
    }
  }, [activeCategory, loading]);
  const lastCategory = useRef(activeCategory);
  useEffect(() => {
    if (lastCategory.current === activeCategory) return;
    lastCategory.current = activeCategory;
    try {
      window.scrollTo({ top: 0 });
    } catch {
      // Nothing to scroll.
    }
  }, [activeCategory]);
  if (selected && selectedKey && namedFor !== selectedKey) {
    setNamedFor(selectedKey);
    setName(selected.title);
    setDialogError(null);
  }

  const openUse = (template: GalleryTemplate) => {
    setPreset({ id: "", style: null });
    setPickedId(galleryKey(template));
  };

  const openTemplate = (template: (typeof gallery)[number]) => {
    openUse(template);
  };

  const closeDialog = () => {
    if (saving) return;
    setPickedId(null);
    setNamedFor(null);
    if (!searchParams.has("use")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("use");
    setSearchParams(next, { replace: true });
  };

  const create = async () => {
    if (!selected || savingRef.current) return;
    if (fileNameIssue(name, []).empty) {
      setDialogError("Enter a file name.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setDialogError(null);
    try {
      const presetStyle = selected.kind === "cable" || selected.kind === "circuit" || selected.kind === "runbook" || selected.kind === "racks" || selected.kind === "ipplan" ? null : preset.style;
      if (selected.kind === "ipplan") {
        const nameIssue = ipPlanRenameMessage(name);
        if (nameIssue) {
          setDialogError(nameIssue);
          savingRef.current = false;
          setSaving(false);
          return;
        }
        let doc = ipPlanTemplateById(selected.id);
        if (!doc) {
          try {
            const loaded = await api.readIpPlanTemplate(selected.id);
            doc = normalizeIpPlan(loaded.document);
          } catch {
            doc = null;
          }
        }
        if (!doc) {
          setDialogError("Could not open that IP and VLAN plan template.");
          savingRef.current = false;
          setSaving(false);
          return;
        }
        try {
          const target = joinPath(folder, ipPlanRenameTarget(name));
          const stem = name.trim().replace(/\.ipplan\.json$/i, "");
          await api.writeIpPlan(target, { ...doc, name: stem || doc.name });
          navigate(ipPlanEditHref(target), { replace: true });
        } catch (err) {
          if (err instanceof Error && (err as { status?: number }).status === 409) {
            setDialogError("An IP and VLAN plan with that name already exists in this folder. Choose another name.");
          } else {
            setDialogError(err instanceof Error ? err.message : "Could not save that IP and VLAN plan.");
          }
          savingRef.current = false;
          setSaving(false);
        }
        return;
      }
      if (selected.kind === "racks") {
        const nameIssue = racksRenameMessage(name);
        if (nameIssue) {
          setDialogError(nameIssue);
          savingRef.current = false;
          setSaving(false);
          return;
        }
        let doc = racksTemplateById(selected.id);
        if (!doc) {
          try {
            const loaded = await api.readRacksTemplate(selected.id);
            doc = normalizeRackElevation(loaded.document);
          } catch {
            doc = null;
          }
        }
        if (!doc) {
          setDialogError("Could not open that rack elevation template.");
          savingRef.current = false;
          setSaving(false);
          return;
        }
        try {
          const target = joinPath(folder, racksRenameTarget(name));
          const stem = name.trim().replace(/\.racks\.json$/i, "");
          await api.writeRackElevation(target, { ...doc, name: stem || doc.name });
          navigate(racksEditHref(target), { replace: true });
        } catch (err) {
          if (err instanceof Error && (err as { status?: number }).status === 409) {
            setDialogError("A rack elevation with that name already exists in this folder. Choose another name.");
          } else {
            setDialogError(err instanceof Error ? err.message : "Could not save that rack elevation.");
          }
          savingRef.current = false;
          setSaving(false);
        }
        return;
      }
      if (selected.kind === "runbook") {
        const nameIssue = runbookRenameMessage(name);
        if (nameIssue) {
          setDialogError(nameIssue);
          savingRef.current = false;
          setSaving(false);
          return;
        }
        let doc = runbookTemplateById(selected.id);
        if (!doc) {
          try {
            const loaded = await api.readRunbookTemplate(selected.id);
            doc = normalizeRunbook(loaded.document);
          } catch {
            doc = null;
          }
        }
        if (!doc) {
          setDialogError("Could not open that change runbook template.");
          savingRef.current = false;
          setSaving(false);
          return;
        }
        try {
          const target = joinPath(folder, runbookRenameTarget(name));
          const stem = name.trim().replace(/\.runbook\.json$/i, "");
          await api.writeRunbook(target, { ...doc, name: stem || doc.name });
          navigate(runbookEditHref(target), { replace: true });
        } catch (err) {
          if (err instanceof Error && (err as { status?: number }).status === 409) {
            setDialogError("A change runbook with that name already exists in this folder. Choose another name.");
          } else {
            setDialogError(err instanceof Error ? err.message : "Could not save that change runbook.");
          }
          savingRef.current = false;
          setSaving(false);
        }
        return;
      }
      if (selected.kind === "circuit") {
        const nameIssue = circuitRenameMessage(name);
        if (nameIssue) {
          setDialogError(nameIssue);
          savingRef.current = false;
          setSaving(false);
          return;
        }
        let doc = circuitTemplateById(selected.id);
        if (!doc) {
          try {
            const loaded = await api.readCircuitTemplate(selected.id);
            doc = normalizeCircuitInventory(loaded.document);
          } catch {
            doc = null;
          }
        }
        if (!doc) {
          setDialogError("Could not open that circuit inventory template.");
          savingRef.current = false;
          setSaving(false);
          return;
        }
        try {
          const target = joinPath(folder, circuitRenameTarget(name));
          const stem = name.trim().replace(/\.circuits\.json$/i, "");
          await api.writeCircuitInventory(target, { ...doc, name: stem || doc.name });
          navigate(circuitInventoryEditHref(target), { replace: true });
        } catch (err) {
          if (err instanceof Error && (err as { status?: number }).status === 409) {
            setDialogError("A circuit inventory with that name already exists in this folder. Choose another name.");
          } else {
            setDialogError(err instanceof Error ? err.message : "Could not save that circuit inventory.");
          }
          savingRef.current = false;
          setSaving(false);
        }
        return;
      }
      if (selected.kind === "cable") {
        const nameIssue = cableRenameMessage(name);
        if (nameIssue) {
          setDialogError(nameIssue);
          savingRef.current = false;
          setSaving(false);
          return;
        }
        let doc = cableTemplateById(selected.id);
        if (!doc) {
          const loaded = await api.readCableTemplate(selected.id);
          doc = normalizeDocument(loaded.document);
        }
        if (!doc) {
          setDialogError("Could not open that cable map.");
          savingRef.current = false;
          setSaving(false);
          return;
        }
        try {
          const target = joinPath(folder, cableRenameTarget(name));
          await api.writeCableMap(target, { ...doc, name });
          navigate(`/tools/cables/edit/${target}`, { replace: true });
        } catch (err) {
          if (err instanceof Error && (err as { status?: number }).status === 409) {
            setDialogError("A cable map with that name already exists in this folder. Choose another name.");
          } else {
            setDialogError(err instanceof Error ? err.message : "Could not save that cable map.");
          }
          savingRef.current = false;
          setSaving(false);
        }
        return;
      }
      const result = await api.createFromTemplate(selected.id, { name, folder });
      if (presetStyle) {
        const file = await api.readFile(result.path);
        const next = contentWithStyle(file.content, presetStyle);
        if (next !== file.content) await api.writeFile(result.path, next, { force: true });
      }
      navigate(`/edit/${result.path}`);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Could not create the diagram");
      savingRef.current = false;
      setSaving(false);
    }
  };

  const renderActions = (template: GalleryTemplate) => (
    <>
      <button type="button" className="btn btn-primary" onClick={() => openTemplate(template)}>
        Use template
      </button>
      {template.kind !== "diagram" ? null : (
        <Link className="btn btn-ghost" to={templatePresentHref(template.id)}>
          Present
        </Link>
      )}
      {template.origin === "user" ? (
        <>
          {template.kind === "circuit" || template.kind === "runbook" || template.kind === "racks" || template.kind === "ipplan" ? null : template.kind === "cable" ? (
            <Link className="btn btn-ghost" to={`/tools/cables/template/${encodeURIComponent(template.id)}`}>
              Edit
            </Link>
          ) : (
            <Link className="btn btn-ghost" to={templateEditHref(template.id)}>
              Edit
            </Link>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setRenameError("");
              setRenameTarget(template);
              setRenameValue(template.title);
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setDeleteError("");
              setDeleteTarget(template);
            }}
          >
            Delete
          </button>
        </>
      ) : null}
    </>
  );

  /** Matches from every category, grouped by category. Used on the overview and inside a category. */
  const renderResults = () => (
    <div className="template-results">
      <div className="template-results-head">
        <p className="template-result-count" role="status">
          {resultCount === 0
            ? "No templates match that search."
            : `${resultCount} ${resultCount === 1 ? "template matches" : "templates match"} across the gallery.`}
        </p>
        {resultCount === 0 ? (
          <button type="button" className="btn btn-ghost" onClick={clearFilters}>
            Clear search and filters
          </button>
        ) : null}
      </div>
      {resultSections.map((section) => {
        const sectionId = templateSectionId(section.category);
        const here = inCategory && section.category.toLowerCase() === activeCategory.toLowerCase();
        return (
          <section key={section.category} className="template-section" id={sectionId} aria-labelledby={`${sectionId}-title`}>
            <div className="template-section-head">
              <h2 id={`${sectionId}-title`}>
                {section.category} <span className="template-count">{section.templates.length}</span>
              </h2>
              {here ? (
                <span className="template-section-here">This category</span>
              ) : (
                <a
                  className="template-section-open"
                  href={galleryHref(section.category)}
                  onClick={(event) => {
                    event.preventDefault();
                    openCategory(section.category);
                  }}
                >
                  Open category
                </a>
              )}
            </div>
            <TemplateItems templates={section.templates} view={view} actions={renderActions} />
          </section>
        );
      })}
    </div>
  );

  return (
    <WorkspaceShell docs="templates" width={sidebar} sidebar={<WorkspaceSidebar />}>
    <div className="reference-layout">
      <header className="reference-top">
        <div className="reference-top-left">
          <h1>Template gallery</h1>
        </div>
        <HeaderActions className="reference-top-actions header-actions" docs="templates" backToDashboard />
      </header>

      <main className={`template-main${inCategory ? " is-category" : " is-overview"}`}>
        {inCategory ? (
          <nav className="template-crumbs" aria-label="Breadcrumb">
            <a
              href={galleryHref("")}
              onClick={(event) => {
                event.preventDefault();
                openCategory("");
              }}
            >
              Template gallery
            </a>
            <span className="template-crumbs-sep" aria-hidden="true">
              /
            </span>
            <span aria-current="page">{activeCategory}</span>
          </nav>
        ) : (
          <p className="template-intro">
            Start from a template. Choose a category, or search every template at once. Using a template makes a copy, and
            the original stays here.
          </p>
        )}
        {error || unknownTemplate ? (
          <div className="error-banner">{error || "That template is not available."}</div>
        ) : null}

        <div className="template-toolbar" role="search">
          <div className="search-box">
            <span aria-hidden="true">⌕</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search all templates"
              aria-label="Search templates"
            />
          </div>
          <label className="template-select">
            <span>Type</span>
            <select value={typeFilter} onChange={(event) => setDiagramType(event.target.value)} aria-label="Filter by diagram type">
              <option value="">All types</option>
              {types.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="template-select">
            <span>Tag</span>
            <select value={tagFilter} onChange={(event) => setTag(event.target.value)} aria-label="Filter by tag">
              <option value="">All tags</option>
              {tags.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          {filtering ? (
            <button type="button" className="btn btn-ghost template-clear" onClick={clearFilters}>
              Clear
            </button>
          ) : null}
          {inCategory ? null : <CategorySortSelect sort={categorySort} onChange={chooseCategorySort} />}
          <TemplateViewToggle view={view} onChange={chooseView} />
        </div>

        {loading ? <p className="template-loading">Loading templates…</p> : null}

        {!loading && !inCategory && !filtering
          ? TEMPLATE_SHELVES.map((shelf) => {
              const categories = shelf.id === "diagrams" ? [...shelf.categories, ...extras] : shelf.categories;
              return (
                <section className="template-shelf" key={shelf.id} aria-labelledby={`template-shelf-${shelf.id}`}>
                  <h2 className="template-shelf-title" id={`template-shelf-${shelf.id}`}>
                    {shelf.title}
                  </h2>
                  <CategoryCollection summaries={shelfSummaries(categories)} view={view} hrefFor={galleryHref} onOpen={openCategory} />
                </section>
              );
            })
          : null}

        {!loading && !inCategory && filtering ? renderResults() : null}

        {!loading && inCategory ? (
          <div className="template-browse">
            <nav className="template-rail" aria-label="Template categories" ref={railRef}>
              {TEMPLATE_SHELVES.map((shelf) => {
                const categories = shelf.id === "diagrams" ? [...shelf.categories, ...extras] : shelf.categories;
                return (
                  <div className="template-rail-shelf" key={shelf.id}>
                    <p className="template-rail-title">{shelf.title}</p>
                    {shelfSummaries(categories).map((summary) => (
                      <a
                        key={summary.category}
                        href={galleryHref(summary.category)}
                        aria-current={summary.category === activeCategory ? "page" : undefined}
                        onClick={(event) => {
                          event.preventDefault();
                          openCategory(summary.category);
                        }}
                      >
                        <span>{summary.category}</span>
                        <span className="template-rail-count">{summary.count}</span>
                      </a>
                    ))}
                  </div>
                );
              })}
            </nav>
            {filtering ? (
              <div className="template-category">{renderResults()}</div>
            ) : (
            <section className="template-category" id={templateSectionId(activeCategory)} aria-labelledby="template-category-title">
              <header className="template-category-head">
                <h2 id="template-category-title">{activeCategory}</h2>
                <span className="template-count">
                  {scoped.length} {scoped.length === 1 ? "template" : "templates"}
                </span>
                {CATEGORY_BLURBS[activeCategory] ? <p className="template-category-blurb">{CATEGORY_BLURBS[activeCategory]}</p> : null}
              </header>
              {scoped.length === 0 ? (
                <div className="template-empty">
                  <span className="template-empty-icon" aria-hidden="true">
                    □
                  </span>
                  <p>No templates here yet</p>
                  {activeCategory === USER_TEMPLATE_CATEGORY ? (
                    <p>Open a diagram, cable map, circuit inventory, change runbook, rack elevation, or IP and VLAN plan and choose Create as template to add one here.</p>
                  ) : null}
                </div>
              ) : (
                <TemplateSubgroups templates={scoped} view={view} actions={renderActions} idPrefix={templateSectionId(activeCategory)} />
              )}
            </section>
            )}
          </div>
        ) : null}
      </main>

      {selected ? (
        <Modal
          className="modal-wide"
          title={`Use ${selected.title}`}
          confirmLabel={
      saving
        ? "Creating…"
        : selected.kind === "cable"
          ? "Create Cable Map"
          : selected.kind === "circuit"
            ? "Create circuit inventory"
            : selected.kind === "runbook"
              ? "Create change runbook"
              : selected.kind === "racks"
                ? "Create rack elevation"
                : selected.kind === "ipplan"
                  ? "Create IP and VLAN plan"
                  : "Create diagram"
    }
          onClose={closeDialog}
          onConfirm={() => void create()}
        >
          <p className="template-dialog-note">
            {selected.kind === "cable"
              ? "If a cable map with that name already exists in the folder, choose another name."
              : selected.kind === "circuit"
                ? "If a circuit inventory with that name already exists in the folder, choose another name."
                : selected.kind === "runbook"
                  ? "If a change runbook with that name already exists in the folder, choose another name."
                  : selected.kind === "racks"
                    ? "If a rack elevation with that name already exists in the folder, choose another name."
                  : selected.kind === "ipplan"
                    ? "If an IP and VLAN plan with that name already exists in the folder, choose another name."
                  : "If that name is already in the folder, a number is added and the existing diagram is kept."}
          </p>
          {dialogError ? <div className="error-banner">{dialogError}</div> : null}
          <FileNameField
            id="template-name"
            value={name}
            autoFocus
            onChange={setName}
            suffix={selected.kind === "cable" || selected.kind === "circuit" || selected.kind === "runbook" || selected.kind === "racks" || selected.kind === "ipplan" ? "" : ".mmd"}
          />
          <div className="template-folder-label">Folder</div>
          <FolderPicker tree={tree} value={folder} onChange={setFolderChoice} />
          {selected.kind === "cable" || selected.kind === "circuit" || selected.kind === "runbook" || selected.kind === "racks" || selected.kind === "ipplan" ? null : <StylePresetChoice mode="template" onChange={setPreset} />}
        </Modal>
      ) : null}
      {renameTarget ? (
        <Modal
          title={`Rename ${renameTarget.title}`}
          confirmLabel="Rename"
          onClose={() => setRenameTarget(null)}
          onConfirm={() => {
            const rename =
              renameTarget.kind === "cable"
                ? api.renameCableTemplate(renameTarget.id, renameValue)
                : renameTarget.kind === "circuit"
                  ? api.renameCircuitTemplate(renameTarget.id, renameValue)
                  : renameTarget.kind === "runbook"
                    ? api.renameRunbookTemplate(renameTarget.id, renameValue)
                    : renameTarget.kind === "racks"
                      ? api.renameRacksTemplate(renameTarget.id, renameValue)
                    : renameTarget.kind === "ipplan"
                      ? api.renameIpPlanTemplate(renameTarget.id, renameValue)
                    : api.renameTemplate(renameTarget.id, renameValue);
            void rename.then(
              () => {
                setRenameTarget(null);
                setReloadKey((value) => value + 1);
              },
              (err: unknown) => setRenameError(err instanceof Error ? err.message : "Could not rename that template."),
            );
          }}
        >
          {renameError ? <div className="error-banner">{renameError}</div> : null}
          <label htmlFor="rename-template">Name</label>
          <input id="rename-template" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
        </Modal>
      ) : null}
      {deleteTarget ? (
        <Modal
          title={`Delete ${deleteTarget.title}`}
          confirmLabel="Delete"
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => {
            const remove =
              deleteTarget.kind === "cable"
                ? api.deleteCableTemplate(deleteTarget.id)
                : deleteTarget.kind === "circuit"
                  ? api.deleteCircuitTemplate(deleteTarget.id)
                  : deleteTarget.kind === "runbook"
                    ? api.deleteRunbookTemplate(deleteTarget.id)
                    : deleteTarget.kind === "racks"
                      ? api.deleteRacksTemplate(deleteTarget.id)
                    : deleteTarget.kind === "ipplan"
                      ? api.deleteIpPlanTemplate(deleteTarget.id)
                    : api.deleteTemplate(deleteTarget.id);
            void remove.then(
              () => {
                setDeleteTarget(null);
                setReloadKey((value) => value + 1);
              },
              (err: unknown) => setDeleteError(err instanceof Error ? err.message : "Could not delete that template."),
            );
          }}
        >
          {deleteError ? <div className="error-banner">{deleteError}</div> : null}
          <p>
            {deleteTarget.kind === "cable"
              ? "Delete this cable map template? Cable maps already created from it stay where they are."
              : deleteTarget.kind === "circuit"
                ? "Delete this circuit inventory template? Circuit inventories already created from it stay where they are."
                : deleteTarget.kind === "runbook"
                  ? "Delete this change runbook template? Change runbooks already created from it stay where they are."
                  : deleteTarget.kind === "racks"
                    ? "Delete this rack elevation template? Rack elevations already created from it stay where they are."
                  : deleteTarget.kind === "ipplan"
                    ? "Delete this IP and VLAN plan template? IP and VLAN plans already created from it stay where they are."
                  : "Delete this template? Diagrams already created from it stay where they are."}
          </p>
        </Modal>
      ) : null}
    </div>
    </WorkspaceShell>
  );
}
