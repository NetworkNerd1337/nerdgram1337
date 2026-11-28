import {
  REFRESH_CHOICES,
  updatedAgoLabel,
  type RefreshChoice,
} from "../lib/dashboardRefresh";

export function DashboardAutoRefresh({
  choice,
  onChange,
  updatedAt,
  note,
}: {
  choice: RefreshChoice;
  onChange: (choice: RefreshChoice) => void;
  updatedAt: number | null;
  note: string | null;
}) {
  return (
    <div className="auto-refresh">
      <fieldset>
        <legend>Auto-refresh</legend>
        <div
          className="auto-refresh-options"
          role="radiogroup"
          aria-label="Auto-refresh"
          onMouseEnter={(event) => {
            const ago = updatedAgoLabel(Date.now(), updatedAt);
            if (ago) event.currentTarget.title = ago;
            else event.currentTarget.removeAttribute("title");
          }}
        >
          {REFRESH_CHOICES.map((item) => (
            <label key={item.id} className={choice === item.id ? "active" : ""}>
              <input
                type="radio"
                name="dashboard-auto-refresh"
                value={item.id}
                checked={choice === item.id}
                onChange={() => onChange(item.id)}
              />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>
      {note ? <p className="auto-refresh-note">{note}</p> : null}
    </div>
  );
}
