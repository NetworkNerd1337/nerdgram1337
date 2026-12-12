export function DashboardBanner({
  tone,
  text,
  onDismiss,
}: {
  tone: "warning" | "info" | "error";
  text: string;
  onDismiss: () => void;
}) {
  const className = tone === "info" ? "status-banner banner-row" : "error-banner banner-row";
  return (
    <div className={className} role="status">
      <p>{text}</p>
      <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={onDismiss}>
        ×
      </button>
    </div>
  );
}
