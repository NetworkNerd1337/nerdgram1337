export type RestartCommand = { title: string; command: string };
export type NodeShell = "bash" | "powershell";

/** The two settings that let NerdGram answer to these names. */
function nameSettings(names: readonly string[], port: string): [string, string][] {
  // The names come from a certificate, and these lines are made to be pasted into a shell.
  const safe = names.filter((name) => /^[a-z0-9.:-]+$/i.test(name));
  if (safe.length === 0) return [];
  const origin = (name: string) => `https://${name.includes(":") ? `[${name}]` : name}${port ? `:${port}` : ""}`;
  return [
    ["NERDGRAM_ALLOWED_HOSTS", safe.join(",")],
    ["NERDGRAM_CORS_ORIGINS", safe.map(origin).join(",")],
  ];
}

/** Run in the NerdGram folder, after it has stopped. */
export function nodeStart(shell: NodeShell, names: readonly string[], port: string, httpsOff = false): RestartCommand {
  const settings = nameSettings(names, port);
  if (shell === "powershell") {
    const lines = settings.map(([name, value]) => `$env:${name} = "${value}"`);
    if (httpsOff) lines.unshift("Remove-Item Env:NERDGRAM_HTTPS");
    return { title: "Start, in Windows PowerShell", command: [...lines, "npm start"].join("\n") };
  }
  const lines = settings.map(([name, value]) => `${name}="${value}" \\`);
  if (httpsOff) lines.unshift("unset NERDGRAM_HTTPS");
  return { title: "Start, on macOS or Linux", command: [...lines, "npm start"].join("\n") };
}

export function composeSettings(names: readonly string[], port: string): RestartCommand | null {
  const settings = nameSettings(names, port);
  return settings.length ? { title: "Add to .env, next to compose.yaml", command: settings.map(([name, value]) => `${name}=${value}`).join("\n") } : null;
}

export function runSettings(names: readonly string[], port: string): RestartCommand | null {
  const settings = nameSettings(names, port);
  return settings.length ? { title: "Add to your run command", command: settings.map(([name, value]) => `-e "${name}=${value}"`).join(" ") } : null;
}
