# HTTPS

Encrypt everything NerdGram sends over the network, and choose which other servers it trusts. Use a certificate you supply, or let NerdGram make one.

[Back to the documentation index](README.md)

## Contents

- [What it covers](#what-it-covers)
- [Which certificate goes where](#which-certificate-goes-where)
- [What you need](#what-you-need)
- [Certificates and keys that work](#certificates-and-keys-that-work)
- [Pick a way to set it up](#pick-a-way-to-set-it-up)
- [Turn it on in Settings](#turn-it-on-in-settings)
- [Let NerdGram make one](#let-nerdgram-make-one)
- [Have an authority sign one](#have-an-authority-sign-one)
- [Make a certificate](#make-a-certificate)
- [Trust the CA on each device](#trust-the-ca-on-each-device)
- [Use a DNS name](#use-a-dns-name)
- [Set it up with files](#set-it-up-with-files)
- [Docker](#docker)
- [Restart NerdGram](#restart-nerdgram)
- [Clients](#clients)
- [Renewal](#renewal)
- [Expiry warnings](#expiry-warnings)
- [Trust another server](#trust-another-server)
- [Several installs on one library](#several-installs-on-one-library)
- [Reverse proxies](#reverse-proxies)
- [Settings routes](#settings-routes)
- [When something is wrong](#when-something-is-wrong)

## What it covers

HTTPS is optional. With no certificate, NerdGram uses plain HTTP, the same as before.

With a certificate, **the whole application uses HTTPS only**: the web UI, `/api/v1`, and `/mcp`, on the same port. Clear text is refused, including from the same machine. A page opened at the old `http://` address goes to `https://`. Any other clear-text request is **403** with code `https_required`, and nothing in it is used.

HTTPS is not a login. The browser routes still have no accounts, so anyone who can reach the port can use them. Keep limiting the port, as in [Security model](security.md).

Git sync and update checks are outgoing connections. The other server's certificate protects them, and turning HTTPS on or off here does not change them. When NerdGram does not trust that certificate, see [Trust another server](#trust-another-server).

## Which certificate goes where

Settings has two cards for certificates. They work in opposite directions.

| You want to | Where | What to add |
| --- | --- | --- |
| Have browsers, scripts, and MCP clients connect to NerdGram over HTTPS | **HTTPS for NerdGram** | NerdGram's own certificate, its private key, and the CA that signed it |
| Have NerdGram connect to another server that has a private or self-signed certificate | **Servers NerdGram trusts** | The other server's certificate, or the CA that signed it. Never a private key |
| Have a browser or another program stop warning about NerdGram | On that device, not in NerdGram | The CA from the first row, or the certificate from **Download the certificate** |

**The CA certificate box under HTTPS for NerdGram is only for NerdGram's own certificate.** A CA added there does not make NerdGram trust other servers. When one company CA signed both, add it in both cards.

For the last row, see [Trust the CA on each device](#trust-the-ca-on-each-device) for browsers and [Clients](#clients) for programs. A program that connects to NerdGram, such as a monitoring tool, decides for itself what it trusts.

## Pick a way to set it up

![The HTTPS for NerdGram card in Settings, with four ways to set up HTTPS and the restart help closed below them.](images/https-settings.png)

**Settings**, **HTTPS for NerdGram** asks **How do you want to set up HTTPS?** Select a choice to see its steps.

| Choice | Good for | Browser warning | Steps |
| --- | --- | --- | --- |
| **Quick setup** | One person, or a few devices | Each browser warns the first time | [Let NerdGram make one](#let-nerdgram-make-one) |
| **No browser warnings** | Several devices you look after | None, once each device trusts your CA | [Make a certificate](#make-a-certificate) |
| **I already have a certificate** | Files from your company or an authority | None when devices trust the CA that signed it | [Turn it on in Settings](#turn-it-on-in-settings) |
| **Have an authority sign one** | A public name, or a company with its own CA | None when devices trust that authority | [Have an authority sign one](#have-an-authority-sign-one) |

**Quick setup** makes one certificate that signs itself, with no CA. **No browser warnings** makes a CA of your own and a certificate that it signed.

Once HTTPS is on, the card shows the certificate and when it ends. The choices come back when you select **Replace certificate**.

Docker published on `127.0.0.1` works the same way. In any other Docker setup, the card has the same choices with the steps for the host. See [Docker](#docker).

## What you need

The quickest way needs none of this. [Let NerdGram make one](#let-nerdgram-make-one), and accept the browser's warning. To avoid the warning, use a certificate that devices trust. For that you need:

- An **identity certificate** for this machine. It has to list the names and addresses people type to open NerdGram, as Subject Alternative Names. Add `localhost` and `127.0.0.1` for use on the machine itself.
- Its **private key**.
- The **CA certificate** that signed it, with any intermediates. NerdGram checks that the CA signed the certificate, and sends the intermediates to browsers.

The certificate can come from a public authority or from your company's own. NerdGram can make the signing request they ask for, and then you need no private key file. See [Have an authority sign one](#have-an-authority-sign-one). [Make a certificate](#make-a-certificate) says how the operating system can make one with a CA of your own.

There are two ways to give NerdGram the files. Use Settings with Node.js, or in Docker published on `127.0.0.1`. Use files on a server with no browser, or when a tool renews the certificate for you.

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

1. On the NerdGram machine, open **Settings**, **HTTPS for NerdGram**. Another computer can see the status there, but not change it. [Where it can be changed](#where-it-can-be-changed) says which addresses count.
2. Select **I already have a certificate**. Add the identity certificate, the private key, and the CA certificate. Or choose **One PFX file with both**, and type its password.
3. Select **Check and turn on**. NerdGram checks the files, then shows who the certificate is for, which names it covers, and when it ends. Nothing has changed yet.
4. Confirm. HTTPS starts at once, without a restart, and the page moves to `https://`.

Save your work in other NerdGram tabs first. They used `http://`, so they have to be opened again. The browser treats the new address as a new site, so what it remembers for NerdGram, such as Appearance, starts fresh. Diagrams are not affected.

The card shows how long the certificate is valid, and warns when 60 days or fewer are left. A certificate that NerdGram made can [renew automatically](#automatic-renewal) instead. **Replace certificate** swaps it without a restart. **Turn off HTTPS** deletes NerdGram's copy and goes back to plain HTTP.

NerdGram keeps its copy in the `https` folder beside its own settings file, readable only by the account that runs it. In Docker that is `/data/.meta/https`. Git sync and backups do not carry the key. When a Node.js install keeps its settings inside the diagram folder, Settings refuses the upload, and the variables below are the way to do it.

### Where it can be changed

NerdGram has no login, so only the computer that runs it can change HTTPS and [trusted servers](#trust-another-server).

| NerdGram runs | Open it at | Change it in Settings |
| --- | --- | --- |
| With Node.js | `localhost` or `127.0.0.1` | Yes |
| With Node.js, on a network address | That address, on the same computer, such as `https://192.168.1.10:8787` | Yes |
| In Docker, published on `127.0.0.1` with [`NERDGRAM_LOOPBACK_PUBLISH`](github-sync.md#sign-in-with-a-browser-in-docker) | `localhost` or `127.0.0.1` | Yes |
| In Docker, any other way | Any address | No. Use [`nerdgram https`](#manage-it-in-a-terminal) on the Docker host |
| Either way | From another computer, or by a DNS name | No |

On its own network address, NerdGram checks that the connection comes from the very address it goes to, and that the browser opened that IP address and port. Creating tokens, signing in to Git sync, and choosing a backup folder still need `127.0.0.1`.

### From a new install to HTTPS on your network

1. Open NerdGram at `127.0.0.1`. In **Settings**, **HTTPS for NerdGram**, select **Quick setup**, and type this computer's network address, such as `192.168.1.10`. `127.0.0.1` is always included.
2. In Docker, also select **Renew automatically**, because Settings cannot change the certificate after the move.
3. Select **Make and turn on**. The page moves to `https://127.0.0.1:8787`.
4. Follow the link to **Address and port**. With Node.js, save the network address and restart. In Docker, follow **Open it to your network**.
5. Open `https://192.168.1.10:8787`, and accept the warning once.

## Let NerdGram make one

NerdGram can make a self-signed certificate, with nothing to upload and no commands to run.

![The HTTPS for NerdGram card with Quick setup selected, a box for names and addresses, a key size, and Renew automatically.](images/https-generate.png)

1. On the NerdGram machine, open **Settings**, **HTTPS for NerdGram**, and select **Quick setup**.
2. Type the names and addresses people use to open NerdGram. Leave the box empty for this machine only. `localhost`, `127.0.0.1`, and `::1` are always included.
3. Choose the key size. RSA 4096 is the default. 8192 can take a minute or more to make.
4. To have NerdGram renew it for you, select **Renew automatically**. It is off unless you choose it. See [Automatic renewal](#automatic-renewal).
5. Select **Make and turn on**, read the summary, and confirm. HTTPS starts at once.

The certificate signs itself, so **every browser shows a warning the first time**. The connection is encrypted. The browser is saying that no authority vouches for the machine. Accept it once in each browser:

- **Chrome and Edge.** Select **Advanced**, then **Continue to** the address. They ask again after a while.
- **Firefox.** Select **Advanced**, then **Accept the Risk and Continue**.
- **Safari.** Select **Show Details**, then **visit this website**.

Accept it only when you know that the certificate is new. An unexpected warning later can mean that something else is answering. The **Issued to** name is `NerdGram`, and the card shows the names and the end date.

Scripts, `nerdgram` on another machine, and MCP clients cannot accept a warning. **Download the certificate** in the card saves `nerdgram.crt`. Name that file in `NODE_EXTRA_CA_CERTS` or `curl --cacert`, as in [Clients](#clients). It never holds the key. The steps in [Trust the CA on each device](#trust-the-ca-on-each-device) also take this file, but a renewed certificate has to be trusted again. For many devices, use a CA instead.

In Docker published on `127.0.0.1`, the steps are the same. In any other Docker setup, one command does it. See [Docker](#docker).

## Have an authority sign one

A public authority, or your company's CA, signs a certificate from a **certificate signing request** (CSR). NerdGram can make the request, keep its private key, and install the certificate that comes back.

![The HTTPS for NerdGram card with a signing request that waits for its certificate, buttons to download, copy, and delete it, and boxes for the signed certificate and the CA chain.](images/https-request.png)

1. On the NerdGram machine, open **Settings**, **HTTPS for NerdGram**, and select **Have an authority sign one**. When HTTPS is already on, select **Replace certificate** first.
2. Type the names and addresses people use to open NerdGram. Nothing is added for you. Public authorities refuse `localhost`, private addresses such as `192.168.1.10`, and internal names. A company CA may accept them.
3. Choose the key size. RSA 4096 is the default. Many public authorities refuse 8192. Fill in the organization, city, state, and country only when your authority asks for them.
4. Select **Create signing request**. Then select **Download CSR**, or **Copy CSR**, and give it to your authority. It holds no secret.
5. When the certificate comes back, open the same card. Add it as **Signed certificate**, and add the **CA chain** if your authority sent one as a separate file.
6. Select **Check and install**, read the summary, and confirm. HTTPS starts, or the certificate is swapped, without a restart.

The request waits as long as it has to, also through a restart. Until its certificate is installed, nothing else changes: HTTPS stays off, or the current certificate keeps serving. One request can wait at a time.

The summary says when the authority left out a name you asked for, and when no CA certificate came with the file. If the name people use is new to NerdGram, also see [Use a DNS name](#use-a-dns-name). When the certificate does not list `localhost`, the browser on the NerdGram machine warns there, so open NerdGram by its name.

### What is kept and deleted

The private key is what makes the signed certificate usable. NerdGram checks that the certificate was made from the waiting request by comparing it with that key.

| What happens | Request | Its private key |
| --- | --- | --- |
| You create, download, or copy the request | Kept | Kept on the NerdGram machine. It is never in the file |
| The certificate fails a check | Kept, so you can try again | Kept |
| The certificate is installed | Deleted | Saved with the certificate, and the waiting copy is deleted |
| You turn HTTPS off, or use another certificate | Kept | Kept |
| You select **Delete request** | Deleted | **Deleted for good** |

**Deleting a request cannot be undone.** A certificate made from it can then never be installed, even if your authority has already issued it. Ask the authority to issue it again from a new request.

The request is in the same `https` folder as the certificate, readable only by the account that runs NerdGram. Git sync and backups do not carry it.

To renew, select **Replace certificate** and create a new request. Each request has a new key.

### In Docker, or with files

Settings cannot make the request in any of these cases:

- Docker that is open to a network
- the `NERDGRAM_TLS_` variables name the files
- a Node.js install keeps its settings inside the diagram folder

Make the key and the request with `openssl` instead. On Windows, use Git Bash or WSL. Change the names in the `CN` and `subjectAltName` lines first. The card has the same command with your names filled in: select **Have an authority sign one**, then **Open the guide**. When variables already name the files, select **How to make a signing request**.

```bash
(
set -e
umask 077
mkdir -p ~/nerdgram-https
cd ~/nerdgram-https
cat > request.cnf <<'EOF'
[req]
prompt = no
distinguished_name = dn
req_extensions = ext
[dn]
CN = nerdgram.example
[ext]
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:nerdgram.example
EOF
[ ! -e request.key ] || { echo "request.key is already there. Move it away to start over."; exit 1; }
openssl req -new -newkey rsa:4096 -nodes -sha256 -config request.cnf -keyout request.key -out request.csr
echo "Done. Send request.csr to your authority, and keep request.key"
)
```

Send `request.csr` to the authority, and keep `request.key`. Use the certificate that comes back for `NERDGRAM_TLS_CERT`, `request.key` for `NERDGRAM_TLS_KEY`, and the CA chain for `NERDGRAM_TLS_CA`. See [Set it up with files](#set-it-up-with-files).

## Make a certificate

If your company issues certificates, send it a [signing request](#have-an-authority-sign-one). Or ask for a server certificate for this machine, its private key, and the CA certificate, and go to [Turn it on in Settings](#turn-it-on-in-settings).

Otherwise the operating system can make one, with a CA of your own. Under **HTTPS for NerdGram**, select **No browser warnings**, then **Open the guide**. When variables name the files, or on another computer, select **How to make your own CA** instead. The guide puts your own names and the key size in the command, and has a button to copy it.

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
4. Under **HTTPS for NerdGram**, **No browser warnings**, choose **A certificate and a private key**, and add the files.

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
4. Under **HTTPS for NerdGram**, **No browser warnings**, choose **One PFX file with both**, add the files, and type the password you chose.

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

NerdGram answers only to addresses it knows, over HTTP and HTTPS alike. `localhost` and the machine's own addresses are known when Host lets NerdGram use them. A DNS name in the certificate is not known by itself. The **HTTPS for NerdGram** card lists the ones that are missing.

Add the name to `NERDGRAM_ALLOWED_HOSTS`, and its `https://` address to `NERDGRAM_CORS_ORIGINS`. Then [restart NerdGram](#restart-nerdgram). The **HTTPS for NerdGram** card has these lines filled in with your names.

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

When the port is published on `127.0.0.1` and the container has `NERDGRAM_LOOPBACK_PUBLISH`, use [Settings](#turn-it-on-in-settings), as with Node.js. The current `compose.yaml` and `docker run` command set it. For an older `compose.yaml`, [add that line](github-sync.md#sign-in-with-a-browser-in-docker).

The certificate and its key are in `/data/.meta/https`, readable only by the container's user, so a new container keeps them. Anyone who can read the volume as that user or as root can read the key. Containers that share a volume share the certificate, and one that is already running picks up a turn-on or turn-off when it starts again.

### Manage it in a terminal

A container that is open to a network cannot tell its host from other computers, so Settings shows these commands instead. Run them on the Docker host. None needs a restart.

| Command | What it does |
| --- | --- |
| `docker exec nerdgram1337 nerdgram https status` | Shows the certificate, its names, and when it ends |
| `docker exec nerdgram1337 nerdgram https make 192.168.1.10 --auto-renew` | Makes a certificate for these names and addresses, and turns HTTPS on |
| `docker exec nerdgram1337 nerdgram https renew` | Makes the next one, with the same names and key size |
| `docker exec nerdgram1337 nerdgram https auto-renew on` | Turns [automatic renewal](#automatic-renewal) on, or `off` |
| `docker exec nerdgram1337 nerdgram https off` | Deletes the certificate and key, and goes back to plain HTTP |

`make` and `off` ask for `--yes` before they delete a certificate that NerdGram did not make.

### Mount certificate files

Files on the host suit a tool that renews the certificate for you. They win over a certificate from Settings.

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

Most certificate changes need no restart. The **HTTPS for NerdGram** card has a closed section at the bottom, **Do I need to restart NerdGram?**, with commands for the way this NerdGram runs. It opens by itself when a DNS name still has to be allowed, or when `NERDGRAM_HTTPS=off` is set. In Docker it is called **How to restart NerdGram** until HTTPS is on.

| What changed | Node | Docker |
| --- | --- | --- |
| HTTPS turned on or off in Settings, or a certificate made, renewed, or replaced there, by hand or automatically | Nothing to do | Nothing to do |
| Certificate files replaced under the same names | Nothing to do. They are read within a minute | Nothing to do. They are read within a minute |
| A `NERDGRAM_` variable | Stop and start | Replace the container |
| Host in Settings | Stop and start | Not available |
| A mounted folder or a port | | Replace the container |

**Node.** Save open work. In the terminal window where NerdGram runs, press Ctrl+C. Or run `npm stop` in the NerdGram folder, from any terminal. Set the variable and run `npm start` in the NerdGram folder. With nothing to set, `npm restart` does both. See [Stop and restart](install.md#nodejs). If a service starts NerdGram, such as systemd or Windows Task Scheduler, set the variable there and restart the service.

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

**One that NerdGram made.** Select **Renew certificate**. NerdGram makes a new one with the same names and key size, for two more years, and uses it without a restart. Every browser warns once more, because the certificate is new. NerdGram does this by itself only when [Automatic renewal](#automatic-renewal) is on. To change the names or the key size, select **Replace certificate**.

**One that you uploaded, or that an authority signed.** Select **Replace certificate**, and choose the new files or create a new [signing request](#have-an-authority-sign-one).

**Files named by variables.** NerdGram checks once a minute. Replace them in place and the new certificate is used without a restart. When the new files cannot be used, for example because the key has not been replaced yet, the earlier certificate keeps serving and the log says why.

An expired certificate keeps serving, and browsers show a warning. NerdGram never goes back to clear text by itself.

### Automatic renewal

**Renew automatically** is a checkbox in **Settings**, **HTTPS for NerdGram**, for a certificate that NerdGram made. It is off by default. Choose it when you make the certificate, or at any time later on the NerdGram machine.

With it on, NerdGram makes the next certificate 10 days before the current one ends. It keeps the names and key size, lasts two more years, and starts working without a restart. The card shows the renewal date. If NerdGram was not running that day, it renews when it starts.

Before you turn it on, know what happens on the day it renews:

- Each browser warns once more, and you accept the new certificate as you did the first time. An open NerdGram tab cannot save until then. If you have unsaved work, leave that tab open, open NerdGram in a new tab, accept the certificate there, and then save.
- A script, MCP client, or device that trusts the old `nerdgram.crt` stops connecting until it has the new file. Commands on the NerdGram machine keep working.

Where many devices or scripts connect, a certificate from a CA is a better fit. Devices trust the CA, so a new certificate changes nothing for them.

If a renewal fails, the current certificate keeps working, the card and the log say why, and NerdGram tries again every hour. The dashboard warning comes back too.

It is not offered for a certificate that you uploaded, or for files named by variables. NerdGram did not make those and cannot sign the next one.

## Expiry warnings

The dashboard shows a warning when the certificate has 60 days or fewer left, and after it has expired. This works for every kind of certificate, in Docker too.

While [Automatic renewal](#automatic-renewal) is on and working, there is nothing to do, so the warning is not shown. It appears if a renewal fails or the certificate has expired.

NerdGram checks when the certificate ends every 12 hours and keeps the answer, so opening or refreshing the dashboard does not check again. It also checks when it starts, and when the certificate changes.

**×** hides the warning until the next check. If the certificate still has 60 days or fewer, the warning comes back then. It goes away for good when the certificate is renewed or replaced, or when HTTPS is turned off. Each browser hides it for itself.

## Trust another server

NerdGram connects out for [Git sync](github-sync.md), update checks, and a sync of the [syntax reference](features.md#syntax-reference). It checks the certificate of each server. Public certificates, such as GitHub's, work with nothing to set up.

Add a certificate when:

- Your company's Git server has a certificate from the company's own CA.
- A server on your network has a self-signed certificate.
- A proxy that inspects TLS signs all HTTPS traffic with its own root. See [Corporate TLS inspection](troubleshooting.md#corporate-tls-inspection).

### Get the right file

| The other server has | Add |
| --- | --- |
| A certificate signed by a private CA | The CA's root certificate. A file that also holds intermediates is fine |
| A self-signed certificate | That certificate |

Ask the person who runs the server for the file and its SHA-256 fingerprint. PEM, DER, and P7B files work, whatever the extension. You never need the server's private key, and nobody should send it to you.

If you give NerdGram a certificate that a CA signed, it says which CA to add instead.

### Add it in Settings

![The Servers NerdGram trusts card with one certificate authority and one server, each with a Remove button.](images/trusted-servers.png)

These steps are the same with Node.js and in Docker published on `127.0.0.1`. Docker needs `NERDGRAM_LOOPBACK_PUBLISH`, which the current `compose.yaml` and `docker run` command set. See [Add it in Docker](#add-it-in-docker).

1. On the NerdGram machine, open **Settings**, **Servers NerdGram trusts**. It also works at that computer's [own network address](#where-it-can-be-changed).
2. Select **Add a certificate**, or drop the file on it. Nothing has changed yet.
3. Compare the SHA-256 fingerprint with the one you were given. If they differ, cancel.
4. Select **Trust**. It works at once, without a restart.

To stop trusting a certificate, select **Remove**. That also works at once: NerdGram drops its outgoing connections, and a sync that was running can fail and try again. If NerdGram cannot drop them, the card says to restart, with the command to run.

An expired certificate stays in the list with an **Expired** badge, and connections that need it fail. Add the new one, then remove the old one.

### Add it in Docker

When the port is published on `127.0.0.1` and the container has `NERDGRAM_LOOPBACK_PUBLISH`, use [Settings](#add-it-in-settings), as with Node.js. For an older `compose.yaml`, [add that line](github-sync.md#sign-in-with-a-browser-in-docker). The list is in the data folder, so it stays when you replace the container.

In any other Docker setup, the card shows the list and these commands, with one to remove each certificate. Run them on the Docker host, in the folder that holds the certificate.

See what the file holds. This changes nothing.

```bash
docker exec -i nerdgram1337 nerdgram trust add - < certificate.pem
```

If the fingerprint is right, trust it. No restart is needed.

```bash
docker exec -i nerdgram1337 nerdgram trust add - --yes < certificate.pem
```

PowerShell has no `<`. There, send a PEM file like this, and add `--yes` in the same way:

```powershell
Get-Content certificate.pem | docker exec -i nerdgram1337 nerdgram trust add -
```

List what was added, and remove one by its fingerprint:

```bash
docker exec nerdgram1337 nerdgram trust list
```

```bash
docker exec nerdgram1337 nerdgram trust remove <fingerprint>
```

On a Node install without a browser, use the same commands without `docker exec`, such as `nerdgram trust add certificate.pem --yes`.

### What trusting it means

- **A CA can vouch for any server.** NerdGram then believes every certificate that CA signs, whatever name is on it. Add only a CA you would trust with your Git token. The certificate of one server is the smaller choice.
- **The other checks stay on.** The server's name has to be in its certificate, and the certificate has to be current. NerdGram has no setting that turns checking off.
- **It adds to the public authorities.** It does not replace them.
- **It is only for what NerdGram connects to.** It changes nothing for browsers, for other programs, or for `nerdgram` on another computer. **Update now** runs `git` and `npm`, which use their own lists.

### Where the list is kept

The list holds public certificates only. On a Node install it is `trusted-servers.json` beside NerdGram's settings file, normally `~/.nerdgram`, and belongs to that install. In Docker it is `/data/.meta/trusted-servers.json`, so a new container keeps it. Containers that share a volume share the list, and each reads it when it starts. Git sync and backups leave it out.

### With a variable instead

`NODE_EXTRA_CA_CERTS` is a variable of Node.js itself. Name a PEM file in it, with one or more certificates, and restart. It works beside the list in Settings, and suits an install that is set up by a script. It also applies to the `npm` that **Update now** runs.

- The file has to be PEM. Node.js ignores a DER file **without a warning**. Convert it with `openssl x509 -inform DER -in server.cer -out server.pem`.
- Node.js reads it only when it starts.

The Docker steps are in [Corporate TLS inspection](troubleshooting.md#mount-the-file-and-point-node-at-it).

Adding certificates while NerdGram runs needs Node.js 22.19 or 24.5, or later. The published image has it. On an older Node.js, the card says so, and this variable is the way.

## Several installs on one library

HTTPS belongs to an install, not to the library. In [Mode B](team-use.md#mode-b-several-instances-on-one-library), each computer has its own certificate, or none. One CA can sign them all, so devices trust it once.

## Reverse proxies

NerdGram can still sit behind a proxy that handles HTTPS. Leave NerdGram's own HTTPS off and forward to `127.0.0.1:8787`.

Creating tokens, signing in to Git sync, and choosing a backup folder are limited to the NerdGram machine. A proxy on that machine connects from loopback for everyone it serves, so NerdGram also looks for signs of a proxy. A request does not count as local when it has a `Forwarded`, `Via`, `X-Forwarded-*`, or `X-Real-IP` header, or when its `Host` or `Origin` names another address.

For HTTPS and trusted servers, the computer's own network address counts too. That stops when `NERDGRAM_CORS_ORIGINS` names an address on another port, which is how a proxy is set up.

**Have the proxy send `X-Forwarded-For`.** A proxy that sends none of those, and replaces `Host` with the address it forwards to, looks exactly like a program on the NerdGram machine. NerdGram cannot tell the difference. In nginx, set:

```text
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

## Settings routes

The two cards use these browser routes. They are not part of `/api/v1`, so MCP does not have them. `nerdgram https` and `nerdgram trust` use them too.

| Route | What it does |
| --- | --- |
| `GET /api/https` | Whether HTTPS is on, who the certificate is for, when it ends, any renewal problem, and a waiting signing request. It never includes the key |
| `GET /api/https/expiry` | The kept answer of the last expiry check, and when it was made |
| `GET /api/https/certificate` | The certificate as a file, with its CA when there is one. Never the key |
| `POST /api/https/generate` | Makes a self-signed certificate and turns HTTPS on. `names`, `keySize`, and `autoRenew` are optional, and a renewal keeps the ones in use |
| `POST /api/https/request` | Makes a private key and a signing request. `names` is needed. `keySize`, `organization`, `city`, `state`, and `country` are optional |
| `GET /api/https/request` | The waiting signing request as a file. Never the key. Only on the NerdGram machine |
| `DELETE /api/https/request/<id>` | Deletes the waiting request and its private key |
| `PUT /api/https/auto-renew` | Turns automatic renewal on or off with `enabled`, for a certificate that NerdGram made |
| `POST /api/https/check` | Checks files and changes nothing. With `request` set to true, the key is the one from the waiting request |
| `POST /api/https` | Checks files, keeps them, and turns HTTPS on. With `request` set to true, it then deletes the waiting request |
| `DELETE /api/https` | Deletes NerdGram's copy and turns HTTPS off |
| `GET /api/trusted-servers` | The certificates of other servers that were added |
| `POST /api/trusted-servers/check` | Says what a file holds and changes nothing |
| `POST /api/trusted-servers` | Trusts the certificates in a file |
| `DELETE /api/trusted-servers/<fingerprint>` | Stops trusting one |

The `POST`, `PUT`, and `DELETE` routes work only [on the NerdGram machine](#where-it-can-be-changed). Another computer gets **403** with code `local_only`.

## When something is wrong

**NerdGram does not trust another server.** Git sync says `NerdGram does not trust the certificate of` the server, or an update check names TLS inspection. Add the certificate in [Servers NerdGram trusts](#trust-another-server), not under **HTTPS for NerdGram**. To see who signed it, run this and read the `issuer` line:

```bash
openssl s_client -connect git.example.com:443 -servername git.example.com </dev/null | openssl x509 -noout -subject -issuer -fingerprint -sha256
```

Use that only to find out which CA to ask for. A file taken over the connection you do not trust yet proves nothing until its fingerprint is confirmed another way.

**It is trusted and still fails.** The name in the address is not in the server's certificate, the certificate has expired, or the server does not send its intermediates. For the last one, add a file that holds the root and the intermediates.

**NerdGram does not start.** HTTPS is set up and the certificate cannot be used. The message names the file and the reason. Fix it, or set `NERDGRAM_HTTPS=off` to start over plain HTTP. For a certificate from Settings that no longer loads, start once with `NERDGRAM_HTTPS=off` and delete `certificate.json` in the `https` folder beside NerdGram's settings file, normally `~/.nerdgram/https`, or `/data/.meta/https` in Docker. Then start without the variable and add the certificate again.

**The certificate was not made from the signing request that is waiting.** The authority signed another request, or this one was made after the first was deleted. Send the waiting request, and use the certificate made from it.

**The browser warns about the certificate.** For one that NerdGram made, this is expected the first time and after each renewal, including an automatic one. See [Let NerdGram make one](#let-nerdgram-make-one). Otherwise the device does not trust the CA, the address is not one of the names in the certificate, or the certificate has expired. See [Trust the CA on each device](#trust-the-ca-on-each-device).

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
