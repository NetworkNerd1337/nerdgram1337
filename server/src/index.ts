import type { Server } from "node:http";
import { gracefulShutdown, startServer } from "./listen.js";
import { listenFailureHelp } from "./listenPort.js";
import { inferRuntimeMode } from "./security.js";
import { openStopChannel } from "./stopChannel.js";
import { detectInstallKind } from "./updates/installKind.js";

/** Leave a little room under Docker's default 10s stop timeout. */
const SHUTDOWN_MS = 8_000;

let shuttingDown = false;

/** Ctrl+C, a service manager, and npm stop all end here. */
function installStopHandlers(servers: readonly Server[]): (reason: string) => void {
  const onStop = (reason: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`NerdGram1337 received ${reason}. Finishing open writes and Git sync.`);
    const timer = setTimeout(() => {
      console.error("NerdGram1337 shutdown timed out.");
      process.exit(1);
    }, SHUTDOWN_MS);
    timer.unref();
    gracefulShutdown(servers)
      .then(() => {
        clearTimeout(timer);
        process.exit(0);
      })
      .catch((err: unknown) => {
        console.error(err);
        process.exit(1);
      });
  };
  process.on("SIGTERM", onStop);
  process.on("SIGINT", onStop);
  return onStop;
}

const mode = inferRuntimeMode(import.meta.url);
startServer({ mode })
  .then(async (servers) => {
    const onStop = installStopHandlers(servers);
    const address = servers[0]?.address();
    if (address && typeof address !== "string") {
      await openStopChannel({ port: address.port, mode, onStop: () => onStop("npm stop") });
    }
  })
  .catch((err: unknown) => {
    const help = listenFailureHelp(err, { env: process.env, mode, docker: detectInstallKind() === "docker" });
    // The first line stays the system's own, which is what people search for.
    console.error(help ? `${String(err)}\n\n${help}\n` : err);
    process.exit(1);
  });
