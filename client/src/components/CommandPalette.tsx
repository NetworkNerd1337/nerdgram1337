import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  collectCommands,
  EMPTY_COMMAND_HOST,
  formatShortcut,
  isPaletteShortcut,
  type CommandContext,
  type CommandHostInput,
  type PaletteCommand,
} from "../lib/commands";
import { api } from "../api";
import { DialogHeader } from "./DialogHeader";
import { searchDiagrams } from "../lib/diagramSearch";
import { paletteValueHits, wantsValueFind, type PaletteValueHit } from "../lib/valueFindMatches";
import {
  cableGalleryCards,
  circuitGalleryCards,
  runbookGalleryCards,
  racksGalleryCards,
  ipPlanGalleryCards,
  userCircuitGalleryCards,
  userRunbookGalleryCards,
  userRacksGalleryCards,
  userIpPlanGalleryCards,
} from "../lib/cableGallery";
import { syncTemplateCommands } from "../lib/templateCommands";
import type { DiagramSearchHit } from "../types";
import "../lib/builtinCommands";
import "../lib/presentCommands";
import "../lib/syncCommands";
import "../lib/updateCommands";
import "../lib/shortcutCommands";
import { requestCableLeave } from "../lib/cableLeave";
import { HighlightedText } from "./HighlightedText";
import { PaletteContext, usePaletteControls, type PaletteControls } from "./commandPaletteContext";

const NO_HITS: DiagramSearchHit[] = [];
const NO_VALUES: PaletteValueHit[] = [];

function shortcutMac(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

export function CommandsButton() {
  const { openPalette } = usePaletteControls();
  const label = shortcutMac() ? "⌘K" : "Ctrl+K";
  return (
    <button
      type="button"
      className="btn btn-ghost commands-button"
      onClick={openPalette}
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
    >
      Commands
      <span className="kbd" aria-hidden="true">
        {label}
      </span>
    </button>
  );
}

export function CommandPaletteRoot({ children }: { children: ReactNode }) {
  const navigateRaw = useNavigate();
  const navigate = (to: string) => {
    if (!requestCableLeave(to)) return;
    navigateRaw(to);
  };
  const hostRef = useRef<CommandHostInput>(EMPTY_COMMAND_HOST);
  const [open, setOpen] = useState(false);
  const [templateEpoch, setTemplateEpoch] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const savedCables =
      typeof api.cableTemplates === "function"
        ? api.cableTemplates().catch(() => ({ templates: [] }))
        : Promise.resolve({ templates: [] as Awaited<ReturnType<typeof api.cableTemplates>>["templates"] });
    const savedCircuits =
      typeof api.circuitTemplates === "function"
        ? api.circuitTemplates().catch(() => ({ templates: [] }))
        : Promise.resolve({ templates: [] as Awaited<ReturnType<typeof api.circuitTemplates>>["templates"] });
    const savedRunbooks =
      typeof api.runbookTemplates === "function"
        ? api.runbookTemplates().catch(() => ({ templates: [] }))
        : Promise.resolve({ templates: [] as Awaited<ReturnType<typeof api.runbookTemplates>>["templates"] });
    const savedRacks =
      typeof api.racksTemplates === "function"
        ? api.racksTemplates().catch(() => ({ templates: [] }))
        : Promise.resolve({ templates: [] as Awaited<ReturnType<typeof api.racksTemplates>>["templates"] });
    const savedIpPlans =
      typeof api.ipPlanTemplates === "function"
        ? api.ipPlanTemplates().catch(() => ({ templates: [] }))
        : Promise.resolve({ templates: [] as Awaited<ReturnType<typeof api.ipPlanTemplates>>["templates"] });
    void Promise.all([
      api.templates().catch(() => ({ templates: [] })),
      savedCables,
      savedCircuits,
      savedRunbooks,
      savedRacks,
      savedIpPlans,
    ])
      .then(([result, cable, circuit, runbook, racks, ipPlans]) => {
        if (cancelled) return;
        syncTemplateCommands([
          ...result.templates,
          ...cableGalleryCards().map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            category: item.category,
            diagramType: item.diagramType,
            tags: item.tags,
            kind: "cable" as const,
          })),
          ...cable.templates.map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            category: "Cable maps",
            diagramType: "Cable map",
            tags: item.tags,
            kind: "cable" as const,
          })),
          ...[...circuitGalleryCards(), ...userCircuitGalleryCards(circuit.templates)].map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            category: item.category,
            diagramType: item.diagramType,
            tags: item.tags,
            kind: "circuit" as const,
          })),
          ...[...runbookGalleryCards(), ...userRunbookGalleryCards(runbook.templates)].map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            category: item.category,
            diagramType: item.diagramType,
            tags: item.tags,
            kind: "runbook" as const,
          })),
          ...[...racksGalleryCards(), ...userRacksGalleryCards(racks.templates)].map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            category: item.category,
            diagramType: item.diagramType,
            tags: item.tags,
            kind: "racks" as const,
          })),
          ...[...ipPlanGalleryCards(), ...userIpPlanGalleryCards(ipPlans.templates)].map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            category: item.category,
            diagramType: item.diagramType,
            tags: item.tags,
            kind: "ipplan" as const,
          })),
        ]);
        setTemplateEpoch((value) => value + 1);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const openPalette = useMemo(() => () => setOpen(true), []);
  const setHost = useMemo(() => {
    return (input: CommandHostInput) => {
      hostRef.current = input;
    };
  }, []);
  const controls = useMemo<PaletteControls>(() => ({ setHost, openPalette }), [openPalette, setHost]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return;
      if (document.body.dataset.presenting === "true") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen((current) => !current);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <PaletteContext.Provider value={controls}>
      {children}
      {open ? (
        <CommandPaletteDialog
          epoch={templateEpoch}
          buildContext={(query) => ({ ...hostRef.current, query, navigate })}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </PaletteContext.Provider>
  );
}

function CommandPaletteDialog({
  buildContext,
  epoch,
  onClose,
}: {
  buildContext: (query: string) => CommandContext;
  epoch: number;
  onClose: () => void;
}) {
  const titleId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<DiagramSearchHit[]>([]);
  const [hitQuery, setHitQuery] = useState("");
  const [values, setValues] = useState<{ query: string; hits: PaletteValueHit[] }>({ query: "", hits: NO_VALUES });
  const mac = shortcutMac();
  const trimmedQuery = query.trim();
  const diagramHits = trimmedQuery && hitQuery === trimmedQuery ? hits : NO_HITS;
  const valueHits = trimmedQuery && values.query === trimmedQuery ? values.hits : NO_VALUES;
  const results = useMemo(() => {
    void epoch;
    return collectCommands({ ...buildContext(query), diagramHits, valueHits });
  }, [buildContext, query, diagramHits, valueHits, epoch]);

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchDiagrams(q, { signal: controller.signal }).then(
        (result) => {
          if (controller.signal.aborted) return;
          setHits(result.hits);
          setHitQuery(q);
        },
        () => {
          if (controller.signal.aborted) return;
          setHits([]);
          setHitQuery(q);
        },
      );
      if (!wantsValueFind(q, false)) return;
      // A failed value search leaves the commands and the diagram results as they are.
      void Promise.resolve()
        .then(() => api.findValue(q, { signal: controller.signal }))
        .then(
          (result) => {
            if (!controller.signal.aborted) setValues({ query: q, hits: paletteValueHits(result) });
          },
          () => undefined,
        );
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);
  const activeIndex = results.length === 0 ? 0 : Math.min(active, results.length - 1);
  const activeId = results[activeIndex] ? `${listId}-option-${activeIndex}` : undefined;

  useEffect(() => {
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => {
      restoreFocus.current?.focus();
    };
  }, []);

  useEffect(() => {
    const node = document.getElementById(activeId ?? "");
    node?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    const ctx = buildContext(query);
    onClose();
    queueMicrotask(() => {
      void command.run(ctx);
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => Math.min(results.length - 1, current + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(0, current - 1));
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setActive(Math.max(0, results.length - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      run(results[activeIndex]);
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <DialogHeader title="Commands" titleId={titleId} heading="h2" onClose={onClose} />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-label="Search commands"
          placeholder="Search commands, diagrams, and values"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
        />
        <div className="sr-only" aria-live="polite">
          {results.length === 0
            ? "No matching commands"
            : `${results.length} command${results.length === 1 ? "" : "s"}`}
        </div>
        <ul id={listId} role="listbox" aria-label="Commands">
          {results.length === 0 ? (
            <li className="palette-empty">No matching commands</li>
          ) : (
            results.map((command, index) => (
              <li key={command.id} role="presentation">
                <button
                  type="button"
                  id={`${listId}-option-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={index === activeIndex ? "active" : ""}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => run(command)}
                >
                  <span>
                    <span className="palette-title">{command.title}</span>
                    {command.section ? <span className="palette-section">{command.section}</span> : null}
                    {command.detail ? (
                      <span className="palette-detail">
                        <HighlightedText
                          text={command.detail}
                          start={command.matchStart ?? 0}
                          length={command.matchLength ?? 0}
                        />
                      </span>
                    ) : null}
                  </span>
                  {command.shortcut ? (
                    <span className="kbd">{formatShortcut(command.shortcut, mac)}</span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
