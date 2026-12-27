/**
 * Runs as its own short process. Node opens files with older encryption, such
 * as a PFX from an older Windows or from Keychain Access, only when it starts
 * with --openssl-legacy-provider. Turning that on for the whole server would
 * weaken it, so only this process has it. Input and output are pipes: nothing
 * is written to disk or put on a command line.
 *
 * It imports nothing from this project, so it also runs from source in tests.
 */
import { createPrivateKey, type X509Certificate } from "node:crypto";
import type net from "node:net";
import { duplexPair } from "node:stream";
import tls from "node:tls";

type Input = { pfx?: string; keys: string[]; pem?: string; passphrase: string };

const text = (err: unknown) => (err instanceof Error ? err.message : "failed");

/** A handshake with itself is how Node shows the certificates a PFX holds. */
async function certificatesIn(pfx: Buffer, passphrase: string): Promise<string[]> {
  const [near, far] = duplexPair();
  const context = tls.createSecureContext({ pfx, passphrase });
  const server = new tls.TLSSocket(far as net.Socket, { isServer: true, secureContext: context });
  server.on("error", () => undefined);
  const leaf = server.getX509Certificate();
  if (!leaf) return [];
  const chain = await new Promise<string[]>((resolve) => {
    const alone = () => resolve([leaf.toString()]);
    const client = new tls.TLSSocket(near as net.Socket, {});
    client.on("error", alone);
    client.once("secure", () => {
      const found: string[] = [];
      let at: X509Certificate | undefined = client.getPeerX509Certificate();
      while (at && !found.includes(at.toString())) {
        found.push(at.toString());
        at = at.issuerCertificate;
      }
      if (found.length > 0) resolve(found);
      else alone();
    });
    setTimeout(alone, 3000).unref();
    // A bare TLSSocket starts its handshake with the first write.
    client.write("");
  });
  server.destroy();
  near.destroy();
  return chain;
}

function openKey(key: Buffer | string, passphrase: string): string {
  if (typeof key === "string") return createPrivateKey({ key, format: "pem", passphrase }).export({ type: "pkcs8", format: "pem" }) as string;
  return createPrivateKey({ key, format: "der", type: "pkcs8", passphrase }).export({ type: "pkcs8", format: "pem" }) as string;
}

async function main(): Promise<void> {
  const parts: Buffer[] = [];
  for await (const part of process.stdin) parts.push(part as Buffer);
  const input = JSON.parse(Buffer.concat(parts).toString("utf8")) as Input;
  let answer: { certificates?: string[]; keys?: string[]; error?: string };
  try {
    const certificates = input.pfx === undefined ? [] : await certificatesIn(Buffer.from(input.pfx, "base64"), input.passphrase);
    const keys: string[] = [];
    let problem = "";
    for (const key of [...input.keys.map((item) => Buffer.from(item, "base64")), ...(input.pem === undefined ? [] : [input.pem])]) {
      try {
        keys.push(openKey(key, input.passphrase));
      } catch (err) {
        problem = text(err);
      }
    }
    if (keys.length === 0 && problem) throw new Error(problem);
    answer = { certificates, keys };
  } catch (err) {
    answer = { error: text(err) };
  }
  process.stdout.write(JSON.stringify(answer), () => process.exit(0));
}

void main();
