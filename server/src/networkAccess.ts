import { hostsFromListenAddress, isWildcardBind, listNonLoopbackInterfaceAddresses } from "./listenHost.js";
import { isLoopbackBindHost, normalizeHostname } from "./security.js";

export type NetworkAccess = {
  /** Where other computers open NerdGram. Empty when it listens on every interface and none was found. */
  addresses: string[];
  /** What opened it, so the notice can say how to close it. */
  source: "host-setting" | "host-env" | "allowed-hosts";
};

/**
 * Whether other computers can open this NerdGram, or null when only this one can.
 * A container always listens on 0.0.0.0 and cannot see how its port is
 * published, so there only NERDGRAM_ALLOWED_HOSTS says that a network can open it.
 */
export function networkAccess(input: {
  bindHosts: readonly string[];
  envHost: string | undefined;
  /** NERDGRAM_ALLOWED_HOSTS only, without the addresses the bind adds. */
  allowedHosts: readonly string[];
  docker: boolean;
  interfaceAddresses?: readonly string[];
}): NetworkAccess | null {
  const named = input.allowedHosts.flatMap((host) => {
    const name = normalizeHostname(host);
    return name && name !== "*" && !isWildcardBind(name) && !isLoopbackBindHost(name) ? [name] : [];
  });
  const open = input.docker ? [] : input.bindHosts.filter((host) => !isLoopbackBindHost(host));
  if (open.length === 0) return named.length > 0 ? { addresses: [...new Set(named)], source: "allowed-hosts" } : null;
  let found: readonly string[] = [];
  if (open.some((host) => isWildcardBind(host))) {
    const all = input.interfaceAddresses ?? listNonLoopbackInterfaceAddresses();
    const v4 = all.filter((address) => !address.includes(":"));
    // IPv6 adds several addresses to each interface, and some change every day.
    found = v4.length > 0 ? v4 : all;
  }
  return {
    addresses: [...new Set([...named, ...hostsFromListenAddress(open, found)])],
    source: input.envHost?.trim() ? "host-env" : "host-setting",
  };
}
