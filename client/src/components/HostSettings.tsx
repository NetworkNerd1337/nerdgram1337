import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError, type ListenHostStatus } from "../api";
import { confirmChoice } from "../lib/confirmChoice";
import { addressAfterRestart, DEFAULT_PORT, hostAndPort, pendingRestart, readPort } from "../lib/listenAddress";
import { CommandBlock } from "./CommandBlock";
import { DockerAddress } from "./DockerAddress";
import { DocsLink } from "./DocsLink";
import { SettingsCard } from "./SettingsCard";

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Could not save the address and port";
}

/** A variable set where NerdGram starts wins over what is saved here. */
function Overrides({ status }: { status: ListenHostStatus }) {
  const set = [
    ...(status.envOverrides ? [{ name: "HOST", value: status.envHost, what: "IP address" }] : []),
    ...(status.port.envPort ? [{ name: "PORT", value: status.port.envPort, what: "port" }] : []),
  ];
  if (set.length === 0) return null;
  return (
    <div className="host-override" role="status" data-testid="address-override">
      {set.map(({ name, value }, index) => (
        <span key={name}>{index > 0 ? " and " : null}<code>{name}</code> is set to <code>{value}</code></span>
      ))}{" "}
      where NerdGram starts, so the {set.map(({ what }) => what).join(" and ")} saved here {set.length > 1 ? "are" : "is"} not used. To use{" "}
      {set.length > 1 ? "them, remove the variables" : "it, remove the variable"}, then restart NerdGram.
    </div>
  );
}

function RestartNotice({ status }: { status: ListenHostStatus }) {
  const pending = pendingRestart(status);
  if (!pending.host && !pending.port) return null;
  const next = addressAfterRestart(status, window.location);
  return (
    <div className="host-restart-notice address-restart" role="status" data-testid="host-restart-notice">
      <p><strong>Saved. Restart NerdGram to use it.</strong> Save open work first, then run this in the NerdGram folder:</p>
      <CommandBlock title="Restart" command="npm restart" />
      <p>Then open <a href={next}>{next.replace(/\/settings#host$/, "")}</a>. This page may stop working.</p>
      {pending.host && window.location.protocol === "https:" ? (
        <p>
          HTTPS stays on. If <strong>Works for</strong> under <Link to="#https">HTTPS for NerdGram</Link> does not list the new address, replace the
          certificate first, or browsers warn about it.
        </p>
      ) : null}
      <p>
        Update your bookmarks, shortcuts, and MCP clients to the new address. The browser treats it as a new site, so Appearance and other choices
        it remembers start fresh.
      </p>
    </div>
  );
}

function NodeAddress({ status, onSaved }: { status: ListenHostStatus; onSaved: (next: ListenHostStatus) => void }) {
  const [host, setHost] = useState(status.saved);
  const [port, setPort] = useState(String(status.port.saved));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wanted = readPort(port);
  const badPort = port.trim() !== "" && wanted === null;

  const save = async () => {
    if (wanted === null) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const body = { host: host.trim(), port: wanted };
    try {
      let next: ListenHostStatus;
      try {
        next = await api.saveListenAddress(body);
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== "port_in_use") throw err;
        const confirmed = await confirmChoice({
          title: `Port ${wanted} is in use`,
          message: `Another program on this computer uses port ${wanted} now. NerdGram cannot start on it until that program stops. Save it only if you will stop that program first.`,
          confirmLabel: "Save anyway",
        });
        if (!confirmed) return;
        next = await api.saveListenAddress({ ...body, allowTaken: true });
      }
      setHost(next.saved);
      setPort(String(next.port.saved));
      const pending = pendingRestart(next);
      if (!pending.host && !pending.port) setNotice("Saved.");
      onSaved(next);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <dl className="https-details address-facts">
        <div>
          <dt>Listening now</dt>
          <dd>{status.effectiveHosts.map((address, index) => <span key={address}>{index > 0 ? " and " : null}<code>{hostAndPort(address, status.port.running)}</code></span>)}</dd>
        </div>
      </dl>
      {status.invalid ? <div className="error-banner">The saved IP address is not valid, so NerdGram uses 127.0.0.1. Save a new one.</div> : null}
      {status.port.invalid ? <div className="error-banner">The saved port is not valid, so NerdGram does not use it. Save a new one.</div> : null}
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <div className="status-banner" role="status">{notice}</div> : null}
      <Overrides status={status} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="address-fields">
          <div>
            <label htmlFor="listen-host">IP address</label>
            <input
              id="listen-host"
              value={host}
              disabled={busy}
              onChange={(event) => setHost(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="127.0.0.1"
              aria-describedby="listen-host-help"
            />
            <p id="listen-host-help"><code>127.0.0.1</code> is this computer only. <code>0.0.0.0</code> opens it to your network.</p>
          </div>
          <div>
            <label htmlFor="listen-port">Port</label>
            <input
              id="listen-port"
              value={port}
              disabled={busy}
              onChange={(event) => setPort(event.target.value)}
              autoComplete="off"
              inputMode="numeric"
              maxLength={5}
              placeholder={String(DEFAULT_PORT)}
              aria-invalid={badPort}
              aria-describedby="listen-port-help"
            />
            <p id="listen-port-help" className={badPort ? "address-bad" : undefined}>From 1024 to 65535. The default is {DEFAULT_PORT}.</p>
          </div>
        </div>
        {status.port.development ? <p><code>npm run dev</code> does not use the saved port. It applies to <code>npm start</code>.</p> : null}
        <div className="modal-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || host.trim() === "" || wanted === null}>
            Save address and port
          </button>
        </div>
      </form>
      <RestartNotice status={status} />
      <details className="https-restart address-about">
        <summary>More about addresses</summary>
        <ul>
          <li><code>127.0.0.1</code> also answers on <code>localhost</code> and <code>::1</code>.</li>
          <li>One of this computer&rsquo;s own IP addresses listens there only, so <code>127.0.0.1</code> stops working.</li>
          <li><code>0.0.0.0</code> is every IPv4 address of this computer, and <code>::</code> is every IPv6 address.</li>
          <li>NerdGram has no login. Anyone who can reach a network address can read, change, and delete your files.</li>
          <li>A name such as <code>diagrams.example</code> goes in <code>NERDGRAM_ALLOWED_HOSTS</code>, not here.</li>
          <li>Both are saved for this install only. Installs that share a diagram folder keep their own.</li>
        </ul>
        {status.acceptedHosts.length > 0 ? <p>Other computers can use {status.acceptedHosts.map((name, index) => <span key={name}>{index > 0 ? ", " : null}<code>{name}</code></span>)}.</p> : null}
        <p><DocsLink href="/docs/docs/configuration.md#address-and-port">Address and port in the guide</DocsLink></p>
      </details>
    </>
  );
}

export function HostSettings() {
  const [status, setStatus] = useState<ListenHostStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.listenHost().then(
      (next) => {
        if (!cancelled) setStatus(next);
      },
      (err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const summary = !status ? "Where NerdGram opens" : status.docker ? "Set in Docker" : hostAndPort(status.running, status.port.running);
  return (
    <SettingsCard id="host" title="Address and port" summary={summary} badge={status?.network ? "Open to a network" : null}>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {!status ? null : status.docker ? <DockerAddress status={status} /> : <NodeAddress status={status} onSaved={setStatus} />}
    </SettingsCard>
  );
}
