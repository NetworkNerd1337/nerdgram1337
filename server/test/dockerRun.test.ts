import { describe, expect, it } from "vitest";
import { dockerGuideForTag, UNSURE_LABEL } from "../src/updates/dockerGuide.js";
import { detectDockerRun, volumeFromMountinfo } from "../src/updates/dockerRun.js";

const mount = (name: string) =>
  `36 35 8:1 /var/lib/docker/volumes/${name}/_data /data rw,relatime - ext4 /dev/sda1 rw\n`;

describe("docker run detection", () => {
  it("trusts NERDGRAM_INSTALL_HINT over the hostname", () => {
    const facts = detectDockerRun({
      env: { NERDGRAM_INSTALL_HINT: "compose", NERDGRAM_IMAGE_TAG: "v2.5.6" },
      hostname: "a1b2c3d4e5f6",
      dockerenv: true,
      dataDir: "/data",
      port: 8787,
    });
    expect(facts.start).toBe("compose");
    expect(facts.pinned).toBe(true);
    expect(facts.imageTag).toBe("v2.5.6");
  });

  it("does not treat a container id or a name-digits hostname as Compose or docker run", () => {
    const idHost = detectDockerRun({
      env: { NERDGRAM_INSTALL: "docker", NERDGRAM_IMAGE_TAG: "v2.5.6" },
      hostname: "a1b2c3d4e5f6",
      dockerenv: true,
    });
    expect(idHost.start).toBe("unknown");
    expect(idHost.containerName).toBeNull();
    expect(idHost.pinned).toBe(true);
    const named = detectDockerRun({
      hostname: "lab-nerdgram1337-1",
      dockerenv: true,
      mountinfo: mount("diagrams"),
      dataDir: "/data",
    });
    expect(named.start).toBe("unknown");
    expect(named.containerName).toBeNull();
    expect(named.volumeName).toBe("diagrams");
  });

  it("uses podman when the container env file is present", () => {
    const facts = detectDockerRun({
      env: { NERDGRAM_INSTALL_HINT: "podman", NERDGRAM_IMAGE_TAG: "latest" },
      hostname: "nerdgram",
      containerenv: true,
    });
    expect(facts.start).toBe("podman");
    expect(facts.runtime).toBe("podman");
    expect(facts.pinned).toBe(false);
    expect(facts.imageTag).toBe("latest");
  });

  it("ignores a tag or a volume name that is not safe to put in a command", () => {
    expect(volumeFromMountinfo(mount("ok;rm"), "/data")).toBeNull();
    const facts = detectDockerRun({
      env: { NERDGRAM_IMAGE_TAG: "v1.2.0;reboot", NERDGRAM_INSTALL_HINT: "run" },
      hostname: "nerdgram",
      dockerenv: true,
      mountinfo: "not a mount table",
    });
    expect(facts.imageTag).toBeNull();
    expect(facts.volumeName).toBeNull();
    expect(facts.start).toBe("run");
  });

  it("rejects a data path that is not a simple absolute path", () => {
    const facts = detectDockerRun({
      env: { NERDGRAM_INSTALL_HINT: "run", NERDGRAM_DATA_DIR: `/${"-".repeat(80)}` },
      hostname: "nerdgram",
      dockerenv: true,
    });
    expect(facts.dataDir).toBe(`/${"-".repeat(80)}`);
    const bad = detectDockerRun({
      env: { NERDGRAM_INSTALL_HINT: "run", NERDGRAM_DATA_DIR: "/data/../etc" },
      hostname: "nerdgram",
      dockerenv: true,
    });
    expect(bad.dataDir).toBe("/data");
  });

  it("stays unknown when the hostname and hint say nothing", () => {
    const facts = detectDockerRun({ hostname: "cursor", env: {} });
    expect(facts.start).toBe("unknown");
  });
});

describe("tailored docker guide", () => {
  it("keeps both variants when the start method is unknown and can still highlight a pinned tag", () => {
    const guide = dockerGuideForTag(
      "v2.5.7",
      detectDockerRun({
        hostname: "a1b2c3d4e5f6",
        dockerenv: true,
        env: { NERDGRAM_IMAGE_TAG: "v2.5.6" },
      }),
    );
    expect(guide?.unsureLabel).toBe(UNSURE_LABEL);
    expect(guide?.detected).toBe("unknown");
    expect(guide?.variants.find((variant) => variant.id === "compose")?.highlighted).toBe(false);
    expect(guide?.variants.find((variant) => variant.id === "run")?.highlighted).toBe(false);
    expect(guide?.variants.find((variant) => variant.id === "pin")?.highlighted).toBe(true);
    expect(guide?.variants.find((variant) => variant.id === "pin")?.steps[0]?.command).toContain(":v2.5.7");
    expect(guide?.steps[0]?.command).toContain("docker pull ghcr.io/networknerd1337/nerdgram1337:v2.5.7");
    expect(guide?.steps.map((step) => step.command).join("\n")).toContain("NERDGRAM_INSTALL_HINT=run");
    expect(guide?.steps.map((step) => step.command).join("\n")).toContain("127.0.0.1:8787:8787");
    expect(guide?.compose[0]?.command).toBe("docker compose pull && docker compose up -d");
    expect(guide?.persistNote).toContain("Diagrams in the /data volume are kept");
    expect(guide?.watchtowerNote).toContain("Docker socket");
  });

  it("highlights Compose and fills the run command from what was detected", () => {
    const guide = dockerGuideForTag(
      "v2.5.7",
      detectDockerRun({
        env: { NERDGRAM_INSTALL_HINT: "compose", NERDGRAM_IMAGE_TAG: "v2.5.6", PORT: "9000" },
        hostname: "lab-nerdgram1337-1",
        dockerenv: true,
        mountinfo: mount("campus"),
        dataDir: "/data",
      }),
    );
    const compose = guide?.variants.find((variant) => variant.id === "compose");
    const run = guide?.variants.find((variant) => variant.id === "run");
    const pin = guide?.variants.find((variant) => variant.id === "pin");
    expect(guide?.unsureLabel).toBeNull();
    expect(compose?.highlighted).toBe(true);
    expect(compose?.steps[0]?.command).toBe("docker compose pull && docker compose up -d");
    expect(run?.highlighted).toBe(false);
    expect(run?.steps.map((step) => step.command).join("\n")).toContain("--name lab-nerdgram1337-1");
    expect(run?.steps.map((step) => step.command).join("\n")).toContain("-v campus:/data");
    expect(run?.steps.map((step) => step.command).join("\n")).toContain("127.0.0.1:9000:9000");
    expect(pin?.highlighted).toBe(true);
    expect(pin?.steps[0]?.command).toBe("docker pull ghcr.io/networknerd1337/nerdgram1337:v2.5.7");
    expect(pin?.note).toContain("v2.5.6");
    expect(pin?.note).toContain("v2.5.7");
  });

  it("uses podman in the run commands", () => {
    const guide = dockerGuideForTag(
      "v2.5.6",
      detectDockerRun({ env: { NERDGRAM_INSTALL_HINT: "podman" }, hostname: "nerdgram", containerenv: true }),
    );
    expect(guide?.variants.find((variant) => variant.id === "run")?.highlighted).toBe(true);
    expect(guide?.steps[0]?.command.startsWith("podman pull ")).toBe(true);
    expect(guide?.steps[1]?.command).toBe("podman stop nerdgram");
  });
});
