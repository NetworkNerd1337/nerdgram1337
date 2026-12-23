import fs from "node:fs";
import path from "node:path";

/** File systems that a container loses when it is recreated or restarted. */
const TEMPORARY = new Set(["overlay", "aufs", "tmpfs", "ramfs", "vfs"]);

/**
 * Whether a path in a container is on a folder mounted from outside it.
 * `mountinfo` is the text of `/proc/self/mountinfo`.
 */
export function isOnMount(target: string, mountinfo: string): boolean {
  let best = { point: "", type: "" };
  for (const line of mountinfo.split("\n")) {
    const [left, right] = line.split(" - ");
    const point = left?.split(" ")[4]?.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)));
    const type = right?.split(" ")[0];
    if (!point || !type) continue;
    const covers = point === "/" || target === point || target.startsWith(`${point}/`);
    // A later mount on the same point hides the earlier one.
    if (covers && point.length >= best.point.length) best = { point, type };
  }
  return best.point !== "" && best.point !== "/" && !TEMPORARY.has(best.type);
}

/** False only when it is certain that a container would lose what is written there. */
export function survivesContainer(target: string): boolean {
  try {
    return isOnMount(path.resolve(target), fs.readFileSync("/proc/self/mountinfo", "utf8"));
  } catch {
    return true;
  }
}
