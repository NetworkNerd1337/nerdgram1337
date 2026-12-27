import { isExpiredCertificate, localFetch } from "./https/localFetch.js";

/** The Docker health check. Loopback, so the Host check sees 127.0.0.1, and HTTPS when the server uses it. */
const port = process.env.PORT?.trim() || "8787";
localFetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2500) })
  .then((response) => process.exit(response.ok ? 0 : 1))
  // An expired certificate still has a running server behind it. A restart would not renew it.
  .catch((err: unknown) => process.exit(isExpiredCertificate(err) ? 0 : 1));
