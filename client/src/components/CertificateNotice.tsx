import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { certificateNoticeText, dismissCertificateNotice, isCertificateNoticeDismissed } from "../lib/certificateNotice";
import type { HttpsExpiry } from "../types";

/** The server keeps its answer for 12 hours, so asking for it is cheap. A dashboard left open asks once an hour. */
const ASK_MS = 60 * 60 * 1000;

function DashboardNotice() {
  const [expiry, setExpiry] = useState<HttpsExpiry | null>(null);
  const [, setDismissed] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const ask = () => {
      if (document.visibilityState === "hidden") return;
      api.httpsExpiry().then(
        (next) => {
          if (!cancelled) setExpiry(next);
        },
        // The dashboard has its own message when the server cannot be reached.
        () => undefined,
      );
    };
    ask();
    const timer = window.setInterval(ask, ASK_MS);
    window.addEventListener("focus", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);

  const text = expiry && !isCertificateNoticeDismissed(expiry) ? certificateNoticeText(expiry) : null;
  return (
    // Always present, so a screen reader hears the message when it arrives.
    <div role="status">
      {expiry && text ? (
        <div className="data-health-banner certificate-notice">
          <p>{text}</p>
          <span className="data-health-banner-actions">
            <Link className="btn btn-ghost" to="/settings#https">HTTPS settings</Link>
            <button
              type="button"
              className="btn btn-ghost"
              aria-label="Dismiss until the next check"
              title="Dismiss until the next check"
              onClick={() => {
                dismissCertificateNotice(expiry);
                setDismissed((count) => count + 1);
              }}
            >
              ×
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The certificate that is about to end, on the dashboard only. */
export function CertificateNotice() {
  const { pathname } = useLocation();
  return pathname === "/" ? <DashboardNotice /> : null;
}
