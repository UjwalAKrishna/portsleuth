import {
  COMMAND_TIMEOUT_MS,
  CollectError,
  failureReason,
  type Runner,
  type RunResult,
} from "../exec.ts";
import type { PortFilter, RawListener } from "../types.ts";

export const LSOF_LISTEN_ARGS = ["-iTCP", "-sTCP:LISTEN", "-nP", "-F", "pcn"];

/** Splits "127.0.0.1:80", "[::1]:80" or "*:80" into address and port. */
export function splitEndpoint(
  text: string,
): { address: string; port: number } | null {
  const match = /^(.+):(\d+)$/.exec(text);
  if (!match?.[1]) return null;
  const port = Number(match[2]);
  if (port < 1 || port > 65535) return null;
  return { address: match[1].replace(/^\[(.*)\]$/, "$1"), port };
}

/** Decodes the \xNN escapes lsof uses for spaces and non-ASCII bytes. */
function unescapeLsof(text: string): string {
  return text.replace(/(?:\\x[0-9a-f]{2})+/gi, (run) =>
    Buffer.from(run.replaceAll("\\x", ""), "hex").toString("utf8"),
  );
}

export interface Socket {
  port: number;
  address: string;
  pid: number;
  name: string | null;
}

/** Parses `lsof -F pcn`: one field per line, process fields before file fields. */
export function parseLsofListeners(output: string): Socket[] {
  const sockets: Socket[] = [];
  let pid: number | null = null;
  let name: string | null = null;
  for (const line of output.split(/\r?\n/)) {
    const value = line.slice(1);
    if (line.startsWith("p")) {
      pid = /^\d+$/.test(value) ? Number(value) : null;
      name = null;
    } else if (line.startsWith("c")) {
      name = unescapeLsof(value) || null;
    } else if (line.startsWith("n") && pid !== null) {
      const endpoint = splitEndpoint(value);
      if (endpoint) sockets.push({ ...endpoint, pid, name });
    }
  }
  return sockets;
}

/** Parses `lsof -a -d cwd -Fn` into a map of pid to working directory. */
export function parseLsofCwds(output: string): Map<number, string> {
  const cwds = new Map<number, string>();
  let pid: number | null = null;
  for (const line of output.split(/\r?\n/)) {
    const value = line.slice(1);
    if (line.startsWith("p")) {
      pid = /^\d+$/.test(value) ? Number(value) : null;
    } else if (line.startsWith("n/") && pid !== null) {
      // An unreadable directory is reported as "/path (readlink: ...)" or similar.
      if (!/ \((?:readlink|stat|opendir): /.test(value)) {
        cwds.set(pid, unescapeLsof(value));
      }
    }
  }
  return cwds;
}

/** Parses ps elapsed time, `[[dd-]hh:]mm:ss`, into seconds. */
export function parseEtime(text: string): number | null {
  const match = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text);
  if (!match) return null;
  const [days, hours, minutes, seconds] = match
    .slice(1)
    .map((part) => Number(part ?? 0)) as [number, number, number, number];
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
}

export interface ProcessDetails {
  command: string | null;
  uptimeSeconds: number | null;
  memoryBytes: number | null;
}

/** Parses headerless `ps` rows of pid, etime, rss (KiB) and command. */
export function parsePs(output: string): Map<number, ProcessDetails> {
  const processes = new Map<number, ProcessDetails>();
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/.exec(line);
    if (!match) continue;
    const [, pid, etime = "", rss = "", command = ""] = match;
    processes.set(Number(pid), {
      command: command.trim() || null,
      uptimeSeconds: parseEtime(etime),
      memoryBytes: /^\d+$/.test(rss) ? Number(rss) * 1024 : null,
    });
  }
  return processes;
}

/** Interprets an lsof listener run; it exits 1 with no output when nothing matches. */
export function readLsofListeners(result: RunResult): Socket[] {
  const sockets = parseLsofListeners(result.stdout);
  const nothingFound =
    result.code === 1 && !/^lsof: (?!WARNING)/m.test(result.stderr);
  const complete =
    !result.timedOut &&
    (sockets.length > 0 || result.code === 0 || nothingFound);
  if (complete) return sockets;
  throw new CollectError(
    `could not list ports: ${failureReason("lsof", result)}`,
  );
}

export async function collectDarwin(
  include: PortFilter,
  run: Runner,
): Promise<RawListener[]> {
  const sockets = readLsofListeners(
    await run("lsof", LSOF_LISTEN_ARGS, COMMAND_TIMEOUT_MS),
  ).filter((socket) => include(socket.port));
  if (sockets.length === 0) return [];

  const pids = [...new Set(sockets.map((socket) => socket.pid))].join(",");
  const [ps, cwd] = await Promise.all([
    // BSD ps reads "-o pid=,etime=" as one column titled ",etime=", so each
    // headerless column needs its own -o.
    run(
      "ps",
      [
        ...["-ww", "-o", "pid=", "-o", "etime=", "-o", "rss="],
        ...["-o", "command=", "-p", pids],
      ],
      COMMAND_TIMEOUT_MS,
    ),
    run("lsof", ["-a", "-d", "cwd", "-Fn", "-p", pids], COMMAND_TIMEOUT_MS),
  ]);
  const processes = parsePs(ps.stdout);
  const cwds = parseLsofCwds(cwd.stdout);

  return sockets.map((socket) => {
    const details = processes.get(socket.pid);
    return {
      ...socket,
      command: details?.command ?? null,
      cwd: cwds.get(socket.pid) ?? null,
      uptimeSeconds: details?.uptimeSeconds ?? null,
      memoryBytes: details?.memoryBytes ?? null,
    };
  });
}
