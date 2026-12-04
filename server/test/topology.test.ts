import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readTopologyPath } from "../src/diagramData.js";
import { writeDataFile } from "../src/diagramDataFiles.js";
import { deleteItem, duplicateItem, renameItem, writeFile } from "../src/fsStore.js";
import { parseLldpNeighbors } from "../src/neighbors/lldp.js";
import { resolveSafePath } from "../src/paths.js";
import { acceptedTopologyPath } from "../src/diagramCompanions.js";
import { normalizeCapability } from "../src/neighbors/normalize.js";
import {
  buildTopology,
  capabilityClass,
  createTopology,
  defaultTopologyFile,
  modelFromLinks,
  rebuildTopologyIfPresent,
  removeTopology,
} from "../src/topology.js";
import { makeTempDataDir } from "./helpers.js";

const CDP = `core-sw#show cdp neighbors detail
-------------------------
Device ID: dist-sw
Platform: cisco C9300-48P, Capabilities: Router Switch
Interface: Gi1/0/1, Port ID (outgoing port): Gi1/0/2
IP address: 10.1.1.2
MTU: 1500
Version :
Cisco IOS Software, Version 17.9.4
-------------------------
Device ID: dist-sw
Platform: cisco C9300-48P, Capabilities: Router Switch
Interface: Gi1/0/2, Port ID (outgoing port): Gi1/0/3
IP address: 10.1.1.2
`;

const DIAGRAM = `---
nerdgram:
  source:
    file: Campus.cdp
    format: cdp
    shape: links
    mapping:
      localDevice: Local Device
      localPort: Local Port
      remoteDevice: Remote Device
      remotePort: Remote Port
    direction: LR
    grouping: true
    diagramType: flowchart
---
flowchart LR
  core-sw --> dist-sw
`;

describe("topology view", () => {
  let cleanup = async () => {};

  afterEach(async () => {
    await cleanup();
    cleanup = async () => {};
  });

  it("keeps management details off the mermaid links and on the model", () => {
    const parsed = parseLldpNeighbors(`core#show lldp neighbors detail
Local Intf: Gi1/0/1
Chassis id: 0011.2233.4455
Port id: Gi1/0/48
System Name: dist-sw
System Description: Cisco IOS Software, Version 15.2
Management Addresses:
    IP: 10.1.1.2
MTU: 1500
`);
    expect(parsed.errors).toEqual([]);
    expect(parsed.links[0]?.managementIp).toBe("10.1.1.2");
    expect(parsed.links[0]?.mtu).toBe("1500");
    expect(parsed.links[0]?.software).toMatch(/Version 15.2/);
    const model = modelFromLinks(parsed.links);
    expect(model.devices.find((device) => device.name === "dist-sw")?.capabilityClass).toBe("other");
    expect(normalizeCapability("Firewall")).toBe("Firewall");
    expect(normalizeCapability("Router Firewall")).toBe("Router, Firewall");
    expect(capabilityClass("Firewall")).toBe("firewall");
    expect(capabilityClass("Router", "Cisco ASA5520")).toBe("firewall");
    expect(capabilityClass("Router", "Firepower 2110")).toBe("firewall");
    expect(capabilityClass("Switch", "FTD 6.6")).toBe("firewall");
    expect(capabilityClass("Router Switch", "C9300")).toBe("router");
    expect(model.links).toHaveLength(parsed.links.length);
  });

  it("creates a view only when asked, rebuilds an existing one, and keeps the old file when rebuild fails", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    await fs.writeFile(path.join(temp.dir, "Campus.cdp"), CDP);
    await writeFile("Campus.mmd", DIAGRAM);
    expect(await rebuildTopologyIfPresent("Campus.mmd", DIAGRAM)).toEqual({ warning: "" });
    await expect(fs.access(path.join(temp.dir, "Campus.topology.json"))).rejects.toThrow();

    const created = await createTopology("Campus.mmd", DIAGRAM, "3d");
    expect(created.file).toBe(defaultTopologyFile("Campus.mmd"));
    expect(readTopologyPath(created.content)).toBe("Campus.topology.json");
    await writeFile("Campus.mmd", created.content, { force: true });
    const saved = JSON.parse(await fs.readFile(resolveSafePath("Campus.topology.json"), "utf8")) as { sourceHash: string; model: { links: { mtu: string }[] } };
    expect(saved.model.links.some((link) => link.mtu === "1500")).toBe(true);

    await fs.writeFile(path.join(temp.dir, "Campus.cdp"), CDP.replace("Gi1/0/2", "Gi1/0/9"));
    expect((await rebuildTopologyIfPresent("Campus.mmd", created.content)).warning).toBe("");
    const rebuilt = JSON.parse(await fs.readFile(resolveSafePath("Campus.topology.json"), "utf8")) as { sourceHash: string };
    expect(rebuilt.sourceHash).not.toBe(saved.sourceHash);

    await fs.rm(path.join(temp.dir, "Campus.cdp"));
    const failed = await rebuildTopologyIfPresent("Campus.mmd", created.content);
    expect(failed.warning).toMatch(/missing|unreadable/i);
    const kept = JSON.parse(await fs.readFile(resolveSafePath("Campus.topology.json"), "utf8")) as { sourceHash: string };
    expect(kept.sourceHash).toBe(rebuilt.sourceHash);

    const removed = await removeTopology(created.content, "Campus.mmd");
    expect(readTopologyPath(removed)).toBe("");
    await expect(fs.access(resolveSafePath("Campus.topology.json"))).rejects.toThrow();
  });

  it("moves the topology file with the diagram", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    await fs.mkdir(path.join(temp.dir, "Sites"));
    await fs.writeFile(path.join(temp.dir, "Sites", "Campus.cdp"), CDP);
    const diagram = DIAGRAM.replace("file: Campus.cdp", "file: Sites/Campus.cdp");
    await writeFile("Sites/Campus.mmd", diagram);
    const created = await createTopology("Sites/Campus.mmd", diagram, "2d");
    await writeFile("Sites/Campus.mmd", created.content, { force: true });
    const moved = await renameItem("Sites/Campus.mmd", "Sites/Core.mmd");
    expect(moved.dataFiles.some((file) => file.to.endsWith("Core.topology.json"))).toBe(true);
    const next = await fs.readFile(resolveSafePath("Sites/Core.mmd"), "utf8");
    expect(readTopologyPath(next)).toBe("Sites/Core.topology.json");
    await expect(fs.access(resolveSafePath("Sites/Core.topology.json"))).resolves.toBeUndefined();
    const built = await buildTopology(next);
    expect(built.model.devices.some((device) => device.source)).toBe(true);
  });

  it("ignores a topology path that is not this diagram's sidecar", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    await fs.mkdir(path.join(temp.dir, "Net"));
    await fs.writeFile(path.join(temp.dir, "Net", "Plain.mmd"), "flowchart LR\n  A-->B\n");
    await fs.writeFile(path.join(temp.dir, "Net", "Edge.lldp"), "show lldp neighbors detail\n");
    await fs.writeFile(path.join(temp.dir, "Campus.cdp"), CDP);
    const hostile = DIAGRAM.replace("nerdgram:\n", "nerdgram:\n  topology: Net/Plain.mmd\n");
    await writeFile("Campus.mmd", hostile);
    const before = await fs.readFile(path.join(temp.dir, "Net", "Plain.mmd"), "utf8");
    expect(acceptedTopologyPath("Campus.mmd", hostile)).toBe("");
    await rebuildTopologyIfPresent("Campus.mmd", hostile);
    expect(await fs.readFile(path.join(temp.dir, "Net", "Plain.mmd"), "utf8")).toBe(before);
    const cleared = await removeTopology(hostile.replace("topology: Net/Plain.mmd", "topology: Net/Edge.lldp"), "Campus.mmd");
    expect(readTopologyPath(cleared)).toBe("");
    expect(await fs.readFile(path.join(temp.dir, "Net", "Edge.lldp"), "utf8")).toContain("show lldp");
  });

  it("drops the topology key when duplicating without data and copies its own sidecar with data", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    await fs.writeFile(path.join(temp.dir, "Campus.cdp"), CDP);
    await writeFile("Campus.mmd", DIAGRAM);
    const created = await createTopology("Campus.mmd", DIAGRAM, "3d");
    await writeFile("Campus.mmd", created.content, { force: true });

    const shared = await duplicateItem("Campus.mmd", { copyData: false, to: "Shared.mmd" });
    const sharedText = await fs.readFile(resolveSafePath(shared.path), "utf8");
    expect(readTopologyPath(sharedText)).toBe("");
    const removed = await removeTopology(sharedText, shared.path);
    expect(removed).toBe(sharedText);
    await expect(fs.access(resolveSafePath("Campus.topology.json"))).resolves.toBeUndefined();

    const copied = await duplicateItem("Campus.mmd", { copyData: true, to: "Copy.mmd" });
    const copyText = await fs.readFile(resolveSafePath(copied.path), "utf8");
    expect(readTopologyPath(copyText)).toBe("Copy.topology.json");
    await expect(fs.access(resolveSafePath("Copy.topology.json"))).resolves.toBeUndefined();
    await removeTopology(copyText, copied.path);
    await expect(fs.access(resolveSafePath("Campus.topology.json"))).resolves.toBeUndefined();
  });

  it("keeps the sidecar when data is kept, trashes it with the data file, and rebuilds after a data write", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    await fs.writeFile(path.join(temp.dir, "Campus.cdp"), CDP);
    await writeFile("Campus.mmd", DIAGRAM);
    const created = await createTopology("Campus.mmd", DIAGRAM, "3d");
    await writeFile("Campus.mmd", created.content, { force: true });
    const before = JSON.parse(await fs.readFile(resolveSafePath("Campus.topology.json"), "utf8")) as { sourceHash: string };

    await writeDataFile("Campus.cdp", CDP.replace("Gi1/0/2", "Gi1/0/8"));
    const rebuilt = JSON.parse(await fs.readFile(resolveSafePath("Campus.topology.json"), "utf8")) as { sourceHash: string };
    expect(rebuilt.sourceHash).not.toBe(before.sourceHash);

    await deleteItem("Campus.mmd", { deleteData: false, confirmLinks: true });
    await expect(fs.access(resolveSafePath("Campus.topology.json"))).resolves.toBeUndefined();
    await expect(fs.access(resolveSafePath("Campus.cdp"))).resolves.toBeUndefined();
    await expect(fs.access(resolveSafePath("Campus.mmd"))).rejects.toThrow();

    await writeFile("Other.mmd", DIAGRAM.replace("file: Campus.cdp", "file: Other.cdp"));
    await fs.writeFile(path.join(temp.dir, "Other.cdp"), CDP);
    const other = await createTopology("Other.mmd", DIAGRAM.replace("file: Campus.cdp", "file: Other.cdp"), "2d");
    await writeFile("Other.mmd", other.content, { force: true });
    await deleteItem("Other.mmd", { deleteData: true, confirmLinks: true });
    await expect(fs.access(resolveSafePath("Other.topology.json"))).rejects.toThrow();
    await expect(fs.access(resolveSafePath("Other.cdp"))).rejects.toThrow();
  });
});
