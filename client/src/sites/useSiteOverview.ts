import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { SiteDocument } from "../../../server/src/sites/model.ts";
import type { SiteOverview } from "../../../server/src/sites/page.ts";
import { onLibraryChange } from "../lib/libraryChange";

/** Wait after a change to the package before the page is worked out again. */
const CHANGE_WAIT_MS = 300;
/** How often an open page looks for newer versions of its documents. */
const REFRESH_MS = 20_000;

/**
 * What the site page shows, read again when the package's links or site name
 * change, when the window gets the focus back, and now and then while the page
 * is visible, so a document saved in another window or pulled by Git sync
 * shows here. Only the view changes. The package being edited is not touched.
 */
export function useSiteOverview(path: string, doc: SiteDocument | null) {
  const [overview, setOverview] = useState<SiteOverview | null>(null);
  const [cablePreviews, setCablePreviews] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const latest = useRef({ path, doc });
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    latest.current = { path, doc };
  });

  const load = useCallback(async () => {
    const { path: file, doc: document } = latest.current;
    if (!document) return;
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    try {
      const maps = document.links.some((link) => link.path.toLowerCase().endsWith(".cablemap.json"));
      const [next, listed] = await Promise.all([
        api.siteOverview(file, document, abort.signal),
        maps ? api.listCableMaps().catch(() => null) : Promise.resolve(null),
      ]);
      if (abort.signal.aborted) return;
      setOverview(next);
      if (listed) setCablePreviews(new Map(listed.maps.flatMap((map) => (map.preview ? [[map.path, map.preview] as const] : []))));
      setError("");
      setRevision((value) => value + 1);
    } catch (err) {
      if (abort.signal.aborted) return;
      setError(err instanceof Error ? err.message : "The linked documents could not be read.");
    }
  }, []);

  // Everything the page is worked out from. A new address or note changes nothing on it.
  const key = doc ? JSON.stringify([doc.links, doc.fields.siteName, doc.fields.address, doc.fields.contact, doc.fields.contactDetails]) : "";
  const first = useRef(true);
  useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(() => void load(), first.current ? 0 : CHANGE_WAIT_MS);
    first.current = false;
    return () => window.clearTimeout(timer);
  }, [key, load, path]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const stop = onLibraryChange(refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      stop();
      request.current?.abort();
    };
  }, [load]);

  return { overview, cablePreviews, error, revision, reload: load };
}
