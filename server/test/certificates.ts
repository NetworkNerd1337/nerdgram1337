import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Certificates are made while tests run, so no key is in the repository. */
export type TestCertificates = {
  dir: string;
  file: (name: string) => string;
  read: (name: string) => Buffer;
  openssl: (...args: string[]) => void;
  /** Signed by ca.crt. Writes <name>.key, <name>.crt, and <name>.pfx with the password "lab". */
  issue: (name: string, options?: { names?: string; days?: number; usage?: string }) => void;
};

export function makeCertificates(dir: string): TestCertificates {
  const file = (name: string) => path.join(dir, name);
  const openssl = (...args: string[]) => {
    execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
  };
  const ca = (name: string) => {
    openssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", `${name}.key`);
    openssl("req", "-x509", "-new", "-key", `${name}.key`, "-sha256", "-days", "30", "-subj", `/CN=Lab ${name}`, "-out", `${name}.crt`);
  };
  ca("ca");
  ca("other");
  const issue: TestCertificates["issue"] = (name, options = {}) => {
    const lines = ["basicConstraints=CA:FALSE", `extendedKeyUsage=${options.usage ?? "serverAuth"}`];
    if (options.names !== "") lines.push(`subjectAltName=${options.names ?? "DNS:localhost,DNS:nerdgram.example,IP:127.0.0.1,IP:::1"}`);
    fs.writeFileSync(file(`${name}.ext`), `${lines.join("\n")}\n`);
    openssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", `${name}.key`);
    openssl("req", "-new", "-key", `${name}.key`, "-subj", `/CN=${name}`, "-out", `${name}.csr`);
    openssl(
      "x509", "-req", "-in", `${name}.csr`, "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial",
      "-sha256", "-days", String(options.days ?? 20), "-extfile", `${name}.ext`, "-out", `${name}.crt`,
    );
    openssl("pkcs12", "-export", "-inkey", `${name}.key`, "-in", `${name}.crt`, "-certfile", "ca.crt", "-passout", "pass:lab", "-out", `${name}.pfx`);
  };
  return { dir, file, read: (name) => fs.readFileSync(file(name)), openssl, issue };
}
