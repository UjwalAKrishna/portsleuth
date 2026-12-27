import { collectDocker } from "./docker.ts";
import { CollectError, type Runner, run as runCommand } from "./exec.ts";
import { findGitInfo, type GitInfo } from "./gitinfo.ts";
import { collectDarwin } from "./platform/darwin.ts";
import { collectLinux } from "./platform/linux.ts";
import { collectWin32 } from "./platform/win32.ts";
import type { Listener, PortFilter, RawListener } from "./types.ts";

export interface PortRange {
  from: number;
  to: number;
}

const DOCKER_PROXY = /docker|vpnkit|wslrelay|rootless/i;

function collectRaw(include: PortFilter, run: Runner): Promise<RawListener[]> {
  switch (process.platform) {
    case "linux":
      return collectLinux(include, run);
    case "darwin":
      return collectDarwin(include, run);
    case "win32":
      return collectWin32(include, run);
    default:
      throw new CollectError(`unsupported platform: ${process.platform}`);
  }
}

/** Lower is preferred when one process listens on several addresses. */
function addressRank(address: string): number {
  if (address === "0.0.0.0" || address === "*") return 0;
  if (address === "::") return 1;
  return address.includes(":") ? 3 : 2;
}

/** Keeps one row per port and process, sorted by port then pid. */
export function dedupe(listeners: RawListener[]): RawListener[] {
  const rows = new Map<string, RawListener>();
  for (const listener of listeners) {
    const key = `${listener.port}/${listener.pid}`;
    const existing = rows.get(key);
    if (
      !existing ||
      addressRank(listener.address) < addressRank(existing.address)
    ) {
      rows.set(key, listener);
    }
  }
  return [...rows.values()].sort(
    (a, b) => a.port - b.port || (a.pid ?? 0) - (b.pid ?? 0),
  );
}

/** Adds repository, branch and container names to raw listeners. */
export function enrich(
  listeners: RawListener[],
  containers: Map<number, string>,
  gitInfo: (cwd: string) => GitInfo = findGitInfo,
): Listener[] {
  const repos = new Map<string, GitInfo>();
  const perPort = new Map<number, number>();
  for (const { port } of listeners) {
    perPort.set(port, (perPort.get(port) ?? 0) + 1);
  }
  return listeners.map((listener) => {
    const { cwd, port, pid, name } = listener;
    let git: GitInfo = { repo: null, branch: null };
    if (cwd !== null) {
      git = repos.get(cwd) ?? gitInfo(cwd);
      repos.set(cwd, git);
    }
    // When processes share a port, only Docker's own forwarder is the container.
    const ownsContainerPort =
      perPort.get(port) === 1 || pid === null || DOCKER_PROXY.test(name ?? "");
    return {
      port,
      address: listener.address,
      pid,
      name,
      command: listener.command,
      cwd,
      repo: git.repo,
      branch: git.branch,
      docker: ownsContainerPort ? (containers.get(port) ?? null) : null,
      uptimeSeconds: listener.uptimeSeconds,
      memoryBytes: listener.memoryBytes,
    };
  });
}

/** Collects listening TCP ports in `range`, or every port when it is null. */
export async function collect(
  range: PortRange | null,
  run: Runner = runCommand,
): Promise<Listener[]> {
  const include: PortFilter = (port) =>
    range === null || (port >= range.from && port <= range.to);
  const [raw, containers] = await Promise.all([
    collectRaw(include, run),
    collectDocker(run),
  ]);
  return enrich(dedupe(raw), containers);
}
