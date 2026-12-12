import { mergeCableMap, mergeKindLabel } from "../lib/cableMerge";

export function CableMergedDiff({ fromSource, toSource }: { fromSource: string; toSource: string }) {
  const merged = mergeCableMap(fromSource, toSource);
  if (!merged) {
    return <p className="diff-note">This revision is not a cable map schedule.</p>;
  }
  return (
    <div className="cable-merged-view" aria-label="Merged cable map">
      {merged.fields.length > 0 ? (
        <ul className="cable-merged-fields">
          {merged.fields.map((item) => (
            <li key={item.id} className={`is-${item.kind}`}>
              <span className="cable-merged-kind">{mergeKindLabel(item.kind)}</span>
              <span className="cable-merged-field">{item.label}</span>
              <span>{shown(item.kind === "remove" ? item.from : item.to)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {merged.runs.length === 0 ? (
        <p className="diff-note">No schedule rows.</p>
      ) : (
        <div className="cable-merged-scroll">
          <table className="cable-merged">
            <thead>
              <tr>
                <th scope="col">Change</th>
                {merged.columns.map((column) => (
                  <th key={column.id} scope="col">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {merged.runs.map((run) => (
                <tr key={run.id} className={`cable-merged-row is-${run.kind}`}>
                  <th scope="row">{mergeKindLabel(run.kind)}</th>
                  {run.cells.map((cell) => (
                    <td key={cell.id} className={cell.changed ? "is-cell-changed" : undefined}>
                      {cell.text || " "}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function shown(value: string): string {
  return value || "none";
}
