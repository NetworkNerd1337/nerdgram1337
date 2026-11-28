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
        <legend className="sr-only">Auto-refresh</legend>
        <div
          className="auto-refresh-options"
          role="radiogroup"
          aria-labelledby="dashboard-auto-refresh-label"
          onMouseEnter={(event) => {
            const ago = updatedAgoLabel(Date.now(), updatedAt);
            if (ago) event.currentTarget.title = ago;
            else event.currentTarget.removeAttribute("title");
          }}
        >
          <span
            id="dashboard-auto-refresh-label"
            className="auto-refresh-label"
            title="Auto-refresh the diagram list. Off by default; saved in this browser."
          >
            <svg className="auto-refresh-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.4 8a5.4 5.4 0 1 1-1.5-3.7M13.5 2.6v3.1H10.4"
              />
            </svg>
            <span className="auto-refresh-label-text">Auto-refresh</span>
          </span>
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
