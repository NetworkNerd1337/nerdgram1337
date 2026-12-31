import type { ListenHostStatus } from "../api";

export const DEFAULT_PORT = 8787;

export type PageAddress = { protocol: string; hostname: string; port: string };

export const isEveryAddress = (host: string) => host === "0.0.0.0" || host === "::";
/** Only this computer can open these. */
export const isLoopback = (host: string) => /^127\./.test(host) || host === "::1" || host === "localhost";

const bracketed = (host: string) => (host.includes(":") && !host.startsWith("[") ? `[${host}]` : host);

export function hostAndPort(host: string, port: number | string): string {
  return `${bracketed(host)}:${port}`;
}

/** What the port is to be, or null when the text is not one that can be saved. */
export function readPort(text: string): number | null {
  const trimmed = text.trim();
  const port = /^\d{1,5}$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  return port >= 1024 && port <= 65535 ? port : null;
}

/** Whether a restart would change the address, the port, or both. A variable that is set wins, so its value does not wait. */
export function pendingRestart(status: ListenHostStatus): { host: boolean; port: boolean } {
  return { host: status.persisted && !status.envOverrides && status.saved !== status.running, port: status.port.restartNotice };
}

/** Where this browser opens NerdGram after the next start. */
export function addressAfterRestart(status: ListenHostStatus, page: PageAddress): string {
  const pending = pendingRestart(status);
  const host = status.envOverrides ? status.running : status.saved;
  const here = page.hostname.replace(/^\[|\]$/g, "");
  // The default pair answers on localhost too. An address that means "all" is not one to open.
  const keep = isEveryAddress(host) || (host === "127.0.0.1" && here === "localhost") || !pending.host;
  return `${page.protocol}//${hostAndPort(keep ? here : host, pending.port ? status.port.saved : status.port.running)}/settings#host`;
}

export type DockerLines = { title: string; command: string };

/** A port for the example that is not the one in use. */
export function examplePort(current: number): number {
  return current === 8790 ? 8791 : 8790;
}

/** The address in front of the published port. The container cannot see it, so this follows the address that was opened. */
function publishedAddress(hostname: string): string {
  if (isLoopback(hostname) || hostname === "[::1]") return "127.0.0.1";
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ? hostname : "<lan-ip>";
}

/** The three port numbers have to match: both sides of the published port, and PORT. */
export function changePortLines(port: number, hostname: string): { compose: DockerLines[]; run: DockerLines } {
  const publish = `${publishedAddress(hostname)}:${port}:${port}`;
  return {
    compose: [
      { title: "Under ports, change the line to", command: `- "${publish}"` },
      { title: "Under environment, add", command: `PORT: "${port}"` },
    ],
    run: { title: "In your run command, change -p and add PORT", command: `-p ${publish} -e PORT=${port}` },
  };
}

export function openNetworkLines(port: number, protocol: string): { compose: DockerLines[]; run: DockerLines } {
  const origin = `${protocol}//<lan-ip>:${port}`;
  return {
    compose: [
      { title: "In compose.yaml, under ports, change the line to", command: `- "<lan-ip>:${port}:${port}"` },
      { title: "In .env, next to compose.yaml, add", command: `NERDGRAM_ALLOWED_HOSTS=<lan-ip>\nNERDGRAM_CORS_ORIGINS=${origin}` },
    ],
    run: {
      title: "In your run command, change -p and add both settings",
      command: `-p <lan-ip>:${port}:${port} -e "NERDGRAM_ALLOWED_HOSTS=<lan-ip>" -e "NERDGRAM_CORS_ORIGINS=${origin}"`,
    },
  };
}
