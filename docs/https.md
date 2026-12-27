# HTTPS

Encrypt everything NerdGram sends over the network, with a certificate you supply.

[Back to the documentation index](README.md)

## Contents

- [What it covers](#what-it-covers)
- [What you need](#what-you-need)
- [Certificates and keys that work](#certificates-and-keys-that-work)
- [Turn it on in Settings](#turn-it-on-in-settings)
- [Let NerdGram make one](#let-nerdgram-make-one)
- [Make a certificate](#make-a-certificate)
- [Trust the CA on each device](#trust-the-ca-on-each-device)
- [Use a DNS name](#use-a-dns-name)
- [Set it up with files](#set-it-up-with-files)
- [Docker](#docker)
- [Restart NerdGram](#restart-nerdgram)
- [Clients](#clients)
- [Renewal](#renewal)
- [Expiry warnings](#expiry-warnings)
- [Several installs on one library](#several-installs-on-one-library)
- [Reverse proxies](#reverse-proxies)
- [Settings routes](#settings-routes)
- [When something is wrong](#when-something-is-wrong)

## What it covers

HTTPS is optional. With no certificate, NerdGram uses plain HTTP, the same as before.

With a certificate, **the whole application uses HTTPS only**: the web UI, `/api/v1`, and `/mcp`, on the same port. Clear text is refused, including from the same machine. A page opened at the old `http://` address goes to `https://`. Any other clear-text request is **403** with code `https_required`, and nothing in it is used.

HTTPS is not a login. The browser routes still have no accounts, so anyone who can reach the port can use them. Keep limiting the port, as in [Security model](security.md).

Git sync and update checks are outgoing connections. The other server's certificate protects them, and this setting does not change them.

## What you need

The quickest way needs none of this. [Let NerdGram make one](#let-nerdgram-make-one), and accept the browser's warning. To avoid the warning, use a certificate that devices trust. For that you need:

- An **identity certificate** for this machine. It has to list the names and addresses people type to open NerdGram, as Subject Alternative Names. Add `localhost` and `127.0.0.1` for use on the machine itself.
- Its **private key**.
- The **CA certificate** that signed it, with any intermediates. NerdGram checks that the CA signed the certificate, and sends the intermediates to browsers.

The certificate can come from a public authority or from your company's own. [Make a certificate](#make-a-certificate) says how the operating system can make one with a CA of your own.

There are two ways to give NerdGram the files. Use Settings on a Node install. Use files in Docker, on a server with no browser, or when a tool renews the certificate for you.

## Certificates and keys that work

NerdGram reads what a file holds, not its extension.

| File | Forms |
| --- | --- |
| Certificate, CA certificate | PEM or DER (`.pem`, `.crt`, `.cer`, `.der`), and a PKCS #7 bundle (`.p7b`, `.p7c`). A file can hold several certificates |
| Private key | PEM or DER, as PKCS #8, PKCS #1 (`RSA PRIVATE KEY`), or SEC 1 (`EC PRIVATE KEY`), with or without a password |
| Certificate and key together | PFX or PKCS #12 (`.pfx`, `.p12`), or one PEM file |

PFX files and keys with older encryption also open, such as the RC2 and 3DES that older Windows and Keychain Access use. NerdGram does that in a short separate process, so the server itself does not turn old encryption on. A few Linux builds of Node.js leave those ciphers out. There the message asks you to export with AES256.

| Key | Works in |
| --- | --- |
| RSA 2048, 3072, 4096, up to 8192 | All current browsers and tools |
| EC P-256, P-384 | All current browsers and tools |
| RSA over 8192 | Some browsers and tools refuse it |
| EC P-521, brainpool, Ed25519, Ed448, RSA-PSS | Many tools, but not Chrome or Edge |
| RSA under 2048, EC P-224, secp256k1, DSA | Not accepted. Browsers cannot connect |

NerdGram says so before you confirm when only some browsers can use the key. Use RSA 4096 or EC P-256 when you have the choice. A certificate signed with SHA-1 or MD5 is not accepted, because browsers refuse it.

Connections use TLS 1.2 or 1.3. The browser and NerdGram agree on the cipher, from the ones Node.js allows. TLS 1.0 and 1.1 are off.

## Turn it on in Settings

![The HTTPS card in Settings, with a box for the identity certificate, the private key, and the CA certificate.](images/https-settings.png)

1. On the NerdGram machine, open NerdGram at `localhost` or `127.0.0.1`, then **Settings**, **HTTPS**. Another computer can see the status there, but not change it.
2. Choose the identity certificate, the private key, and the CA certificate. Or choose **One PFX file with both**, and type its password.
3. Select **Check and turn on**. NerdGram checks the files, then shows who the certificate is for, which names it covers, and when it ends. Nothing has changed yet.
4. Confirm. HTTPS starts at once, without a restart, and the page moves to `https://`.

Save your work in other NerdGram tabs first. They used `http://`, so they have to be opened again. The browser treats the new address as a new site, so what it remembers for NerdGram, such as Appearance, starts fresh. Diagrams are not affected.

The card shows how long the certificate is valid, and warns when 60 days or fewer are left. **Replace certificate** swaps it without a restart. **Turn off HTTPS** deletes NerdGram's copy and goes back to plain HTTP.

NerdGram keeps its copy in the `https` folder beside its own settings file, readable only by the account that runs it. It is never in the diagram folder, so Git sync and backups do not carry the key. When this install keeps its settings inside the diagram folder, Settings refuses the upload, and the variables below are the way to do it.

## Let NerdGram make one

NerdGram can make a self-signed certificate, with nothing to upload and no commands to run.

![The HTTPS card with Let NerdGram make one selected, a box for names and addresses, and a key size.](images/https-generate.png)

1. On the NerdGram machine, open **Settings**, **HTTPS**, and choose **Nothing. Let NerdGram make one**.
2. Type the names and addresses people use to open NerdGram. Leave the box empty for this machine only. `localhost`, `127.0.0.1`, and `::1` are always included.
3. Choose the key size. RSA 4096 is the default. 8192 can take a minute or more to make.
4. Select **Make and turn on**, read the summary, and confirm. HTTPS starts at once.

The certificate signs itself, so **every browser shows a warning the first time**. The connection is encrypted. The browser is saying that no authority vouches for the machine. Accept it once in each browser:

- **Chrome and Edge.** Select **Advanced**, then **Continue to** the address. They ask again after a while.
- **Firefox.** Select **Advanced**, then **Accept the Risk and Continue**.
- **Safari.** Select **Show Details**, then **visit this website**.

Accept it only when you know that the certificate is new. An unexpected warning later can mean that something else is answering. The **Issued to** name is `NerdGram`, and the card shows the names and the end date.

Scripts, `nerdgram` on another machine, and MCP clients cannot accept a warning. **Download the certificate** in the card saves `nerdgram.crt`. Name that file in `NODE_EXTRA_CA_CERTS` or `curl --cacert`, as in [Clients](#clients). It never holds the key. The steps in [Trust the CA on each device](#trust-the-ca-on-each-device) also take this file, but a renewed certificate has to be trusted again. For many devices, use a CA instead.

In Docker, make the certificate on the host. See [Docker](#docker).

## Make a certificate

If your company issues certificates, ask for a server certificate for this machine, its private key, and the CA certificate. Then go to [Turn it on in Settings](#turn-it-on-in-settings).

Otherwise the operating system can make one. Select **How to get a certificate** in the HTTPS card. The guide puts your own names and the key size in the command, and has a button to copy it.

![The certificate guide, with tabs for macOS, Windows, and Linux, and numbered steps.](images/https-guide.png)

The same commands are below, for a machine that people open as `nerdgram.example` or `192.168.1.10`, with 4096-bit keys. Change those names to yours, and keep `localhost`, `127.0.0.1`, and `::1`. A larger number, such as `rsa:8192`, also works. Making those keys can take a few minutes.

### macOS and Linux

1. Open Terminal on the NerdGram machine. On macOS it is in Applications, Utilities. Both systems use `openssl`. macOS has it already, and so do most Linux systems. If yours does not, run `sudo apt install openssl` on Ubuntu or Debian.
2. Change the names in the `subjectAltName` line, then run this.

```bash
(
set -e
umask 077
mkdir -p ~/nerdgram-https
cd ~/nerdgram-https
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
subjectAltName = DNS:nerdgram.example,IP:192.168.1.10,DNS:localhost,IP:127.0.0.1,IP:::1
EOF
[ -f ca.crt ] || openssl req -x509 -newkey rsa:4096 -nodes -sha256 -days 3650 -config ca.cnf -keyout ca.key -out ca.crt
openssl req -new -newkey rsa:4096 -nodes -sha256 -config server.cnf -keyout server.key -out server.csr
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -sha256 -days 730 -extfile server.cnf -extensions ext -out server.crt
echo "Done. The files are in ~/nerdgram-https"
)
```

3. The files are in the `nerdgram-https` folder in your home folder. `open ~/nerdgram-https` shows it on macOS, and `xdg-open ~/nerdgram-https` on Linux.
4. In the HTTPS card, choose **A certificate and a private key**, and add the files.

| File | Where it goes |
| --- | --- |
| `server.crt` | Identity certificate |
| `server.key` | Private key |
| `ca.crt` | CA certificate, and each device that opens NerdGram |
| `ca.key` | Nowhere. Keep it private, and use it to renew |

Anyone who has `ca.key` can make certificates your devices trust. The other files in the folder are settings and leftovers of the command.

### Windows

1. On the NerdGram machine, search for PowerShell in the Start menu. An administrator window is not needed.
2. Change the names in the `2.5.29.17` line, then run this. It asks you to choose a password for the PFX file.

```powershell
$dir = Join-Path $HOME "nerdgram-https"
New-Item -ItemType Directory -Force $dir | Out-Null
$store = "Cert:\CurrentUser\My"
$ca = Get-ChildItem $store | Where-Object { $_.Subject -eq "CN=NerdGram local CA" -and $_.HasPrivateKey } | Select-Object -First 1
if (-not $ca) {
  $ca = New-SelfSignedCertificate -Type Custom -Subject "CN=NerdGram local CA" -KeyAlgorithm RSA -KeyLength 4096 -HashAlgorithm SHA256 -KeyUsage CertSign,CRLSign -CertStoreLocation $store -NotAfter (Get-Date).AddYears(10) -TextExtension @("2.5.29.19={critical}{text}ca=TRUE")
}
$cert = New-SelfSignedCertificate -Type Custom -Subject "CN=NerdGram" -Signer $ca -KeyAlgorithm RSA -KeyLength 4096 -HashAlgorithm SHA256 -KeyUsage DigitalSignature,KeyEncipherment -KeyExportPolicy Exportable -CertStoreLocation $store -NotAfter (Get-Date).AddDays(730) -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.1", "2.5.29.17={text}DNS=nerdgram.example&IPAddress=192.168.1.10&DNS=localhost&IPAddress=127.0.0.1&IPAddress=::1")
$password = Read-Host "Choose a password for server.pfx" -AsSecureString
Export-Certificate -Cert $ca -FilePath (Join-Path $dir "ca.cer") | Out-Null
Export-PfxCertificate -Cert $cert -FilePath (Join-Path $dir "server.pfx") -Password $password -ChainOption EndEntityCertOnly | Out-Null
Write-Host "Done. The files are in $dir"
```

3. The files are in the `nerdgram-https` folder in your user folder. `explorer "$HOME\nerdgram-https"` shows it.
4. In the HTTPS card, choose **One PFX file with both**, add the files, and type the password you chose.

| File | Where it goes |
| --- | --- |
| `server.pfx` | PFX file |
| `ca.cer` | CA certificate, and each device that opens NerdGram |

The CA's private key stays in your own Windows certificate store.

### How long it lasts

The certificate lasts two years, and the CA lasts ten. Run the command again to renew. It uses the same CA, so devices keep trusting it. A new key size applies to the new certificate, and the CA keeps the size it was made with.

## Trust the CA on each device

A certificate from a public authority needs no step here. With your own CA, do this on every device that opens NerdGram, the NerdGram machine included. Copy only the CA certificate to the device. Never copy `ca.key`.

Run the command in the folder that holds the file, then restart the browser. A file from Windows is named `ca.cer`, and one from macOS or Linux is `ca.crt`. Use the name you have.

**macOS.** It asks for your password.

```bash
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ca.crt
```

**Windows.** In PowerShell. Windows asks you to confirm.

```powershell
Import-Certificate -FilePath .\ca.cer -CertStoreLocation Cert:\CurrentUser\Root
```

**Ubuntu and Debian.** The file has to be PEM and end in `.crt`. Change a `ca.cer` from Windows with `openssl x509 -inform DER -in ca.cer -out ca.crt`.

```bash
sudo cp ca.crt /usr/local/share/ca-certificates/nerdgram-ca.crt && sudo update-ca-certificates
```

**Fedora and Red Hat.**

```bash
sudo cp ca.crt /etc/pki/ca-trust/source/anchors/nerdgram-ca.crt && sudo update-ca-trust
```

Chrome and Firefox on Linux keep their own list. Import the CA certificate in the browser's settings, under Certificates, Authorities. If Firefox on another system still warns, import it there the same way.

**iPhone and iPad.** Send the file to the device and open it. Install the profile in Settings, then turn it on under General, About, Certificate Trust Settings.

**Android.** In Settings, search for "CA certificate" and install the file. The place differs by maker.

## Use a DNS name

NerdGram answers only to addresses it knows, over HTTP and HTTPS alike. `localhost` and the machine's own addresses are known when Host lets NerdGram use them. A DNS name in the certificate is not known by itself. The HTTPS card lists the ones that are missing.

Add the name to `NERDGRAM_ALLOWED_HOSTS`, and its `https://` address to `NERDGRAM_CORS_ORIGINS`. Then [restart NerdGram](#restart-nerdgram). The HTTPS card has these lines filled in with your names.

```bash
NERDGRAM_ALLOWED_HOSTS=nerdgram.example \
NERDGRAM_CORS_ORIGINS=https://nerdgram.example:8787 \
npm start
```

An `http://` origin already listed there for this port counts as its `https://` form while HTTPS is on.

## Set it up with files

Set these, then [restart NerdGram](#restart-nerdgram). The files stay where they are. They win over a certificate from Settings.

| Variable | What it is |
| --- | --- |
| `NERDGRAM_TLS_CERT` | The identity certificate file |
| `NERDGRAM_TLS_KEY` | Its private key file. Leave it out when the certificate file also holds the key |
| `NERDGRAM_TLS_CA` | The CA certificate file, with any intermediates |
| `NERDGRAM_TLS_PFX` | A PFX file, instead of the certificate and key |
| `NERDGRAM_TLS_PASSPHRASE_FILE` | A file that holds the password of the key or the PFX |
| `NERDGRAM_HTTPS` | `off` starts over plain HTTP whatever else is set |

```bash
NERDGRAM_TLS_CERT=/etc/nerdgram/server.crt \
NERDGRAM_TLS_KEY=/etc/nerdgram/server.key \
NERDGRAM_TLS_CA=/etc/nerdgram/ca.crt \
npm start
```

In PowerShell, set each one first:

```powershell
$env:NERDGRAM_TLS_PFX = "C:\nerdgram\server.pfx"
$env:NERDGRAM_TLS_PASSPHRASE_FILE = "C:\nerdgram\password.txt"
$env:NERDGRAM_TLS_CA = "C:\nerdgram\ca.cer"
npm start
```

The log says `HTTPS is on for` and lists the names. Limit the key file to the account that runs NerdGram, for example with `chmod 600`.

A DNS name also needs the two settings in [Use a DNS name](#use-a-dns-name).

`npm run dev` does not use HTTPS.

## Docker

Mount the folder with the files read-only, and set the variables to the paths inside the container. The container runs as uid 1001, which has to be able to read them.

```yaml
services:
  nerdgram:
    volumes:
      - nerdgram-data:/data
      - ./certs:/certs:ro
    environment:
      NERDGRAM_TLS_CERT: /certs/server.crt
      NERDGRAM_TLS_KEY: /certs/server.key
      NERDGRAM_TLS_CA: /certs/ca.crt
```

Then replace the container, for example with `docker compose up -d`. A stop and start is not enough. See [Restart NerdGram](#restart-nerdgram).

The certificate names the address people use for the host, not the container. The health check and `docker exec nerdgram1337 nerdgram` use HTTPS by themselves.

## Restart NerdGram

Most certificate changes need no restart. The HTTPS card says so under **Do I need to restart NerdGram?**, with commands for the way this NerdGram runs. It opens by itself when a restart is needed.

| What changed | Node | Docker |
| --- | --- | --- |
| HTTPS turned on or off in Settings, or a certificate made, renewed, or replaced there | Nothing to do | Not available |
| Certificate files replaced under the same names | Nothing to do. They are read within a minute | Nothing to do. They are read within a minute |
| A `NERDGRAM_` variable | Stop and start | Replace the container |
| Host in Settings | Stop and start | Not available |
| A mounted folder or a port | | Replace the container |

**Node.** Save open work. In the terminal window where NerdGram runs, press Ctrl+C. Set the variable and run `npm start` in the NerdGram folder. If a service starts NerdGram, such as systemd or Windows Task Scheduler, set the variable there and restart the service.

**Docker.** A container keeps the settings it was created with. `docker stop` then `docker start`, `docker restart`, and `docker compose restart` all bring back the same container with the **old** settings. To use a changed one, replace the container.

| Command | Uses changed settings | Keeps the diagrams |
| --- | --- | --- |
| `docker stop` then `docker start`, or `docker compose restart` | No | Yes |
| `docker compose up -d` | Yes | Yes |
| `docker compose down`, then `docker compose up -d` | Yes | Yes |
| `docker compose down -v` | | **No. It deletes the volume** |

With Compose, change `compose.yaml` or `.env`, then run this in the same folder. `down` is not needed first.

```bash
docker compose up -d
```

With `docker run`, remove the container, then run your full command again with the new `-e` and `-v` parts:

```bash
docker stop nerdgram1337 && docker rm nerdgram1337
```

The diagrams stay as long as `/data` is a mounted volume or folder, such as `-v nerdgram-data:/data`. Without one, they are in the container and go with it. [Copy them out](data-and-backups.md) first.

## Clients

**On the NerdGram machine.** `nerdgram` and `nerdgram mcp` need no change. They trust the certificate that the running server published for local commands, for loopback addresses only.

**On another machine.** Use the `https://` address, such as `NERDGRAM_URL=https://nerdgram.example:8787`. With a private CA, each device has to trust that CA. Node.js tools, including `nerdgram` and many MCP clients, may not read the operating system's list. Set `NODE_EXTRA_CA_CERTS` to the CA certificate file for them.

```bash
export NODE_EXTRA_CA_CERTS=/path/to/ca.crt
export NERDGRAM_URL=https://nerdgram.example:8787
nerdgram list
```

`curl` takes the CA certificate with `--cacert ca.crt`.

Do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`. That turns off the check that makes HTTPS safe.

## Renewal

**One that NerdGram made.** Select **Renew certificate**. NerdGram makes a new one with the same names and key size, for two more years, and uses it without a restart. Every browser warns once more, because the certificate is new. NerdGram therefore does not renew it without asking. To change the names or the key size, select **Replace certificate**.

**One that you uploaded.** Select **Replace certificate**, and choose the new files.

**Files named by variables.** NerdGram checks once a minute. Replace them in place and the new certificate is used without a restart. When the new files cannot be used, for example because the key has not been replaced yet, the earlier certificate keeps serving and the log says why.

An expired certificate keeps serving, and browsers show a warning. NerdGram never goes back to clear text by itself.

## Expiry warnings

The dashboard shows a warning when the certificate has 60 days or fewer left, and after it has expired. This works for every kind of certificate, in Docker too.

NerdGram checks when the certificate ends every 12 hours and keeps the answer, so opening or refreshing the dashboard does not check again. It also checks when it starts, and when the certificate changes.

**×** hides the warning until the next check. If the certificate still has 60 days or fewer, the warning comes back then. It goes away for good when the certificate is renewed or replaced, or when HTTPS is turned off. Each browser hides it for itself.

## Several installs on one library

HTTPS belongs to an install, not to the library. In [Mode B](team-use.md#mode-b-several-instances-on-one-library), each computer has its own certificate, or none. One CA can sign them all, so devices trust it once.

## Reverse proxies

NerdGram can still sit behind a proxy that handles HTTPS. Leave NerdGram's own HTTPS off and forward to `127.0.0.1:8787`.

Creating tokens, signing in to Git sync, and choosing a backup folder are limited to the NerdGram machine. A proxy on that machine connects from loopback for everyone it serves, so NerdGram also looks for signs of a proxy. A request does not count as local when it has a `Forwarded`, `Via`, `X-Forwarded-*`, or `X-Real-IP` header, or when its `Host` or `Origin` names another address.

**Have the proxy send `X-Forwarded-For`.** A proxy that sends none of those, and replaces `Host` with a loopback address, looks exactly like a program on the NerdGram machine. NerdGram cannot tell the difference. In nginx, set:

```text
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

## Settings routes

The card uses these browser routes. They are not part of `/api/v1`, so `nerdgram` and MCP do not have them.

| Route | What it does |
| --- | --- |
| `GET /api/https` | Whether HTTPS is on, who the certificate is for, when it ends, and any renewal problem. It never includes the key |
| `GET /api/https/expiry` | The kept answer of the last expiry check, and when it was made |
| `GET /api/https/certificate` | The certificate as a file, with its CA when there is one. Never the key |
| `POST /api/https/generate` | Makes a self-signed certificate and turns HTTPS on. `names` and `keySize` are optional, and a renewal keeps the ones in use |
| `POST /api/https/check` | Checks files and changes nothing |
| `POST /api/https` | Checks files, keeps them, and turns HTTPS on |
| `DELETE /api/https` | Deletes NerdGram's copy and turns HTTPS off |

The `POST` and `DELETE` routes work only on the NerdGram machine. Another computer gets **403** with code `local_only`.

## When something is wrong

**NerdGram does not start.** HTTPS is set up and the certificate cannot be used. The message names the file and the reason. Fix it, or set `NERDGRAM_HTTPS=off` to start over plain HTTP. For a certificate from Settings that no longer loads, start once with `NERDGRAM_HTTPS=off` and delete `certificate.json` in the `https` folder beside NerdGram's settings file, normally `~/.nerdgram/https`. Then start without the variable and add the certificate again.

**The browser warns about the certificate.** For one that NerdGram made, this is expected the first time and after each renewal. See [Let NerdGram make one](#let-nerdgram-make-one). Otherwise the device does not trust the CA, the address is not one of the names in the certificate, or the certificate has expired. See [Trust the CA on each device](#trust-the-ca-on-each-device).

**The browser says there is no common cipher, or `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`.** The browser cannot use that kind of key. See [Certificates and keys that work](#certificates-and-keys-that-work). To get back in, use a browser that can, or start with `NERDGRAM_HTTPS=off`.

**NerdGram blocked this address.** The name is not in the allowed list. See [Use a DNS name](#use-a-dns-name).

**A script gets `https_required`.** It still uses `http://`. Change the address.

**A local command says the certificate has expired.** Renew the certificate. The server itself is still running.

## See also

- [Security model](security.md)
- [Configuration](configuration.md)
- [Install](install.md)
- [MCP server](mcp.md)
- [Documentation index](README.md)
