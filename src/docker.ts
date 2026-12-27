import { COMMAND_TIMEOUT_MS, type Runner } from "./exec.ts";

/** Parses `docker ps` name and ports columns into host TCP port to container name. */
export function parseDockerPs(output: string): Map<number, string> {
  const containers = new Map<number, string>();
  for (const line of output.split(/\r?\n/)) {
    const [name, ports] = line.split("\t");
    if (!name || !ports) continue;
    for (const mapping of ports.split(",")) {
      const match = /:(\d+)(?:-(\d+))?->[\d-]+\/tcp$/.exec(mapping.trim());
      if (!match) continue;
      const first = Number(match[1]);
      const last = Math.min(Number(match[2] ?? first), 65535);
      for (let port = first; port <= last; port++) containers.set(port, name);
    }
  }
  return containers;
}

/** Published container ports, or an empty map when Docker is absent or down. */
export async function collectDocker(run: Runner): Promise<Map<number, string>> {
  const result = await run(
    "docker",
    ["ps", "--format", "{{.Names}}\\t{{.Ports}}"],
    COMMAND_TIMEOUT_MS,
  );
  return result.code === 0 ? parseDockerPs(result.stdout) : new Map();
}
