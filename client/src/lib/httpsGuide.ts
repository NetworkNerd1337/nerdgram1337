/** Commands that make a certificate with what the operating system already has. This one has a CA that devices can trust. The one NerdGram makes signs itself. */

export type GuideSystem = "mac" | "windows" | "linux";
export type GuideCommand = { title: string; command: string };

/** RSA key sizes. 8192 is the most that common browsers and tools accept. */
export const KEY_SIZES = [2048, 3072, 4096, 8192] as const;
export type KeySize = (typeof KEY_SIZES)[number];
export const DEFAULT_KEY_SIZE: KeySize = 4096;

export const GUIDE_FOLDER = "nerdgram-https";
export const LOCAL_NAMES: readonly string[] = ["localhost", "127.0.0.1", "::1"];
const DNS_NAME = /^(?:\*\.)?(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

function isIpv6(value: string): boolean {
  if (!/^[0-9a-f:]+$/i.test(value) || !value.includes(":")) return false;
  try {
    return new URL(`http://[${value}]/`).hostname.length > 0;
  } catch {
    return false;
  }
}

export function isAddress(name: string): boolean {
  return IPV4.test(name) || isIpv6(name);
}

/**
 * Names typed by a person go into a command, so anything that is not a plain
 * name or address is reported and left out.
 */
export function parseNames(text: string): { names: string[]; invalid: string[] } {
  const names: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const value = raw.trim().replace(/^\[(.*)\]$/, "$1").toLowerCase();
    if (!value) continue;
    // 10.1.2 and 300.1.1.1 look like a DNS name, but nobody means one.
    const numbers = /^[\d.]+$/.test(value) && !IPV4.test(value);
    if (numbers || (!DNS_NAME.test(value) && !isAddress(value))) invalid.push(raw);
    else if (!names.includes(value)) names.push(value);
  }
  return { names, invalid };
}

/** The same, with the names of this machine itself. A public authority refuses those, so a signing request does without. */
export function parseGuideNames(text: string): { names: string[]; invalid: string[] } {
  const { names, invalid } = parseNames(text);
  for (const name of LOCAL_NAMES) if (!names.includes(name)) names.push(name);
  return { names, invalid };
}

/** The configuration files are written out because the one macOS ships has no section for an authority. */
function opensslCommand(names: readonly string[], bits: KeySize): string {
  const san = names.map((name) => `${isAddress(name) ? "IP" : "DNS"}:${name}`).join(",");
  return `(
set -e
umask 077
mkdir -p ~/${GUIDE_FOLDER}
cd ~/${GUIDE_FOLDER}
cat > ca.cnf <<'EOF'
[req]
prompt = no
distinguished_name = dn
x509_extensions = ext
[dn]
CN = NerdGram local CA
[ext]
basicConstraints = critical,CA:TRUE
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
EOF
cat > server.cnf <<'EOF'
[req]
prompt = no
distinguished_name = dn
[dn]
CN = NerdGram
[ext]
basicConstraints = CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
subjectAltName = ${san}
EOF
[ -f ca.crt ] || openssl req -x509 -newkey rsa:${bits} -nodes -sha256 -days 3650 -config ca.cnf -keyout ca.key -out ca.crt
openssl req -new -newkey rsa:${bits} -nodes -sha256 -config server.cnf -keyout server.key -out server.csr
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -sha256 -days 730 -extfile server.cnf -extensions ext -out server.crt
echo "Done. The files are in ~/${GUIDE_FOLDER}"
)`;
}

function powershellCommand(names: readonly string[], bits: KeySize): string {
  const san = names.map((name) => `${isAddress(name) ? "IPAddress" : "DNS"}=${name}`).join("&");
  return `$dir = Join-Path $HOME "${GUIDE_FOLDER}"
New-Item -ItemType Directory -Force $dir | Out-Null
$store = "Cert:\\CurrentUser\\My"
$ca = Get-ChildItem $store | Where-Object { $_.Subject -eq "CN=NerdGram local CA" -and $_.HasPrivateKey } | Select-Object -First 1
if (-not $ca) {
  $ca = New-SelfSignedCertificate -Type Custom -Subject "CN=NerdGram local CA" -KeyAlgorithm RSA -KeyLength ${bits} -HashAlgorithm SHA256 -KeyUsage CertSign,CRLSign -CertStoreLocation $store -NotAfter (Get-Date).AddYears(10) -TextExtension @("2.5.29.19={critical}{text}ca=TRUE")
}
$cert = New-SelfSignedCertificate -Type Custom -Subject "CN=NerdGram" -Signer $ca -KeyAlgorithm RSA -KeyLength ${bits} -HashAlgorithm SHA256 -KeyUsage DigitalSignature,KeyEncipherment -KeyExportPolicy Exportable -CertStoreLocation $store -NotAfter (Get-Date).AddDays(730) -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.1", "2.5.29.17={text}${san}")
$password = Read-Host "Choose a password for server.pfx" -AsSecureString
Export-Certificate -Cert $ca -FilePath (Join-Path $dir "ca.cer") | Out-Null
Export-PfxCertificate -Cert $cert -FilePath (Join-Path $dir "server.pfx") -Password $password -ChainOption EndEntityCertOnly | Out-Null
Write-Host "Done. The files are in $dir"`;
}

export function createCommand(system: GuideSystem, names: readonly string[], bits: KeySize = DEFAULT_KEY_SIZE): GuideCommand {
  if (system === "windows") return { title: "PowerShell", command: powershellCommand(names, bits) };
  return { title: "Terminal", command: opensslCommand(names, bits) };
}

/** A key and a signing request made by hand, for Docker and for files named by variables. The request asks only for the names a person typed. */
export function requestCommand(names: readonly string[], bits: KeySize = DEFAULT_KEY_SIZE): GuideCommand {
  const wanted = names.length > 0 ? names : ["nerdgram.example"];
  const san = wanted.map((name) => `${isAddress(name) ? "IP" : "DNS"}:${name}`).join(",");
  return {
    title: "Terminal",
    command: `(
set -e
umask 077
mkdir -p ~/${GUIDE_FOLDER}
cd ~/${GUIDE_FOLDER}
cat > request.cnf <<'EOF'
[req]
prompt = no
distinguished_name = dn
req_extensions = ext
[dn]
CN = ${wanted.find((name) => name.length <= 64) ?? "NerdGram"}
[ext]
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = ${san}
EOF
[ ! -e request.key ] || { echo "request.key is already there. Move it away to start over."; exit 1; }
openssl req -new -newkey rsa:${bits} -nodes -sha256 -config request.cnf -keyout request.key -out request.csr
echo "Done. Send request.csr to your authority, and keep request.key"
)`,
  };
}

export function openFolderCommand(system: GuideSystem): GuideCommand {
  if (system === "mac") return { title: "Terminal", command: `open ~/${GUIDE_FOLDER}` };
  if (system === "windows") return { title: "PowerShell", command: `explorer "$HOME\\${GUIDE_FOLDER}"` };
  return { title: "Terminal", command: `xdg-open ~/${GUIDE_FOLDER}` };
}

/** Run on each device that opens NerdGram, in the folder that holds the CA certificate. */
export function trustCommands(system: GuideSystem): GuideCommand[] {
  if (system === "mac") {
    return [{ title: "Terminal", command: "sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ca.crt" }];
  }
  if (system === "windows") {
    return [{ title: "PowerShell", command: "Import-Certificate -FilePath .\\ca.cer -CertStoreLocation Cert:\\CurrentUser\\Root" }];
  }
  return [
    { title: "Ubuntu and Debian", command: "sudo cp ca.crt /usr/local/share/ca-certificates/nerdgram-ca.crt && sudo update-ca-certificates" },
    { title: "Fedora and Red Hat", command: "sudo cp ca.crt /etc/pki/ca-trust/source/anchors/nerdgram-ca.crt && sudo update-ca-trust" },
  ];
}
