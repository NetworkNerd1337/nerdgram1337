import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { siteEditHref } from "../lib/sitePaths";
import type { SiteUse } from "../../../server/src/sites/model.ts";

/** The site packages that link this document. Shows nothing when there are none. */
export function SiteUses({ path, usage }: { path: string; /** What the panel around it read. A new value reads the packages again. */ usage?: unknown }) {
  const [found, setFound] = useState<{ path: string; sites: SiteUse[] } | null>(null);
  useEffect(() => {
    if (!path || typeof api.siteUses !== "function") return;
    let dead = false;
    void api.siteUses(path).then(
      (result) => {
        if (!dead) setFound({ path, sites: result.sites });
      },
      () => undefined,
    );
    return () => {
      dead = true;
    };
  }, [path, usage]);
  const sites = found && found.path === path ? found.sites : [];
  if (sites.length === 0) return null;
  return (
    <section className="runbook-group" aria-label="Site packages">
      <h3 className="runbook-group-title">Site packages</h3>
      <p className="cable-hint">{sites.length === 1 ? "1 site package links" : `${sites.length} site packages link`} this document.</p>
      <ul className="ipplan-use-list" data-testid="site-uses">
        {sites.map((site) => (
          <li key={site.path}>
            <Link to={siteEditHref(site.path)}>{site.name}</Link>
            <span className="cable-path">{site.path}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
