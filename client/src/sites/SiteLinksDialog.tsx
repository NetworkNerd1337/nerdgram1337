import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { LinkPair, SiteCrossLink, SiteLinkResult } from "../../../server/src/sites/crossLinks.ts";
import { linkName, SITE_LINK_INFO, siteLinkKind } from "../../../server/src/sites/model.ts";
import { api } from "../api";
import { Modal } from "../components/Modal";
import { libraryEditHref } from "../lib/circuitPaths";
import type { SiteDocument } from "../../../server/src/sites/model.ts";
import { linkKey } from "./linkNotice";

function kindWord(path: string): string {
  const kind = siteLinkKind(path);
  const one = kind ? SITE_LINK_INFO[kind].one : "";
  return one.charAt(0).toUpperCase() + one.slice(1);
}

function count(value: number, one: string): string {
  return `${value} ${one}${value === 1 ? "" : "s"}`;
}

/** What linking did: the links made, what was skipped, and what the checks find now. */
function SiteLinksResult({ result, names, onClose }: { result: SiteLinkResult; names: ReadonlyMap<string, string>; onClose: () => void }) {
  const nameOf = (path: string) => names.get(path) ?? linkName(path);
  return (
    <Modal
      title={result.linked.length > 0 ? `Made ${count(result.linked.length, "link")}` : "No document was changed"}
      confirmLabel="Close"
      showCancel={false}
      className="device-rename-dialog site-links-dialog"
      onClose={onClose}
      onConfirm={onClose}
    >
      {result.linked.length > 0 ? (
        <section className="ipplan-used-change" aria-label="Linked">
          <p className="ipplan-used-title">Linked</p>
          <ul className="site-links-list">
            {result.linked.map((link) => (
              <li key={linkKey(link)}>
                {nameOf(link.from)} to {nameOf(link.to)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {result.skipped.length > 0 ? (
        <section className="ipplan-used-change" aria-label="Skipped">
          <p className="ipplan-used-title">Skipped</p>
          <ul className="site-links-list">
            {result.skipped.map((item) => (
              <li key={`${item.path}\n${item.reason}`}>
                <strong>{nameOf(item.path)}.</strong> {item.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {result.linked.length > 0 ? (
        <section className="ipplan-used-change" aria-label="Problems the checks find now">
          <p className="ipplan-used-title">Problems the checks find now</p>
          {result.problems.length > 0 ? (
            <ul className="site-links-list">
              {result.problems.map((item) => (
                <li key={item.path}>
                  <Link to={libraryEditHref(item.path)}>{item.name}</Link>: {count(item.count, "problem")}
                </li>
              ))}
            </ul>
          ) : (
            <p className="site-links-none">None. The linked documents agree.</p>
          )}
        </section>
      ) : null}
    </Modal>
  );
}

/**
 * Lists the links that documents in a package could have to each other, and
 * makes the checked ones. Links are grouped by the document they are saved
 * in. Nothing is written before Link documents.
 */
export function SiteLinksDialog({
  doc,
  unlinked,
  onLinked,
  onClose,
}: {
  doc: SiteDocument;
  unlinked: readonly SiteCrossLink[];
  /** Documents were changed, so the page has to be read again. */
  onLinked: () => void;
  onClose: () => void;
}) {
  // The page reads its documents again now and then. The list stays as it was when it was opened.
  const [links] = useState(unlinked);
  const [picked, setPicked] = useState(() => new Set(links.filter((link) => link.suggested).map(linkKey)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SiteLinkResult | null>(null);
  const names = useMemo(() => new Map(links.flatMap((link) => [[link.from, link.fromName] as const, [link.to, link.toName] as const])), [links]);
  const groups = useMemo(() => {
    const byDocument = new Map<string, SiteCrossLink[]>();
    for (const link of links) byDocument.set(link.from, [...(byDocument.get(link.from) ?? []), link]);
    return [...byDocument.values()];
  }, [links]);

  const toggle = (link: LinkPair, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(linkKey(link));
      else next.delete(linkKey(link));
      return next;
    });

  const apply = async () => {
    setBusy(true);
    setError("");
    try {
      const chosen = links.filter((link) => picked.has(linkKey(link))).map(({ from, to }) => ({ from, to }));
      setResult(await api.linkSiteDocuments(doc, chosen));
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link the documents.");
    } finally {
      setBusy(false);
    }
  };

  if (result) return <SiteLinksResult result={result} names={names} onClose={onClose} />;
  return (
    <Modal
      title="Review links"
      confirmLabel={busy ? "Linking…" : "Link documents"}
      confirmDisabled={busy || picked.size === 0}
      className="device-rename-dialog site-links-dialog"
      onClose={onClose}
      onConfirm={() => void apply()}
    >
      <p className="dialog-note">
        Documents check each other only when one links the other. Each checked link is saved in the document named above it, which keeps a
        revision in History. A document someone is editing is skipped and named. The site package is not changed.
      </p>
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}
      {groups.map((group) => {
        const from = group[0]!;
        return (
          <section key={from.from} className="ipplan-used-change" aria-label={`Links saved in ${from.fromName}`}>
            <div className="device-rename-text">
              <p className="ipplan-used-title">Saved in {from.fromName}</p>
              <span className="device-rename-detail">{kindWord(from.from)}</span>
              <span className="cable-path">{from.from}</span>
            </div>
            <ul className="device-rename-list">
              {group.map((link) => (
                <li key={link.to}>
                  <label className="device-rename-option">
                    <input type="checkbox" checked={picked.has(linkKey(link))} onChange={(event) => toggle(link, event.target.checked)} />
                    <span className="device-rename-text">
                      <span className="device-rename-name">Link to {link.toName}</span>
                      <span className="device-rename-detail">
                        {kindWord(link.to)} · {link.match}
                      </span>
                      <span className="device-rename-detail">Checks: {link.checks}</span>
                      {link.reason ? <span className="site-links-reason">{link.reason}</span> : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Modal>
  );
}
