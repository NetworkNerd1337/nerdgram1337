import { detectDockerRun, safeDataDir, safePort, safeToken, type DockerRunFacts, type DockerStart } from "./dockerRun.js";
import { stableTag, parseSemver } from "./semver.js";

/** Image name #12 publishes. Tags are the same `vX.Y.Z` as the GitHub Release. */
export const GHCR_IMAGE = "ghcr.io/networknerd1337/nerdgram1337";

export const DEFAULT_CONTAINER_NAME = "nerdgram1337";
export const DEFAULT_VOLUME_NAME = "nerdgram-data";
export const DEFAULT_PUBLISH = "127.0.0.1:8787:8787";

export type DockerStep = {
  title: string;
  command: string;
};

export type DockerVariant = {
  id: "compose" | "run" | "pin";
  title: string;
  highlighted: boolean;
  note: string;
  steps: DockerStep[];
};

export const UNSURE_LABEL = "We couldn't tell how this container was started.";

export const WATCHTOWER_NOTE =
  "Watchtower can pull a new image and recreate this container. It needs the Docker socket. NerdGram does not mount that socket.";

export type DockerGuide = {
  image: string;
  tag: string;
  steps: DockerStep[];
  compose: DockerStep[];
  composeNote: string;
  persistNote: string;
  detected: DockerStart;
  unsureLabel: string | null;
  variants: DockerVariant[];
  watchtowerNote: string;
  containerName: string;
  volumeName: string;
  publish: string;
  dataDir: string;
};

/**
 * Copyable upgrade commands for a stable tag. The tag is validated again
 * here so a release body or a bad tag cannot change the shell text.
 * `facts` are read-only signals from this process. Omit them for the generic steps.
 */
export function dockerGuideForTag(tag: string, facts?: DockerRunFacts | null): DockerGuide | null {
  const parsed = parseSemver(tag);
  if (!parsed) return null;
  const stable = stableTag(parsed);
  if (!stable || stable !== tag.trim()) return null;
  const seen = facts ?? detectDockerRun({});
  const cli = seen.runtime === "podman" ? "podman" : "docker";
  const containerName = safeToken(seen.containerName, DEFAULT_CONTAINER_NAME);
  const volumeName = safeToken(seen.volumeName, DEFAULT_VOLUME_NAME);
  const dataDir = safeDataDir(seen.dataDir);
  const port = safePort(seen.port);
  const publish = `127.0.0.1:${port}:${port}`;
  const image = `${GHCR_IMAGE}:${stable}`;
  const unsure = seen.start === "unknown";
  const run = [
    `${cli} run -d`,
    `--name ${containerName}`,
    `--restart unless-stopped`,
    `-p ${publish}`,
    `-e NERDGRAM_DATA_DIR=${dataDir}`,
    "-e NERDGRAM_INSTALL=docker",
    `-e NERDGRAM_INSTALL_HINT=${seen.runtime === "podman" ? "podman" : "run"}`,
    "-e NERDGRAM_LOOPBACK_PUBLISH=1",
    `-v ${volumeName}:${dataDir}`,
    image,
  ].join(" ");
  const steps: DockerStep[] = [
    { title: "Pull the new image", command: `${cli} pull ${image}` },
    { title: "Stop the old container", command: `${cli} stop ${containerName}` },
    { title: "Remove the old container", command: `${cli} rm ${containerName}` },
    {
      title: "Start it again with the same data volume and loopback port",
      command: run,
    },
  ];
  const composeCommand = `${cli} compose pull && ${cli} compose up -d`;
  const compose: DockerStep[] = [
    { title: "Pull the image and recreate the container", command: composeCommand },
  ];
  const pinNote = seen.pinned
    ? `This container reported a pinned tag${seen.imageTag ? ` ${seen.imageTag}` : ""}. Change that tag to ${stable} before you pull. A pinned tag stays until you change it.`
    : seen.imageTag === "latest"
      ? `This container reported :latest. That tag moves when you pull. To stay on this release, change the tag to ${stable}.`
      : `The image tag is not visible inside the container. If the file pins an older vX.Y.Z, change that pin to ${stable}. If it says :latest, pull is enough.`;
  const variants: DockerVariant[] = [
    {
      id: "compose",
      title: "Docker Compose",
      highlighted: seen.start === "compose",
      note: seen.pinned
        ? `Change the image tag in the Compose file to ${stable}, then pull and recreate.`
        : "Pull the image the Compose file names, then recreate the container. The volume in that file stays.",
      steps: compose,
    },
    {
      id: "run",
      title: seen.runtime === "podman" ? "podman run" : "docker run",
      highlighted: seen.start === "run" || seen.start === "podman",
      note: `Uses container ${containerName}, volume ${volumeName}, data directory ${dataDir}, and ${publish}.`,
      steps,
    },
    {
      id: "pin",
      title: "Pinned tag",
      highlighted: seen.pinned,
      note: pinNote,
      steps: [{ title: `Pull ${stable}`, command: `${cli} pull ${image}` }],
    },
  ];
  return {
    image: GHCR_IMAGE,
    tag: stable,
    steps,
    compose,
    composeNote: variants[0]?.note ?? "",
    persistNote: `Diagrams in the ${dataDir} volume are kept. Favorites, trash, history, the GitHub token, and the rest of .meta live there, along with the Git sync mirror .nerdgram-git. Recreating the container keeps that volume. Do not run ${cli} volume rm, and do not change the volume you already mounted on ${dataDir}.`,
    detected: seen.start,
    unsureLabel: unsure ? UNSURE_LABEL : null,
    variants,
    watchtowerNote: WATCHTOWER_NOTE,
    containerName,
    volumeName,
    publish,
    dataDir,
  };
}
