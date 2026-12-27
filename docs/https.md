# HTTPS

Encrypt everything NerdGram sends over the network, with a certificate you supply.

[Back to the documentation index](README.md)

## Contents

- [What it covers](#what-it-covers)
- [What you need](#what-you-need)
- [Set it up with files](#set-it-up-with-files)
- [Docker](#docker)
- [Clients](#clients)
- [Renewal](#renewal)
- [Reverse proxies](#reverse-proxies)
- [When something is wrong](#when-something-is-wrong)

## What it covers

HTTPS is optional. With no certificate, NerdGram uses plain HTTP, the same as before.

With a certificate, **the whole application uses HTTPS only**: the web UI, `/api/v1`, and `/mcp`, on the same port. Clear text is refused, including from the same machine. A page opened at the old `http://` address goes to `https://`. Any other clear-text request is **403** with code `https_required`, and nothing in it is used.

HTTPS is not a login. The browser routes still have no accounts, so anyone who can reach the port can use them. Keep limiting the port, as in [Security model](security.md).

Git sync and update checks are outgoing connections. The other server's certificate protects them, and this setting does not change them.

## What you need

- An **identity certificate** for this machine. It has to list the names and addresses people type to open NerdGram, as Subject Alternative Names. Add `localhost` and `127.0.0.1` for use on the machine itself.
- Its **private key**.
- The **CA certificate** that signed it, with any intermediates. NerdGram checks that the CA signed the certificate, and sends the intermediates to browsers.

The certificate can come from a public authority or from your company's own. PEM, CRT, and CER files work, or one PFX file that holds the certificate and its key. RSA 2048 or larger and EC P-256 or larger both work. NerdGram does not make or sign certificates.

## Set it up with files

Set these, then start NerdGram again. The files stay where they are.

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

The log says `HTTPS is on for` and lists the names. Limit the key file to the account that runs NerdGram, for example with `chmod 600`.

A DNS name in the certificate is not automatically a name NerdGram answers to. Add it to `NERDGRAM_ALLOWED_HOSTS`, and add `https://<name>:8787` to `NERDGRAM_CORS_ORIGINS`, the same two settings a DNS name needs over HTTP. An `http://` origin already listed there for this port counts as its `https://` form while HTTPS is on.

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

The certificate names the address people use for the host, not the container. The health check and `docker exec nerdgram1337 nerdgram` use HTTPS by themselves.

## Clients

**On the NerdGram machine.** `nerdgram` and `nerdgram mcp` need no change. They trust the certificate that the running server published for local commands, for loopback addresses only.

**On another machine.** Use the `https://` address, such as `NERDGRAM_URL=https://nerdgram.example:8787`. With a private CA, each device has to trust that CA. Node.js tools, including `nerdgram` and many MCP clients, may not read the operating system's list. Set `NODE_EXTRA_CA_CERTS` to the CA certificate file for them.

Do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`. That turns off the check that makes HTTPS safe.

## Renewal

NerdGram checks the files once a minute. Replace them in place and the new certificate is used without a restart. When the new files cannot be used, for example because the key has not been replaced yet, the earlier certificate keeps serving and the log says why.

`GET /api/https` reports whether HTTPS is on, who the certificate is for, when it expires, and any renewal problem. It never includes the key.

An expired certificate keeps serving, and browsers show a warning. NerdGram never goes back to clear text by itself.

## Reverse proxies

NerdGram can still sit behind a proxy that handles HTTPS. Leave NerdGram's own HTTPS off and forward to `127.0.0.1:8787`.

Creating tokens, signing in to Git sync, and choosing a backup folder are limited to the NerdGram machine. A proxy on that machine connects from loopback for everyone it serves, so NerdGram also looks for signs of a proxy. A request does not count as local when it has a `Forwarded`, `Via`, `X-Forwarded-*`, or `X-Real-IP` header, or when its `Host` or `Origin` names another address.

**Have the proxy send `X-Forwarded-For`.** A proxy that sends none of those, and replaces `Host` with a loopback address, looks exactly like a program on the NerdGram machine. NerdGram cannot tell the difference. In nginx, set:

```text
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

## When something is wrong

**NerdGram does not start.** HTTPS is set up and the certificate cannot be used. The message names the file and the reason. Fix it, or set `NERDGRAM_HTTPS=off` to start over plain HTTP.

**The browser warns about the certificate.** The device does not trust the CA, the address is not one of the names in the certificate, or the certificate has expired.

**NerdGram blocked this address.** The name is not in the allowed list. See [Set it up with files](#set-it-up-with-files).

**A script gets `https_required`.** It still uses `http://`. Change the address.

**A local command says the certificate has expired.** Renew the certificate. The server itself is still running.

## See also

- [Security model](security.md)
- [Configuration](configuration.md)
- [Install](install.md)
- [MCP server](mcp.md)
- [Documentation index](README.md)
