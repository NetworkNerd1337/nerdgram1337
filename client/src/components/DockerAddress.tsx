import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ListenHostStatus } from "../api";
import { changePortLines, examplePort, openNetworkLines, type DockerLines } from "../lib/listenAddress";
import { CommandBlock } from "./CommandBlock";
import { DocsLink } from "./DocsLink";

type Start = NonNullable<ListenHostStatus["container"]>["start"];

/** The lines to change, then the command that uses them, for the way this container was started. */
function Steps({ start, lines, before }: { start: Start; lines: { compose: DockerLines[]; run: DockerLines }; before?: { compose: ReactNode; run: ReactNode } }) {
  const cli = start === "podman" ? "podman" : "docker";
  const both = start === "unknown";
  return (
    <>
      {start === "compose" || both ? (
        <>
          {both ? <h4>Docker Compose</h4> : null}
          {before ? <p>{before.compose}</p> : null}
          {lines.compose.map((item) => <CommandBlock key={item.title} {...item} />)}
          <CommandBlock title="Then, in the folder with compose.yaml" command="docker compose up -d" />
        </>
      ) : null}
      {start !== "compose" ? (
        <>
          {both ? <h4>docker run</h4> : null}
          {before ? <p>{before.run}</p> : null}
          <CommandBlock {...lines.run} />
          <CommandBlock title="Remove the old container, then run your changed command" command={`${cli} stop nerdgram1337 && ${cli} rm nerdgram1337`} />
          <p>Keep <code>-v nerdgram-data:/data</code> in the command. It holds your diagrams.</p>
        </>
      ) : null}
    </>
  );
}

/** Docker decides the address and port, so this shows them and says where to change them. Nothing here can be edited. */
export function DockerAddress({ status }: { status: ListenHostStatus }) {
  const { start, allowedHosts } = status.container ?? { start: "unknown" as const, allowedHosts: [] };
  const { hostname, host, protocol } = window.location;
  const port = status.port.running;
  const example = examplePort(port);
  const open = allowedHosts.length > 0;
  return (
    <>
      <dl className="https-details address-facts" data-testid="docker-address">
        <div><dt>You opened</dt><dd><code>{host}</code></dd></div>
        <div><dt>Container port</dt><dd><code>{port}</code></dd></div>
        <div>
          <dt>Also answers to</dt>
          <dd>{open ? allowedHosts.map((name, index) => <span key={name}>{index > 0 ? ", " : null}<code>{name}</code></span>) : "None"}</dd>
        </div>
      </dl>
      <p>
        Docker sets these, in {start === "compose" ? <code>compose.yaml</code> : start === "unknown" ? <><code>compose.yaml</code> or your <code>docker run</code> command</> : <>your <code>{start === "podman" ? "podman" : "docker"} run</code> command</>}.
        They cannot be changed on this page.
      </p>
      <details className="https-restart">
        <summary>Change the port</summary>
        <p>This example uses {example}. All three numbers must be the same. If yours has a different address in front of the port, keep it.</p>
        <Steps start={start} lines={changePortLines(example, hostname)} />
        {open ? <p>Change the port in <code>NERDGRAM_CORS_ORIGINS</code> too.</p> : null}
        <p>Then open NerdGram on the new port, and update your bookmarks, shortcuts, and MCP clients.</p>
      </details>
      <details className="https-restart">
        <summary>{open ? "Change who can open it" : "Open it to your network"}</summary>
        <div className="https-note" role="note">
          NerdGram has no login. Anyone who can reach the address can read, change, and delete your files. With Git sync on, their changes go to
          the repository too. Use a network you trust.
        </div>
        {open ? (
          <p>
            <strong>To open it on this computer only,</strong> publish the port as <code>127.0.0.1:{port}:{port}</code>, remove the values of{" "}
            <code>NERDGRAM_ALLOWED_HOSTS</code> and <code>NERDGRAM_CORS_ORIGINS</code>, also from <code>.env</code>, then replace the container as below.
            To use another address, change all of these:
          </p>
        ) : null}
        {protocol === "https:" ? (
          <p>
            HTTPS stays on. The certificate has to list the new address, or browsers warn about it. Check <strong>Works for</strong> under{" "}
            <Link to="#https">HTTPS for NerdGram</Link> before you go on. On a network address, the certificate is managed in a terminal.
          </p>
        ) : null}
        <p>Use this computer&rsquo;s network address in place of <code>&lt;lan-ip&gt;</code>.</p>
        <Steps
          start={start}
          lines={openNetworkLines(port, protocol)}
          before={{
            compose: <>First, remove the <code>NERDGRAM_LOOPBACK_PUBLISH</code> line from <code>compose.yaml</code>, if it is there. It is only for a port on <code>127.0.0.1</code>.</>,
            run: <>First, remove <code>-e NERDGRAM_LOOPBACK_PUBLISH=1</code> from your command, if it is there. It is only for a port on <code>127.0.0.1</code>.</>,
          }}
        />
      </details>
      <p className="address-more"><DocsLink href="/docs/docs/install.md#publish-on-a-lan">More about Docker and networks</DocsLink></p>
    </>
  );
}
