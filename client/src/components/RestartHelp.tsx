import { composeSettings, nodeStart, runSettings } from "../lib/restartSteps";
import { detectPlatform } from "../lib/shortcut";
import type { HttpsStatus } from "../types";
import { CommandBlock } from "./CommandBlock";
import { DocsLink } from "./DocsLink";

function NodeSteps({ status, port }: { status: HttpsStatus; port: string }) {
  const windows = detectPlatform(navigator.userAgent, navigator.maxTouchPoints).system === "windows";
  // From another computer, this browser does not say which system NerdGram runs on.
  const shells = !status.local ? (["bash", "powershell"] as const) : windows ? (["powershell"] as const) : (["bash"] as const);
  const names = status.needsAllowing;
  return (
    <>
      <ol className="sync-steps">
        <li>Save open work. In the terminal window where NerdGram runs, press <kbd className="kbd">Ctrl+C</kbd>. Or run <code>npm stop</code> in the NerdGram folder, from any terminal.</li>
        {names.length > 0 ? <li>Other computers need <strong>Address and port</strong> set in Settings too. Save it first, so one restart covers both.</li> : null}
        <li>In the NerdGram folder, start it again{names.length > 0 ? " with the new settings" : ""}.</li>
      </ol>
      {shells.map((shell) => {
        const item = nodeStart(shell, names, port, status.disabled === "environment");
        return <CommandBlock key={item.command} {...item} />;
      })}
      <p className="https-help">
        {names.length > 0 ? "If you already set either one, keep its values and add these after a comma. " : ""}
        With nothing to change, <code>npm restart</code> does both steps. A variable set this way lasts for that start or that window. If a service starts NerdGram, such as systemd or Windows Task Scheduler, set the variable
        there and restart the service.
      </p>
    </>
  );
}

function ComposeSteps({ names, port }: { names: readonly string[]; port: string }) {
  const settings = composeSettings(names, port);
  return (
    <>
      {settings ? <CommandBlock {...settings} /> : null}
      <CommandBlock title="After changing compose.yaml or .env" command="docker compose up -d" />
      <CommandBlock title="To restart with the same settings" command="docker compose restart" />
      <p className="https-help">
        Run these in the folder that holds <code>compose.yaml</code>. <code>up -d</code> replaces the container, which is how it reads new settings.
        <code> down</code> is not needed.
      </p>
    </>
  );
}

function RunSteps({ cli, names, port }: { cli: "docker" | "podman"; names: readonly string[]; port: string }) {
  const settings = runSettings(names, port);
  return (
    <>
      {settings ? <CommandBlock {...settings} /> : null}
      <CommandBlock title="After changing the run command: remove, then run it again" command={`${cli} stop nerdgram1337 && ${cli} rm nerdgram1337`} />
      <CommandBlock title="To restart with the same settings" command={`${cli} restart nerdgram1337`} />
      <p className="https-help">
        After the first one, run your full <code>{cli} run</code> command with the new <code>-e</code> and <code>-v</code> parts. Keep its{" "}
        <code>-v nerdgram-data:/data</code>, which holds the diagrams. Use your own container name if it is not <code>nerdgram1337</code>.
      </p>
    </>
  );
}

/** When NerdGram has to start again, and how, for the way this one runs. */
export function RestartHelp({ status }: { status: HttpsStatus }) {
  if (status.disabled === "development") return null;
  const { docker, dockerStart, needsAllowing: names } = status;
  const port = window.location.port;
  const needed = names.length > 0 || status.disabled === "environment";
  return (
    // A new key opens it when a restart becomes necessary, and otherwise leaves it as the reader set it.
    <details key={String(needed)} className="https-restart" open={needed}>
      <summary>{needed || (docker && !status.local && !status.active) ? "How to restart NerdGram" : "Do I need to restart NerdGram?"}</summary>
      <dl className="https-details">
        {docker && !status.local ? null : <div><dt>No restart</dt><dd>Turning HTTPS on or off here, and making, renewing, or replacing a certificate</dd></div>}
        {status.source === "environment" || (docker && !status.local) ? <div><dt>No restart</dt><dd>Replacing certificate files under the same names. NerdGram reads them within a minute</dd></div> : null}
        <div><dt>{docker ? "New container" : "Restart"}</dt><dd>Adding or changing a <code>NERDGRAM_</code> variable{docker ? ", a mounted folder, or a port" : ", or the address and port"}</dd></div>
      </dl>
      {docker ? (
        <>
          <div className="https-note" role="note">
            Stopping and starting a container keeps its <strong>old</strong> settings. After a change it has to be replaced. Your diagrams stay, as
            long as <code>/data</code> is a mounted volume or folder, as in the install steps. Never add <code>-v</code> to <code>docker compose down</code>. That deletes the volume.
          </div>
          {dockerStart === "compose" || dockerStart === "unknown" ? (
            <>
              {dockerStart === "unknown" ? <h4>Docker Compose</h4> : null}
              <ComposeSteps names={names} port={port} />
            </>
          ) : null}
          {dockerStart !== "compose" ? (
            <>
              {dockerStart === "unknown" ? <h4>docker run</h4> : null}
              <RunSteps cli={dockerStart === "podman" ? "podman" : "docker"} names={names} port={port} />
            </>
          ) : null}
          {names.length > 0 ? <p className="https-help">If you already set either one, keep its values and add these after a comma.</p> : null}
        </>
      ) : (
        <NodeSteps status={status} port={port} />
      )}
      <p><DocsLink href="/docs/docs/https.md#restart-nerdgram">More about restarting</DocsLink></p>
    </details>
  );
}
