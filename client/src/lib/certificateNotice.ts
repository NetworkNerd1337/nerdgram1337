import type { HttpsExpiry } from "../types";

const DISMISS_KEY = "nerdgram.certificate.dismissed";
/** Used when the browser refuses storage. */
let dismissedHere = "";

/** One check of one certificate. The next check has a new time, so a dismissed notice comes back. */
function checkId(expiry: HttpsExpiry): string {
  return `${expiry.warning?.fingerprint ?? ""} ${expiry.checkedAt}`;
}

export function isCertificateNoticeDismissed(expiry: HttpsExpiry): boolean {
  const id = checkId(expiry);
  if (dismissedHere === id) return true;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === id;
  } catch {
    return false;
  }
}

export function dismissCertificateNotice(expiry: HttpsExpiry): void {
  dismissedHere = checkId(expiry);
  try {
    window.localStorage.setItem(DISMISS_KEY, dismissedHere);
  } catch {
    // A private window can refuse storage. It stays hidden until this page is loaded again.
  }
}

export function certificateNoticeText(expiry: HttpsExpiry): string | null {
  const { warning } = expiry;
  if (!warning) return null;
  const state = warning.expired
    ? "The HTTPS certificate has expired. Browsers show a warning until it is replaced."
    : warning.daysLeft === 0
      ? "The HTTPS certificate expires today."
      : `The HTTPS certificate expires in ${warning.daysLeft} ${warning.daysLeft === 1 ? "day" : "days"}.`;
  const next = warning.autoRenewFailed
    ? expiry.local
      ? "Automatic renewal did not work. Settings says why."
      : "Automatic renewal did not work. Settings on the NerdGram machine says why."
    : warning.source === "environment"
      ? "Replace the certificate files to renew it."
      : expiry.local
        ? "Renew or replace it in Settings."
        : "It can be renewed on the NerdGram machine.";
  return `${state} ${next}`;
}
