import type { LayerCatalog, LayerChoice } from "../../../server/src/diagramLayers.ts";
import { lensAvailable, lensById, LENSES, type LensId } from "../lib/lenses";
import type { ViewGroup } from "../lib/viewPicker";
import { ViewPicker } from "./ViewPicker";

/**
 * The Lens title, the lens buttons, the label hint, and the View picker. The
 * editor preview and the topology view both draw this row, so it looks and
 * works the same in both. The caller wraps it in `.lens-row`.
 */
export function LensRow({
  catalog,
  lens,
  hint,
  viewOptions,
  current,
  onLens,
  onView,
}: {
  catalog: LayerCatalog;
  lens: LensId;
  /** The text beside the buttons. */
  hint: string;
  viewOptions: readonly ViewGroup[];
  /** The view in effect, the lens's own or a finer one. */
  current: LayerChoice;
  onLens: (id: LensId) => void;
  /** A finer view, or null to go back to the lens's own view. */
  onView: (choice: LayerChoice | null) => void;
}) {
  return (
    <>
      <span className="lens-title" aria-hidden="true">
        Lens
      </span>
      <div className="lens-switch" role="group" aria-label="Lens">
        {LENSES.map((item) => {
          const available = lensAvailable(item.id, catalog);
          const active = item.id === lens;
          return (
            <button
              key={item.id}
              type="button"
              className={`lens-option${active ? " is-active" : ""}`}
              aria-pressed={active}
              data-lens={item.id}
              disabled={!available}
              title={available ? item.title : item.emptyTitle}
              onClick={() => {
                if (available) onLens(item.id);
              }}
            >
              <span className={`lens-dot lens-dot-${item.id}`} aria-hidden="true" />
              {item.name}
            </button>
          );
        })}
      </div>
      <span className="lens-hint" data-testid="lens-hint" title={hint}>
        {hint}
      </span>
      {viewOptions.length > 0 ? <ViewPicker groups={viewOptions} current={current} lensName={lensById(lens).name} onPick={onView} /> : null}
    </>
  );
}
