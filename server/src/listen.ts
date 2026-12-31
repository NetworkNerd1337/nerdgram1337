import type { Server } from "node:http";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Express } from "express";
import { closeHttpsOn, serveHttpsOn } from "./https/gate.js";
import { clearInstalledRequest } from "./https/request.js";
import { announceHttps, httpsActive, httpsScheme, httpsStatus, startHttps, stopHttps } from "./https/state.js";
import { loadTrusted, unloadTrusted } from "./https/trusted.js";
import { createApp, type CreateAppOptions, type ListenPort } from "./app.js";
import { bootBackgroundTasks, shutdownBackgroundTasks } from "./boot.js";
import { startPresence } from "./instancePresence.js";
import { ensureDataRoot } from "./paths.js";
import { ensureDataPrepared, logStartupSummary, recordDataIssue } from "./dataHealth.js";
import { rememberInstanceLockPort } from "./instanceLock.js";
import { captureDiagramSightings } from "./fsStore.js";
import { seedEmptyDataDir } from "./seed.js";
import { closeRenderer } from "./renderDiagram.js";
import { formatVersionLabel } from "./updates/codename.js";
import { getVersionInfo } from "./updates/versionInfo.js";
import {
  formatListenHostLog,
  hostsFromListenAddress,
  isWildcardBind,
  loopbackOriginHosts,
  listNonLoopbackInterfaceAddresses,
  mergeAllowedHosts,
  readSavedListenHost,
  resolveEffectiveBind,
} from "./listenHost.js";
import { MAX_LISTEN_PORT, MIN_LISTEN_PORT, readSavedListenPort, resolveListenPort } from "./listenPort.js";
import { detectInstallKind } from "./updates/installKind.js";
import {
  formatExposedBindWarning,
  formatListenUrl,
  inferRuntimeMode,
  parseCsv,
  type RuntimeMode,
} from "./security.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type StartServerOptions = CreateAppOptions & {
  port?: number;
  hosts?: readonly string[];
  mode?: RuntimeMode;
};

function listenOn(app: Express, port: number, host: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    serveHttpsOn(server, app);
    const onError = (err: Error) => {
      server.off("error", onError);
      server.close(() => reject(err));
    };
    server.once("error", onError);
    server.listen(port, host, () => {
      server.off("error", onError);
      resolve(server);
    });
  });
}

export async function closeServers(
  servers: readonly Server[],
  options?: { drain?: boolean },
): Promise<void> {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve) => {
          if (options?.drain) {
            // Drop idle keep-alive sockets so close() can finish. A request
            // that is still writing stays open until it ends.
            server.closeIdleConnections?.();
            closeHttpsOn(server, true);
          } else if (typeof server.closeAllConnections === "function") {
            server.closeAllConnections();
            closeHttpsOn(server, false);
          }
          server.close(() => resolve());
        }),
    ),
  );
}

/**
 * Stop accepting requests, let the ones already inside finish, then wait for
 * sync and the update check. `docker stop` sends SIGTERM; this is what the
 * process runs so an atomic rename is not cut off.
 */
export async function gracefulShutdown(servers: readonly Server[]): Promise<void> {
  await closeServers(servers, { drain: true });
  stopHttps();
  await shutdownBackgroundTasks();
  unloadTrusted();
  await closeRenderer();
}

function boundUrl(server: Server): string | null {
  const address = server.address();
  if (!address || typeof address === "string") return null;
  return formatListenUrl(address.address, address.port, httpsScheme());
}

/**
 * Bind the API. When HOST is unset and no non-default Host setting is saved,
 * listen on 127.0.0.1 and then ::1 on the same port. ::1 is optional: if IPv6
 * loopback is unavailable, IPv4 still serves. Any other failed bind rejects.
 * HOST and PORT win over the saved settings. A non-loopback address logs what that opens.
 */
export async function startServer(options: StartServerOptions = {}): Promise<Server[]> {
  const mode = options.mode ?? inferRuntimeMode();
  const savedPort = readSavedListenPort();
  if (savedPort.invalid) {
    console.error(`The saved port is not a number from ${MIN_LISTEN_PORT} to ${MAX_LISTEN_PORT}. NerdGram does not use it. Save the port again in Settings.`);
  }
  const chosenPort = resolveListenPort({ envPort: process.env.PORT, saved: savedPort, docker: detectInstallKind() === "docker", mode });
  const port = options.port ?? chosenPort.port;
  const portRef: ListenPort = options.portRef ?? { port };
  ensureDataRoot();
  startHttps({ development: mode === "development" });
  clearInstalledRequest();
  loadTrusted();
  const saved = await readSavedListenHost();
  if (saved.invalid) {
    console.error(
      "Saved listen host is not a valid address. NerdGram is using the default loopback bind until the Host setting is saved again.",
    );
  }
  const decision = options.hosts
    ? { hosts: [...options.hosts], source: "default" as const, envOverrides: false }
    : resolveEffectiveBind({
        envHost: process.env.HOST,
        savedHost: saved.invalid ? null : saved.host,
      });
  const hosts = [...decision.hosts];
  const discovered = hosts.some((host) => isWildcardBind(host)) ? listNonLoopbackInterfaceAddresses() : [];
  const fromBind = hostsFromListenAddress(hosts, discovered);
  const allowedHosts =
    options.allowedHosts ?? mergeAllowedHosts(fromBind, parseCsv(process.env.NERDGRAM_ALLOWED_HOSTS));
  const app = createApp({
    ...options,
    port,
    portRef,
    mode,
    bindHosts: options.bindHosts ?? hosts,
    allowedHosts,
    allowedOriginHosts:
      options.allowedOriginHosts ??
      [...fromBind, ...loopbackOriginHosts([], saved.invalid ? null : saved.host)],
  });

  try {
    if (await seedEmptyDataDir()) {
      console.log("Seeded empty data directory with the sample diagrams.");
    }
  } catch (err) {
    recordDataIssue({
      code: "seed",
      severity: "warn",
      message:
        err instanceof Error
          ? `NerdGram checked the data folder and could not copy the sample diagrams. ${err.message} Make the data folder writable, then start NerdGram again.`
          : "NerdGram checked the data folder and could not copy the sample diagrams. Make the data folder writable, then start NerdGram again.",
    });
  }
  await ensureDataPrepared();
  try {
    await captureDiagramSightings();
  } catch (err) {
    recordDataIssue({
      code: "sightings",
      severity: "warn",
      message:
        err instanceof Error
          ? `NerdGram checked the data folder and could not save which diagrams you opened. ${err.message} No action is needed. NerdGram tries again the next time it starts.`
          : "NerdGram checked the data folder and could not save which diagrams you opened. No action is needed. NerdGram tries again the next time it starts.",
    });
  }
  await logStartupSummary();

  const servers: Server[] = [];
  let listenPort = port;
  const v4Bound = () =>
    servers.some((server) => {
      const address = server.address();
      return address && typeof address !== "string" && !address.address.includes(":");
    });

  try {
    for (const host of hosts) {
      try {
        const server = await listenOn(app, listenPort, host);
        servers.push(server);
        if (listenPort === 0) {
          const address = server.address() as AddressInfo;
          listenPort = address.port;
          portRef.port = listenPort;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (host === "::1" && hosts.includes("127.0.0.1") && v4Bound()) {
          console.error(
            `NerdGram1337 could not listen on ::1 (${message}). The API is still on IPv4 loopback. If ${httpsScheme()}://localhost:${listenPort} does not open, use ${httpsScheme()}://127.0.0.1:${listenPort}.`,
          );
          portRef.unavailable = [...(portRef.unavailable ?? []), host];
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    await closeServers(servers);
    throw err;
  }

  if (servers.length === 0) {
    throw new Error("NerdGram1337 failed to bind a listen address");
  }
  await rememberInstanceLockPort(listenPort);
  announceHttps(listenPort);

  const urls = servers.map(boundUrl).filter((url): url is string => url != null);
  for (const url of urls) {
    console.log(`NerdGram1337 API listening on ${url}`);
  }
  const certificate = httpsStatus().certificate;
  if (certificate) {
    console.log(`HTTPS is on for ${certificate.names.join(", ")}, valid until ${certificate.validTo.slice(0, 10)}. Clear text is refused.`);
  }
  if (!options.hosts) {
    console.log(
      formatListenHostLog({
        hosts: hosts.filter((host) => !portRef.unavailable?.includes(host)),
        source: decision.source,
        envHost: process.env.HOST?.trim() ? process.env.HOST.trim() : null,
        savedHost: saved.host,
      }),
    );
    if (options.port === undefined && chosenPort.source !== "default") {
      const overridden = chosenPort.source === "env" && savedPort.port !== null && savedPort.port !== port ? ` It overrides the saved port ${savedPort.port}.` : "";
      console.log(chosenPort.source === "env" ? `Listen port: ${port} (PORT).${overridden}` : `Listen port: ${port} (saved in Settings).`);
    }
  }
  console.log(`Data directory: ${ensureDataRoot()}`);
  const version = getVersionInfo();
  console.log(
    `Install: ${version.installKind} ${formatVersionLabel(version.version, version.codename)}${version.commit ? ` ${version.commit}` : ""}`,
  );
  console.log(`Server module dir: ${__dirname}`);

  const warning = formatExposedBindWarning(urls, httpsActive());
  if (warning) console.error(`\n${warning}\n`);

  try {
    await bootBackgroundTasks();
  } catch (err) {
    recordDataIssue({
      code: "background",
      severity: "warn",
      message:
        err instanceof Error
          ? `NerdGram checked the data folder and a background task could not start. ${err.message} No action is needed unless Git sync or update checks stay off. Restart NerdGram if they do.`
          : "NerdGram checked the data folder and a background task could not start. No action is needed unless Git sync or update checks stay off. Restart NerdGram if they do.",
    });
  }

  // Each install writes only its own presence file, so this runs while background writers are paused.
  await startPresence();

  return servers;
}
