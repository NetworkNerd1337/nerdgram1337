import { X509Certificate } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import tls from "node:tls";
import { instanceFilePath } from "../instanceConfig.js";

const PEM_CERT = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Written by a server on this machine while it uses HTTPS. Public certificates, one file per port. */
export function localCertificatePath(port: number): string {
  return path.join(path.dirname(instanceFilePath()), `https-local-${port}.pem`);
}

function localChain(url: URL): string[] | null {
  if (!LOOPBACK.has(url.hostname)) return null;
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  try {
    return fs.readFileSync(localCertificatePath(port), "utf8").match(PEM_CERT);
  } catch {
    return null;
  }
}

/** True when the failure is only that the certificate on this machine has run out. */
export function isExpiredCertificate(err: unknown): boolean {
  return (err as NodeJS.ErrnoException | undefined)?.code === "CERT_HAS_EXPIRED";
}

/**
 * fetch, except that a loopback address of a server that uses HTTPS is reached
 * over HTTPS. Certificates rarely name 127.0.0.1, so this accepts exactly the
 * certificate that server published on this machine, and no other.
 */
export async function localFetch(target: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(target);
  const chain = localChain(url);
  if (!chain) return fetch(target, init);
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const leaf = new X509Certificate(chain[0]!).fingerprint256;
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: url.hostname.replace(/^\[|\]$/g, ""),
        port,
        path: `${url.pathname}${url.search}`,
        method: init.method ?? "GET",
        headers: Object.fromEntries(new Headers(init.headers)),
        agent: false,
        signal: init.signal ?? undefined,
        ca: [...tls.rootCertificates, ...chain],
        allowPartialTrustChain: true,
        checkServerIdentity: (_host, cert) =>
          cert.fingerprint256 === leaf
            ? undefined
            : new Error("The server on this port does not use the certificate that NerdGram published on this machine."),
      },
      (res) => {
        const parts: Buffer[] = [];
        res.on("data", (part: Buffer) => parts.push(part));
        res.on("error", reject);
        res.on("end", () => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
          }
          const status = res.statusCode ?? 500;
          const empty = status === 204 || status === 304;
          resolve(new Response(empty ? null : Buffer.concat(parts), { status, headers }));
        });
      },
    );
    req.on("error", reject);
    if (typeof init.body === "string") {
      // Node sends no length by itself with DELETE, and the server then refuses the body.
      req.setHeader("Content-Length", Buffer.byteLength(init.body));
      req.write(init.body);
    }
    req.end();
  });
}
