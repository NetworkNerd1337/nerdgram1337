/** A container published on 127.0.0.1 can allow the browser, but only the person who started it can say so. */
export function DockerBrowserAccess({ action }: { action: string }) {
  return (
    <p>
      To {action} on this page instead, the container&apos;s port must be published on <code>127.0.0.1</code> only. Add{" "}
      <code>NERDGRAM_LOOPBACK_PUBLISH: &quot;1&quot;</code> under <code>environment</code> in <code>compose.yaml</code>, run{" "}
      <code>docker compose up -d</code>, and open NerdGram at <code>127.0.0.1</code>. Do not add it when other computers
      can reach that port. It has no effect while <code>NERDGRAM_ALLOWED_HOSTS</code> is set.
    </p>
  );
}
