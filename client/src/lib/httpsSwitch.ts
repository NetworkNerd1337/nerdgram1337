/** The same page with the other scheme. The port stays, because NerdGram uses one port for both. */
export function switchedAddress(href: string, secure: boolean): string {
  const url = new URL(href);
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  // An opaque change of `protocol` keeps a port, but a default port has to be written out.
  return new URL(`${secure ? "https" : "http"}://${url.hostname}:${port}/settings#https`).href;
}

/** Whether a certificate name covers the address in the browser's address bar. */
export function certificateCovers(names: readonly string[], hostname: string): boolean {
  const host = hostname.replace(/^\[(.*)\]$/, "$1").toLowerCase();
  return names.some((raw) => {
    const name = raw.toLowerCase();
    if (name === host) return true;
    if (!name.startsWith("*.") || /^[\d.]+$/.test(host) || host.includes(":")) return false;
    const dot = host.indexOf(".");
    return dot > 0 && host.slice(dot + 1) === name.slice(2);
  });
}

/** Base64, because the certificate can be binary and the request is JSON. */
export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}
