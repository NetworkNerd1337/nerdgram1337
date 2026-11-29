/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { DockerUpgradeSteps } from "../src/components/DockerUpgradeSteps";
import type { UpdateStatus } from "../src/types";

type Guide = NonNullable<UpdateStatus["docker"]>;

const steps = [
  { title: "Pull the new image", command: "docker pull ghcr.io/networknerd1337/nerdgram1337:v2.5.7" },
  { title: "Stop the old container", command: "docker stop nerdgram1337" },
];

function guide(extra: Partial<Guide>): Guide {
  return {
    image: "ghcr.io/networknerd1337/nerdgram1337",
    tag: "v2.5.7",
    steps,
    compose: [{ title: "Pull and recreate", command: "docker compose pull && docker compose up -d" }],
    composeNote: "Compose keeps the volume.",
    persistNote: "Diagrams in the /data volume are kept.",
    watchtowerNote: "Watchtower can pull a new image. It needs the Docker socket.",
    ...extra,
  };
}

describe("Docker upgrade steps", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(value: Guide, onCopy: (command: string) => Promise<void> = async () => undefined) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<DockerUpgradeSteps guide={value} copied={null} onCopy={onCopy} />);
    });
  }

  it("shows the generic steps when the container start is unknown", () => {
    render(guide({ unsureLabel: "We couldn't tell how this container was started.", detected: "unknown" }));
    expect(host?.textContent).toContain("We couldn't tell how this container was started.");
    expect(host?.textContent).toContain("docker run");
    expect(host?.textContent).toContain("Docker Compose");
    expect(host?.textContent).toContain("Diagrams in the /data volume are kept.");
    expect(host?.querySelector("a")?.getAttribute("href")).toBe("https://containrrr.dev/watchtower/");
    expect(host?.querySelectorAll("button").length).toBeGreaterThan(0);
    expect(host?.querySelector(".is-detected")).toBeNull();
  });

  it("keeps both command sets and highlights only a pinned tag when the start method is unknown", () => {
    render(
      guide({
        unsureLabel: "We couldn't tell how this container was started.",
        detected: "unknown",
        variants: [
          {
            id: "compose",
            title: "Docker Compose",
            highlighted: false,
            note: "",
            steps: [{ title: "Pull and recreate", command: "docker compose pull && docker compose up -d" }],
          },
          {
            id: "run",
            title: "docker run",
            highlighted: false,
            note: "",
            steps,
          },
          {
            id: "pin",
            title: "Pinned tag",
            highlighted: true,
            note: "Change that tag to v2.5.7.",
            steps: [{ title: "Pull v2.5.7", command: "docker pull ghcr.io/networknerd1337/nerdgram1337:v2.5.7" }],
          },
        ],
      }),
    );
    expect(host?.textContent).toContain("We couldn't tell how this container was started.");
    expect(host?.textContent).toContain("docker run");
    expect(host?.textContent).toContain("Docker Compose");
    expect(host?.querySelector(".is-detected")?.textContent).toContain("Pinned tag");
    expect(host?.querySelector(".is-detected")?.textContent).toContain("Change that tag to v2.5.7.");
  });

  it("opens the detected variant and collapses the others", () => {
    const copied: string[] = [];
    render(
      guide({
        unsureLabel: null,
        detected: "compose",
        variants: [
          {
            id: "compose",
            title: "Docker Compose",
            highlighted: true,
            note: "Change the image tag in the Compose file to v2.5.7.",
            steps: [{ title: "Pull and recreate", command: "docker compose pull && docker compose up -d" }],
          },
          {
            id: "run",
            title: "docker run",
            highlighted: false,
            note: "Uses the detected name.",
            steps: steps,
          },
          {
            id: "pin",
            title: "Pinned tag",
            highlighted: true,
            note: "Change that tag to v2.5.7.",
            steps: [{ title: "Pull v2.5.7", command: "docker pull ghcr.io/networknerd1337/nerdgram1337:v2.5.7" }],
          },
        ],
      }),
      async (command) => {
        copied.push(command);
      },
    );
    expect(host?.querySelector(".is-detected")?.textContent).toContain("Docker Compose");
    expect(host?.querySelector("details summary")?.textContent).toBe("docker run");
    expect(host?.textContent).toContain("Change that tag to v2.5.7.");
    const copy = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Copy");
    act(() => {
      copy?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(copied[0]).toContain("docker compose pull && docker compose up -d");
  });
});
