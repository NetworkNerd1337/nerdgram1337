import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSettingsCards } from "../lib/settingsCardModel";
import { dismissSyncNetwork, isSyncNetworkDismissed } from "../lib/syncNetwork";
import { SYNC_NETWORK_ID, SYNC_NETWORK_PATH } from "../lib/syncSummary";
import type { NetworkAccess } from "../types";
import { DocsLink } from "./DocsLink";

const GUIDE = "/docs/docs/github-sync.md#when-nerdgram-is-open-to-a-network";
/** More than this is a list to read, not an address to recognize. */
const SHOWN = 2;

function WarningIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 3.8 2.8 19.6h18.4zM12 10v4.6M12 17.1v.1" />
    </svg>
  );
}

function Addresses({ access }: { access: NetworkAccess }) {
  const { addresses } = access;
  if (addresses.length === 0) return <>every network address of this computer</>;
  const more = addresses.length - SHOWN;
  return (
    <>
      {addresses.slice(0, SHOWN).map((address, index) => (
        <span key={address}>
          {index > 0 ? (more > 0 ? ", " : " and ") : null}
          <code>{address}</code>
        </span>
      ))}
      {more > 0 ? ` and ${more} more` : null}
    </>
  );
}

/** True while the sidebar card is to be highlighted. `dismiss` lasts until the address changes. */
export function useSyncNetworkNotice(access: NetworkAccess | null): { show: boolean; dismiss: () => void } {
  const [, setDismissed] = useState(0);
  return {
    show: access !== null && !isSyncNetworkDismissed(access),
    dismiss: () => {
      if (access) dismissSyncNetwork(access);
      setDismissed((count) => count + 1);
    },
  };
}

/** The short notice at the top of the Git sync card in the sidebar. */
export function SyncNetworkBrief({ access, place, onDismiss }: { access: NetworkAccess; place: string; onDismiss: () => void }) {
  return (
    <div className="sync-panel-network" data-testid="sync-network-brief">
      <div className="sync-panel-network-head">
        <WarningIcon />
        <strong>Open to a network</strong>
        <button
          type="button"
          className="banner-dismiss"
          aria-label="Dismiss until the address changes"
          title="Dismiss until the address changes"
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
      <p>
        NerdGram can be opened at <Addresses access={access} />. Changes made from there are sent to {place} too.
      </p>
      <Link to={SYNC_NETWORK_PATH}>See what this allows</Link>
    </div>
  );
}

function HowToClose({ access, docker }: { access: NetworkAccess; docker: boolean }) {
  if (docker) {
    // The published port and the port in the container are the same number.
    const port = window.location.port || "8787";
    return (
      <p>
        In <code>compose.yaml</code>, publish the port as <code>127.0.0.1:{port}:{port}</code> and remove the values of{" "}
        <code>NERDGRAM_ALLOWED_HOSTS</code> and <code>NERDGRAM_CORS_ORIGINS</code>, also from <code>.env</code>. Then run{" "}
        <code>docker compose up -d</code>.
      </p>
    );
  }
  if (access.source === "allowed-hosts") {
    return (
      <p>
        <code>NERDGRAM_ALLOWED_HOSTS</code> lets a proxy on this computer pass on requests for that name. Remove the
        variable, then restart NerdGram.
      </p>
    );
  }
  if (access.source === "host-env") {
    return (
      <p>
        <code>HOST</code> is set where NerdGram starts. Remove it, or set it to <code>127.0.0.1</code>, then restart NerdGram.
      </p>
    );
  }
  return (
    <p>
      Under <Link to="/settings#host">Address and port</Link>, save <code>127.0.0.1</code>, then restart NerdGram.
    </p>
  );
}

/** The full notice, first in the Git sync card in Settings. The sidebar links to it. */
export function SyncNetworkNotice({ access, place, docker }: { access: NetworkAccess; place: string; docker: boolean }) {
  const { hash, key } = useLocation();
  const cards = useSettingsCards();
  const focusCard = cards?.focus;
  const open = cards?.isOpen("github-sync") ?? true;
  const notice = useRef<HTMLDivElement>(null);
  const arrived = useRef<string | null>(null);
  const linked = hash === `#${SYNC_NETWORK_ID}`;
  useEffect(() => {
    if (linked) focusCard?.("github-sync");
  }, [linked, key, focusCard]);
  // A closed card cannot take focus, so this waits until it is open, and runs once for each visit.
  useEffect(() => {
    if (!linked || !open || arrived.current === key) return;
    arrived.current = key;
    notice.current?.focus({ preventScroll: true });
  }, [linked, open, key]);

  return (
    <div className="sync-network" id={SYNC_NETWORK_ID} ref={notice} tabIndex={-1} role="group" aria-labelledby="sync-network-heading" data-testid="sync-network">
      <WarningIcon />
      <div className="sync-network-text">
        <h3 id="sync-network-heading">NerdGram is open to a network, and Git sync is on</h3>
        <p>
          It can be opened at <Addresses access={access} />. NerdGram has no login, so this applies to anyone who can reach it there.
        </p>
        <div className="sync-network-lists">
          <div>
            <h4>They can</h4>
            <ul>
              <li>Change, rename, or delete files. Git sync sends that to {place}, and other computers pull it.</li>
              <li>Pull, turn <strong>Pull automatically</strong> on or off, and choose which copy to keep in a conflict.</li>
            </ul>
          </div>
          <div>
            <h4>They cannot</h4>
            <ul>
              <li>Sign in, disconnect, or change to a different repository.</li>
              <li>See the sign-in token.</li>
            </ul>
          </div>
        </div>
        <h4>To open it on this computer only</h4>
        <HowToClose access={access} docker={docker} />
        <h4>To keep it open</h4>
        <p>
          Use a network you trust, and limit the port with a firewall. Git sync keeps running until you disconnect it.{" "}
          <DocsLink href={GUIDE}>Git sync on a network</DocsLink>
        </p>
      </div>
    </div>
  );
}
