import { describe, expect, it } from "vitest";
import { importDiagramData } from "../../src/diagramData.js";
import { convertExport } from "../../src/translators/run.js";
import type { CanonicalDocument } from "../../src/translators/types.js";
import { assertCanonical, assertViews, translatorFixture } from "../translatorHarness.js";

function device(document: CanonicalDocument, name: string) {
  return document.devices.find((item) => item.name === name);
}

function iface(document: CanonicalDocument, deviceName: string, name: string) {
  return document.interfaces.find((item) => item.device === deviceName && item.name === name);
}

function linked(document: CanonicalDocument, aDevice: string, aInterface: string, bDevice: string, bInterface: string) {
  const want = [`${aDevice}\0${aInterface}`, `${bDevice}\0${bInterface}`].sort();
  return document.links.some((link) => {
    const ends = [`${link.a.device}\0${link.a.interface}`, `${link.b.device}\0${link.b.interface}`].sort();
    return ends[0] === want[0] && ends[1] === want[1];
  });
}

function envelope(className: string, key: number, fields: Record<string, unknown>, code = 0, message = "") {
  return {
    code,
    message,
    objects: {
      [`${className}::${key}`]: { code: 0, message: "", class: className, key, fields },
    },
  };
}

describe("iTop / TeemIP translator", () => {
  it("converts the campus export, both views, and group by site or role", async () => {
    const result = await convertExport("itop", translatorFixture("itop", "campus.json"));
    assertCanonical(result.document);
    const views = assertViews(result.document);
    expect(views.l3).toContain("core-rtr");
    expect(views.l2).toContain("dist-sw");
    const text = JSON.stringify(result.document);
    const layered = importDiagramData({ text, format: "network", view: "layered", sourceFile: "convert.network.json" });
    const byRole = importDiagramData({ text, format: "network", view: "l3", groupBy: "role", sourceFile: "convert.network.json" });
    const bySite = importDiagramData({ text, format: "network", view: "l3", groupBy: "site", sourceFile: "convert.network.json" });
    expect(layered.errors, JSON.stringify(layered.errors)).toEqual([]);
    expect(byRole.errors, JSON.stringify(byRole.errors)).toEqual([]);
    expect(bySite.errors, JSON.stringify(bySite.errors)).toEqual([]);
    expect(layered.mermaid).toContain("core-rtr");
    expect(bySite.mermaid).toContain("hq");
    expect(byRole.mermaid).toContain("NetworkDevice");

    expect(device(result.document, "core-rtr")).toMatchObject({
      role: "NetworkDevice",
      site: "hq",
      model: "ISR4451",
      managementIp: "192.0.2.1",
    });
    expect(device(result.document, "core-rtr")?.platform).toBeUndefined();
    expect(device(result.document, "dist-sw")).toMatchObject({
      role: "NetworkDevice",
      managementIp: "192.0.2.2",
      model: "C9300",
    });
    expect(device(result.document, "app-1")?.role).toBe("Server");
    expect(device(result.document, "store-1")).toMatchObject({ role: "StorageSystem", site: "branch", model: "ME5024" });
    expect(device(result.document, "store-1")?.managementIp).toBeUndefined();

    expect(iface(result.document, "core-rtr", "Gi0/0")).toMatchObject({
      description: "to dist",
      ipv4: [{ address: "198.51.100.1", prefix: 30 }],
    });
    expect(iface(result.document, "core-rtr", "Gi0/0")?.speed).toBeUndefined();
    expect(iface(result.document, "core-rtr", "Gi0/1")?.ipv6).toEqual([{ address: "2001:db8:1::1", prefix: 128 }]);
    expect(iface(result.document, "app-1", "eth0")?.ipv4).toEqual([{ address: "198.51.100.10", prefix: 32 }]);
    expect(iface(result.document, "store-1", "mgmt0")?.ipv4).toBeUndefined();

    expect(result.document.links).toHaveLength(2);
    expect(linked(result.document, "core-rtr", "Gi0/0", "dist-sw", "Gi1/0/1")).toBe(true);
    expect(linked(result.document, "dist-sw", "Gi1/0/48", "store-1", "HBA1")).toBe(true);
    expect(iface(result.document, "dist-sw", "Gi1/0/48")).toBeTruthy();
    expect(iface(result.document, "store-1", "HBA1")).toBeTruthy();
    expect(result.document.vlans).toEqual([
      { id: 10, name: "users" },
      { id: 20, name: "servers" },
    ]);
    expect(result.warnings.some((warning) => warning.message.startsWith("Ignored 5 unmapped device fields"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("FXS001") || warning.message.includes("Lab"))).toBe(false);
    expect(result.warnings.some((warning) => warning.message.includes("speed was left empty"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("host route"))).toBe(true);
    expect(result.warnings.some((warning) => /store-1/.test(warning.message) && /management/i.test(warning.message))).toBe(false);

    const again = await convertExport("itop", translatorFixture("itop", "campus.json"));
    expect(JSON.stringify(again)).toBe(JSON.stringify(result));
  });

  it("converts a devices-only file and warns that no links were created", async () => {
    const result = await convertExport("itop", translatorFixture("itop", "devices-only.json"));
    assertCanonical(result.document);
    expect(result.document.devices.map((item) => item.name)).toEqual(["app-1", "core-rtr"]);
    expect(result.document.links).toEqual([]);
    expect(result.warnings.some((warning) => warning.message === "No links in this export. No links were created.")).toBe(true);
  });

  it("reads a bare core/get response as devices", async () => {
    const result = await convertExport("itop", envelope("Server", 3, { name: "app-1", location_name: "hq" }));
    expect(device(result.document, "app-1")?.role).toBe("Server");
    expect(device(result.document, "app-1")?.managementIp).toBeUndefined();
    expect(result.warnings.some((warning) => /management address/i.test(warning.message))).toBe(false);
  });

  it("warns once when managementip is not an address and accepts a friendly name", async () => {
    const result = await convertExport("itop", {
      devices: {
        code: 0,
        message: "Found: 2",
        objects: {
          "NetworkDevice::1": {
            code: 0,
            message: "",
            class: "NetworkDevice",
            key: 1,
            fields: { name: "core-rtr", managementip: "console" },
          },
          "NetworkDevice::2": {
            code: 0,
            message: "",
            class: "NetworkDevice",
            key: 2,
            fields: { name: "dist-sw", managementip_id: 9, managementip_id_friendlyname: "192.0.2.2" },
          },
        },
      },
    });
    expect(device(result.document, "core-rtr")?.managementIp).toBeUndefined();
    expect(device(result.document, "dist-sw")?.managementIp).toBe("192.0.2.2");
    expect(result.warnings.filter((warning) => warning.message.includes("management address"))).toHaveLength(1);
  });

  it("refuses a non-zero response code and rejects a file that is not an export", async () => {
    await expect(
      convertExport("itop", { devices: { code: 1, message: "Not allowed to read ConnectableCI", objects: null } }),
    ).rejects.toThrow(/devices response failed: Not allowed to read ConnectableCI/);
    await expect(convertExport("itop", [])).rejects.toThrow(/does not look like a saved iTop REST export/);
    await expect(convertExport("itop", { count: 1 })).rejects.toThrow(/does not look like a saved iTop REST export/);
    const empty = await convertExport("itop", { devices: { code: 0, message: "Found: 0", objects: null } });
    expect(empty.document.devices).toEqual([]);
    expect(empty.warnings.some((warning) => warning.message === "The devices section is empty.")).toBe(true);
  });

  it("skips duplicate names, unknown devices, self-links, and bad VLAN tags", async () => {
    const result = await convertExport("itop", {
      devices: {
        code: 0,
        message: "",
        objects: {
          "NetworkDevice::1": { code: 0, message: "", class: "NetworkDevice", key: 1, fields: { name: "core-rtr" } },
          "NetworkDevice::8": { code: 0, message: "", class: "NetworkDevice", key: 8, fields: { name: "Core-Rtr" } },
          "Server::2": { code: 1, message: "no", class: "Server", key: 2, fields: { name: "gone" } },
          "Server::3": { code: 0, message: "", class: "Server", key: 3, fields: { comment: "no name" } },
        },
      },
      connections: {
        code: 0,
        message: "",
        objects: {
          "lnkConnectableCIToNetworkDevice::1": {
            code: 0,
            message: "",
            class: "lnkConnectableCIToNetworkDevice",
            key: 1,
            fields: { connectableci_id: 1, networkdevice_id: 1, network_port: "Gi0/0", device_port: "Gi0/1" },
          },
          "lnkConnectableCIToNetworkDevice::2": {
            code: 0,
            message: "",
            class: "lnkConnectableCIToNetworkDevice",
            key: 2,
            fields: { connectableci_id: 99, networkdevice_name: "core-rtr", network_port: "Gi0/9", device_port: "" },
          },
        },
      },
      vlans: {
        code: 0,
        message: "",
        objects: {
          "VLAN::1": { code: 0, message: "", class: "VLAN", key: 1, fields: { vlan_tag: 10, description: "users" } },
          "VLAN::2": { code: 0, message: "", class: "VLAN", key: 2, fields: { vlan_tag: 10, description: "again" } },
          "VLAN::3": { code: 0, message: "", class: "VLAN", key: 3, fields: { vlan_tag: 5000, description: "too high" } },
        },
      },
    });
    expect(result.document.devices.map((item) => item.name)).toEqual(["core-rtr"]);
    expect(result.document.links).toEqual([]);
    expect(result.document.vlans).toEqual([{ id: 10, name: "users" }]);
    expect(result.warnings.some((warning) => warning.message.includes("duplicate device"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("code is not 0"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("no name"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("itself"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("not in this export"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("duplicate VLAN"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("not from 1 to 4094"))).toBe(true);
  });

  it("warns when the export has more than 2,000 devices", async () => {
    const objects: Record<string, unknown> = {};
    for (let index = 1; index <= 2001; index += 1) {
      objects[`NetworkDevice::${index}`] = {
        code: 0,
        message: "",
        class: "NetworkDevice",
        key: index,
        fields: { name: `sw-${index}` },
      };
    }
    const result = await convertExport("itop", { devices: { code: 0, message: "Found: 2001", objects } });
    expect(result.document.devices).toHaveLength(2001);
    expect(result.warnings.some((warning) => warning.message.includes("2,000 nodes"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("SELECT ConnectableCI WHERE status = 'production'"))).toBe(true);
  });

  it("reads TeemIP speed, management IP, and OS family from the sample", async () => {
    const result = await convertExport("itop", translatorFixture("itop", "teemip.json"));
    assertCanonical(result.document);
    expect(device(result.document, "edge-rtr")).toMatchObject({
      platform: "IOS-XE",
      managementIp: "192.0.2.21",
      model: "ISR4451",
    });
    expect(device(result.document, "core-rtr")?.platform).toBeUndefined();
    expect(device(result.document, "core-rtr")?.managementIp).toBe("192.0.2.1");
    expect(device(result.document, "db-1")).toMatchObject({ role: "Server", platform: "Linux", managementIp: "192.0.2.30" });
    expect(iface(result.document, "edge-rtr", "Gi0/0")?.speed).toBe("10G");
    expect(iface(result.document, "edge-rtr", "Gi0/1")?.speed).toBe("1G");
    expect(iface(result.document, "edge-rtr", "Gi0/2")?.speed).toBe("10G");
    expect(iface(result.document, "core-rtr", "Gi0/3")?.speed).toBeUndefined();
    expect(result.warnings.filter((warning) => warning.message.includes("interfacespeed_name"))).toHaveLength(1);
    expect(result.warnings.filter((warning) => warning.message.includes("not in the addresses export"))).toHaveLength(1);
    expect(result.warnings.some((warning) => warning.message.includes("unmapped device fields") && warning.message.includes("brand_name"))).toBe(true);
  });

  it("uses interfacespeed_name when no speeds export is included", async () => {
    const result = await convertExport("itop", {
      devices: { code: 0, objects: { "NetworkDevice::1": { code: 0, class: "NetworkDevice", key: 1, fields: { name: "edge-rtr" } } } },
      interfaces: {
        code: 0,
        objects: {
          "PhysicalInterface::1": {
            code: 0,
            class: "PhysicalInterface",
            key: 1,
            fields: { name: "Gi0/0", connectableci_name: "edge-rtr", interfacespeed_name: "100 Mbps" },
          },
          "PhysicalInterface::2": {
            code: 0,
            class: "PhysicalInterface",
            key: 2,
            fields: { name: "Gi0/1", connectableci_name: "edge-rtr", interfacespeed_name: "fast" },
          },
          "PhysicalInterface::3": {
            code: 0,
            class: "PhysicalInterface",
            key: 3,
            fields: { name: "Gi0/2", connectableci_name: "edge-rtr", interfacespeed_name: "also-fast" },
          },
        },
      },
    });
    expect(iface(result.document, "edge-rtr", "Gi0/0")?.speed).toBe("100M");
    expect(iface(result.document, "edge-rtr", "Gi0/1")?.speed).toBeUndefined();
    expect(result.warnings.filter((warning) => warning.message.includes("interfacespeed_name"))).toHaveLength(1);
    expect(result.warnings.some((warning) => warning.message.includes("unit of speed"))).toBe(false);
    expect(result.warnings.some((warning) => warning.message.includes("not in the speeds export"))).toBe(false);
  });

  it("warns once when interfacespeed_id is missing from speeds and still reads the name", async () => {
    const result = await convertExport("itop", {
      devices: { code: 0, objects: { "NetworkDevice::1": { code: 0, class: "NetworkDevice", key: 1, fields: { name: "edge-rtr" } } } },
      interfaces: {
        code: 0,
        objects: {
          "PhysicalInterface::1": {
            code: 0,
            class: "PhysicalInterface",
            key: 1,
            fields: { name: "Gi0/0", connectableci_name: "edge-rtr", interfacespeed_id: 8, interfacespeed_name: "10G" },
          },
          "PhysicalInterface::2": {
            code: 0,
            class: "PhysicalInterface",
            key: 2,
            fields: { name: "Gi0/1", connectableci_name: "edge-rtr", interfacespeed_id: 9, interfacespeed_name: "1 Gbps" },
          },
        },
      },
      speeds: { code: 0, message: "Found: 0", objects: null },
    });
    expect(iface(result.document, "edge-rtr", "Gi0/0")?.speed).toBe("10G");
    expect(iface(result.document, "edge-rtr", "Gi0/1")?.speed).toBe("1G");
    expect(result.warnings.filter((warning) => warning.message.includes("not in the speeds export"))).toHaveLength(1);
  });

  it("resolves managementip_id from addresses and falls back when the id is missing", async () => {
    const devices = {
      code: 0,
      objects: {
        "NetworkDevice::1": {
          code: 0,
          class: "NetworkDevice",
          key: 1,
          fields: { name: "edge-rtr", managementip_id: 21, managementip_id_friendlyname: "192.0.2.99" },
        },
        "Server::2": {
          code: 0,
          class: "Server",
          key: 2,
          fields: { name: "db-1", osfamily_name: "Linux", managementip_id: 99, managementip_id_friendlyname: "192.0.2.30" },
        },
        "Server::3": {
          code: 0,
          class: "Server",
          key: 3,
          fields: { name: "app-1", managementip_id: 100, managementip_id_friendlyname: "console" },
        },
        "NetworkDevice::4": {
          code: 0,
          class: "NetworkDevice",
          key: 4,
          fields: { name: "core-rtr", managementip: "192.0.2.1", managementip_id: 21, brand_name: "Example", iosversion_name: "17.9" },
        },
      },
    };
    const addresses = {
      code: 0,
      objects: {
        "IPAddress::21": { code: 0, class: "IPAddress", key: 21, fields: { ip: "192.0.2.21", friendlyname: "edge" } },
        "IPAddress::100": { code: 0, class: "IPAddress", key: 100, fields: { ip: "not-an-ip", friendlyname: "192.0.2.40" } },
      },
    };
    const result = await convertExport("itop", { devices, addresses });
    expect(device(result.document, "edge-rtr")?.managementIp).toBe("192.0.2.21");
    expect(device(result.document, "db-1")?.managementIp).toBe("192.0.2.30");
    expect(device(result.document, "db-1")?.platform).toBe("Linux");
    expect(device(result.document, "core-rtr")?.managementIp).toBe("192.0.2.1");
    expect(device(result.document, "core-rtr")?.platform).toBeUndefined();
    expect(device(result.document, "app-1")?.managementIp).toBeUndefined();
    expect(result.warnings.filter((warning) => warning.message.includes("not in the addresses export"))).toHaveLength(1);
    expect(result.warnings.filter((warning) => warning.message.includes("not an IP"))).toHaveLength(1);
  });

  it("keeps a hostile name inside the Mermaid label", async () => {
    const name = 'core"];\nclick x href "http://127.0.0.1"';
    const result = await convertExport("itop", envelope("NetworkDevice", 1, { name, location_name: "hq" }));
    assertCanonical(result.document);
    const views = assertViews(result.document);
    expect(views.l3).toContain("core");
    expect(views.l3).not.toMatch(/^click x/m);
    expect(device(result.document, name)?.name).toBe(name);
  });
});
