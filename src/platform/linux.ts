import { readFile, readlink } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  COMMAND_TIMEOUT_MS,
  CollectError,
  failureReason,
  type Runner,
} from "../exec.ts";
import { quotePosix } from "../format.ts";
import type { PortFilter, RawListener } from "../types.ts";
import {
  LSOF_LISTEN_ARGS,
  readLsofListeners,
  type Socket,
  splitEndpoint,
} from "./darwin.ts";

/** /proc reports process start times in USER_HZ, which Linux fixes at 100. */
const CLOCK_TICKS_PER_SECOND = 100;

type LinuxSocket = Omit<Socket, "pid"> & { pid: number | null };

/**
 * Parses `ss -ltnpH`. The users column is absent when the socket belongs to
 * another user, in which case the owner is unknown.
 */
export function parseSs(output: string): LinuxSocket[] {
  const sockets: LinuxSocket[] = [];
  for (const line of output.split(/\r?\n/)) {
    const usersAt = line.indexOf("users:(");
    const columns = (usersAt < 0 ? line : line.slice(0, usersAt)).split(/\s+/);
    const local = columns.find((column) => /:\d+$/.test(column));
    const endpoint = local ? splitEndpoint(local) : null;
    if (!endpoint) continue;

    const owners = new Map<number, string>();
    if (usersAt >= 0) {
      const users = line.slice(usersAt);
      for (const match of users.matchAll(/\("(.*?)",pid=(\d+)/g)) {
        owners.set(Number(match[2]), match[1] ?? "");
      }
    }
    if (owners.size === 0) {
      sockets.push({ ...endpoint, pid: null, name: null });
    }
    for (const [pid, name] of owners) {
      sockets.push({ ...endpoint, pid, name: name || null });
    }
  }
  return sockets;
}

/**
 * ss and lsof report the main thread's name, which Node.js 24 and later set to
 * "MainThread" or "node-MainThread". The executable names the process then.
 */
export function processName(
  name: string | null,
  exe: string | null,
): string | null {
  if (exe === null || !/(^|-)MainThread$/.test(name ?? "")) return name;
  // The kernel marks an executable that was replaced after the process started.
  return basename(exe.replace(/ \(deleted\)$/, ""));
}

/** Turns the NUL-separated /proc/<pid>/cmdline into a runnable command line. */
export function parseCmdline(content: string): string | null {
  const args = content.replace(/\0+$/, "").split("\0");
  // A single entry is either a bare executable or a title the process set for itself.
  const command = args.length === 1 ? args[0] : args.map(quotePosix).join(" ");
  return command?.trim() || null;
}

/** Computes process age from /proc/<pid>/stat and /proc/uptime. */
export function parseUptime(stat: string, systemUptime: string): number | null {
  // The command name in field 2 may contain spaces and parentheses.
  const fields = stat
    .slice(stat.lastIndexOf(")") + 1)
    .trim()
    .split(/\s+/);
  const startTicks = Number.parseInt(fields[19] ?? "", 10);
  const uptime = Number.parseFloat(systemUptime);
  if (Number.isNaN(startTicks) || Number.isNaN(uptime)) return null;
  return Math.max(0, Math.floor(uptime - startTicks / CLOCK_TICKS_PER_SECOND));
}

/** Reads resident memory from /proc/<pid>/status. */
export function parseRss(status: string): number | null {
  const match = /^VmRSS:\s*(\d+)\s*kB/m.exec(status);
  return match ? Number(match[1]) * 1024 : null;
}

async function listSockets(run: Runner): Promise<LinuxSocket[]> {
  const ss = await run("ss", ["-ltnpH"], COMMAND_TIMEOUT_MS);
  if (ss.code === 0) return parseSs(ss.stdout);
  const lsof = await run("lsof", LSOF_LISTEN_ARGS, COMMAND_TIMEOUT_MS);
  if (lsof.missing) {
    throw new CollectError(
      `could not list ports: ${failureReason("ss", ss)} and ${failureReason("lsof", lsof)}`,
    );
  }
  return readLsofListeners(lsof);
}

/** Reads what /proc exposes; entries owned by other users stay unresolved. */
async function orNull(read: Promise<string>): Promise<string | null> {
  try {
    return await read;
  } catch {
    return null;
  }
}

export async function collectLinux(
  include: PortFilter,
  run: Runner,
  procRoot = "/proc",
): Promise<RawListener[]> {
  const sockets = (await listSockets(run)).filter((s) => include(s.port));
  const systemUptime = await orNull(readFile(join(procRoot, "uptime"), "utf8"));

  return Promise.all(
    sockets.map(async (socket) => {
      const dir = join(procRoot, String(socket.pid));
      const [cmdline, cwd, exe, stat, status] =
        socket.pid === null
          ? [null, null, null, null, null]
          : await Promise.all([
              orNull(readFile(join(dir, "cmdline"), "utf8")),
              orNull(readlink(join(dir, "cwd"))),
              orNull(readlink(join(dir, "exe"))),
              orNull(readFile(join(dir, "stat"), "utf8")),
              orNull(readFile(join(dir, "status"), "utf8")),
            ]);
      return {
        ...socket,
        name: processName(socket.name, exe),
        command: cmdline === null ? null : parseCmdline(cmdline),
        cwd,
        uptimeSeconds:
          stat === null || systemUptime === null
            ? null
            : parseUptime(stat, systemUptime),
        memoryBytes: status === null ? null : parseRss(status),
      };
    }),
  );
}
