/** Theme colours and the offline HTML export for the Config explorer map. */

export function markmapPalette(): string[] {
  const style = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return [pick("--accent", "#2f6f8f"), pick("--topo-router", "#1e5c86"), pick("--topo-switch", "#2a6a4a"), pick("--topo-firewall", "#8a5a12"), pick("--ink", "#1c2420")];
}

export function offlineConfigHtml(svg: string, title: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; background: #f3f6f4; color: #1c2420; font-family: sans-serif; }
  svg { width: 100%; height: 100vh; }
</style>
</head>
<body>
${svg}
</body>
</html>
`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
