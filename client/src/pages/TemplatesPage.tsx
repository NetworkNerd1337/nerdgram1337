import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { HeaderActions } from "../components/HeaderActions";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { WorkspaceSidebar } from "../components/WorkspaceSidebar";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { FolderPicker } from "../components/FolderPicker";
import { Modal } from "../components/Modal";
import { SourceThumbnail } from "../components/MermaidThumbnail";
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
  TEMPLATE_CATEGORIES,
  folderInTree,
  groupTemplateSections,
  templateEditHref,
  templatePresentHref,
  templateSectionId,
  uniqueSorted,
} from "../lib/templateGallery";
import { chooseSpySection } from "../lib/settingsCardModel";
import { foldSections, readSectionOpen, sectionForJump, sectionIsOpen, writeSectionOpen } from "../lib/templateSections";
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
  const [sectionOpen, setSectionOpen] = useState<Record<string, boolean>>({});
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
  const types = useMemo(() => uniqueSorted(gallery.map((item) => item.diagramType)), [gallery]);
  const tags = useMemo(() => uniqueSorted(gallery.flatMap((item) => item.tags)), [gallery]);
  const sections = useMemo(
    () => groupTemplateSections(gallery, { query, category, diagramType, tag }),
    [gallery, query, category, diagramType, tag],
  );
  const filtering = Boolean(query.trim() || category || diagramType || tag);
  const requestedUse = searchParams.get("use") ?? "";
  const linked = templates.find((item) => item.id === requestedUse) ?? null;
  const picked = gallery.find((item) => galleryKey(item) === pickedId) ?? null;
  const selected = (picked ?? linked) as GalleryTemplate | null;
  const selectedKey = picked ? galleryKey(picked) : linked ? `diagram:${linked.id}` : null;
  const cableUse = requestedUse.length > 0 && (isCableTemplateId(requestedUse) || isCircuitTemplateId(requestedUse) || isRunbookTemplateId(requestedUse) || isRacksTemplateId(requestedUse) || isIpPlanTemplateId(requestedUse));
  const unknownTemplate = !loading && requestedUse.length > 0 && !linked && !picked && !cableUse;

  const setCategory = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set("category", value);
    else next.delete("category");
    setSearchParams(next, { replace: true });
  };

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

  const scrolledHash = useRef("");
  const pinnedSection = useRef<string | null>(null);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const revealSection = (category: string) => {
    setSectionOpen((current) => {
      const next = sectionForJump(category, filtering, current, readSectionOpen(category));
      if (next !== current) writeSectionOpen(category, true);
      return next;
    });
  };
  const jumpTo = (category: string) => {
    const id = templateSectionId(category);
    revealSection(category);
    pinnedSection.current = id;
    setActiveSection(id);
    scrolledHash.current = id;
    window.history.replaceState(null, "", `#${id}`);
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
  };
  useEffect(() => {
    if (loading) return;
    const id = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (!id || scrolledHash.current === id) return;
    const category = TEMPLATE_CATEGORIES.find((item) => templateSectionId(item) === id);
    if (category) revealSection(category);
    const target = document.getElementById(id);
    if (!target) return;
    pinnedSection.current = id;
    setActiveSection(id);
    target.scrollIntoView({ block: "start" });
    scrolledHash.current = id;
  }, [loading, location.hash]);
  useEffect(() => {
    if (loading) return;
    const onScroll = () => {
      if (pinnedSection.current) {
        setActiveSection(pinnedSection.current);
        return;
      }
      const cards = TEMPLATE_CATEGORIES.flatMap((category) => {
        const node = document.getElementById(templateSectionId(category));
        if (!(node instanceof HTMLElement)) return [];
        return [{ id: templateSectionId(category), top: node.getBoundingClientRect().top }];
      });
      const scrolling = document.scrollingElement ?? document.documentElement;
      const top = window.scrollY || scrolling.scrollTop;
      const max = Math.max(0, scrolling.scrollHeight - window.innerHeight);
      const next = chooseSpySection(cards, 24, { top, max });
      if (next) setActiveSection(next);
    };
    const release = () => {
      pinnedSection.current = null;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", release, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", release);
    };
  }, [loading]);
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

  return (
    <WorkspaceShell docs="templates" width={sidebar} sidebar={<WorkspaceSidebar />}>
    <div className="reference-layout">
      <header className="reference-top">
        <div className="reference-top-left">
          <h1>Template gallery</h1>
        </div>
        <HeaderActions className="reference-top-actions header-actions" docs="templates" backToDashboard />
      </header>

      <main className="template-main">
        <p className="template-intro">
          Pick a starter. Use template on a diagram copies it into a folder you choose and opens
          that copy. A cable map template opens as an unsaved draft in the cable editor and does
          not create a .mmd file. A circuit inventory, change runbook, rack elevation, or IP and VLAN plan
          template creates a new file of that kind in the folder you choose. The original stays in the gallery.
        </p>
        {error || unknownTemplate ? (
          <div className="error-banner">{error || "That template is not available."}</div>
        ) : null}

        <div className="template-toolbar">
          <div className="search-box">
            <span aria-hidden="true">⌕</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, description, tags, category, or type"
              aria-label="Search templates"
            />
          </div>
          <label className="template-select">
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">
              <option value="">All</option>
              {TEMPLATE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="template-select">
            Diagram type
            <select
              value={diagramType}
              onChange={(event) => setDiagramType(event.target.value)}
              aria-label="Filter by diagram type"
            >
              <option value="">All</option>
              {types.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="template-select">
            Tag
            <select value={tag} onChange={(event) => setTag(event.target.value)} aria-label="Filter by tag">
              <option value="">All</option>
              {tags.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <div className="tree-fold-control" role="group" aria-label="Template sections">
            <button
              type="button"
              className="tree-fold-button"
              disabled={sections.length === 0}
              onClick={() => {
                const next = foldSections(sections.map((section) => section.category), true, sectionOpen);
                setSectionOpen(next);
                for (const section of sections) writeSectionOpen(section.category, true);
              }}
            >
              Expand all
            </button>
            <button
              type="button"
              className="tree-fold-button"
              disabled={sections.length === 0}
              onClick={() => {
                const next = foldSections(sections.map((section) => section.category), false, sectionOpen);
                setSectionOpen(next);
                for (const section of sections) writeSectionOpen(section.category, false);
              }}
            >
              Collapse all
            </button>
          </div>
        </div>
        {!loading && !filtering ? (
          <nav className="settings-nav-links template-category-links" aria-label="Template categories">
            {TEMPLATE_CATEGORIES.map((item) => {
              const id = templateSectionId(item);
              return (
                <a
                  key={item}
                  href={`#${id}`}
                  aria-current={activeSection === id ? "true" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    jumpTo(item);
                  }}
                >
                  {item}
                </a>
              );
            })}
          </nav>
        ) : null}
        {loading ? <p>Loading templates…</p> : null}
        {!loading && sections.length === 0 ? (
          <div className="empty-state">No templates match that search.</div>
        ) : null}
        {!loading
          ? sections.map((section) => {
              const storedOpen = readSectionOpen(section.category);
              const open = sectionIsOpen(section.category, filtering, sectionOpen, storedOpen);
              const sectionId = templateSectionId(section.category);
              return (
                <section
                  key={section.category}
                  className={`template-section${activeSection === sectionId ? " is-active" : ""}`}
                  id={sectionId}
                  aria-labelledby={`${sectionId}-title`}
                >
                  <div className="template-section-head">
                    <button
                      type="button"
                      className="tree-chevron"
                      aria-expanded={open}
                      aria-controls={`${sectionId}-cards`}
                      onClick={() => {
                        const next = !open;
                        setSectionOpen((current) => ({ ...current, [section.category]: next }));
                        writeSectionOpen(section.category, next);
                      }}
                    >
                      <span className="visually-hidden">{open ? "Collapse" : "Expand"} {section.category}</span>
                    </button>
                    <h2 id={`${sectionId}-title`}>
                      {section.category} ({section.templates.length})
                    </h2>
                  </div>
                  {open ? (
                    <div id={`${sectionId}-cards`}>
                      {section.templates.length === 0 ? (
                        <div className="template-empty">
                          <span className="template-empty-icon" aria-hidden="true">
                            □
                          </span>
                          <p>No templates here yet</p>
                          {section.category === "User created" ? (
                            <p>Open a diagram, cable map, circuit inventory, change runbook, rack elevation, or IP and VLAN plan and choose Create as template to add one here.</p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="card-grid">
                          {section.templates.map((template) => (
                            <article className="card template-card" key={galleryKey(template)}>
                              {template.kind !== "diagram" ? (
                                <div className="card-thumb cable-template-preview">
                                  {template.preview[1] ? <p>{template.preview[1]}</p> : null}
                                </div>
                              ) : (
                                <SourceThumbnail id={template.id} source={template.source} cacheKey={template.cacheKey} />
                              )}
                              <div className="card-body">
                                <h3>{template.title}</h3>
                                <p className="card-description">
                                  {template.malformed
                                    ? template.error || "This template could not be read."
                                    : template.description}
                                </p>
                                <p className="template-meta">
                                  {template.kind !== "diagram" ? (
                                    <>
                                      <span>{template.preview[0]}</span>
                                      {template.preview[2] ? (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span>{template.preview[2]}</span>
                                        </>
                                      ) : null}
                                    </>
                                  ) : (
                                    <>
                                      <span>{template.category || "General"}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{template.diagramType}</span>
                                    </>
                                  )}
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
                                <div className="card-actions">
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
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </section>
              );
            })
          : null}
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
