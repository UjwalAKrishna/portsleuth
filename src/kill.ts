import { setTimeout as delay } from "node:timers/promises";
import { collect, type PortRange } from "./collect.ts";
import { COMMAND_TIMEOUT_MS, failureReason, run, system32 } from "./exec.ts";
import type { Listener } from "./types.ts";

const EXIT_WAIT_MS = 3000;
const POLL_MS = 50;
/** Pid 0 is the idle process or a process group; pid 4 is the Windows kernel. */
const PROTECTED_PIDS = new Set([0, 4, process.pid]);

export type Signal = "SIGTERM" | "SIGKILL";

export interface KillResult {
  port: number;
  pid: number | null;
  /** The signal that was sent, or requested if none was. */
  signal: Signal;
  ok: boolean;
  message: string;
}

/** Outcome of sending a signal; `error` is null when it was delivered. */
export interface Sent {
  signal: Signal;
  error: string | null;
}

export interface KillDeps {
  collect: (range: PortRange) => Promise<Listener[]>;
  send: (pid: number, force: boolean) => Promise<Sent>;
  isAlive: (pid: number) => boolean;
  waitMs: number;
}

async function sendWindows(pid: number, force: boolean): Promise<Sent> {
  const taskkill = system32("taskkill.exe");
  if (!force) {
    const polite = await run(
      taskkill,
      ["/PID", String(pid)],
      COMMAND_TIMEOUT_MS,
    );
    if (polite.code === 0) return { signal: "SIGTERM", error: null };
  }
  // Console processes have no window to close, so taskkill refuses to stop them
  // without /F. A graceful stop then ends that one process and not its children.
  const tree = force ? ["/T"] : [];
  const forced = await run(
    taskkill,
    ["/F", ...tree, "/PID", String(pid)],
    COMMAND_TIMEOUT_MS,
  );
  return {
    signal: "SIGKILL",
    error: forced.code === 0 ? null : failureReason("taskkill", forced),
  };
}

function sendPosix(pid: number, force: boolean): Sent {
  const signal = force ? "SIGKILL" : "SIGTERM";
  try {
    process.kill(pid, signal);
    return { signal, error: null };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ESRCH") return { signal, error: null };
    return {
      signal,
      error: code === "EPERM" ? "permission denied" : String(error),
    };
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

const systemDeps: KillDeps = {
  collect,
  send: async (pid, force) =>
    process.platform === "win32"
      ? sendWindows(pid, force)
      : sendPosix(pid, force),
  isAlive,
  waitMs: EXIT_WAIT_MS,
};

/** Waits for the process to exit, or at least to release the port. */
async function released(
  port: number,
  pid: number,
  deps: KillDeps,
): Promise<boolean> {
  const deadline = Date.now() + deps.waitMs;
  while (deps.isAlive(pid)) {
    if (Date.now() >= deadline) {
      const rows = await deps.collect({ from: port, to: port });
      return !rows.some((row) => row.pid === pid);
    }
    await delay(POLL_MS);
  }
  return true;
}

/** Signals a listener that was collected immediately before this call. */
async function stopRow(
  row: Listener,
  force: boolean,
  deps: KillDeps,
): Promise<KillResult> {
  const { port, pid } = row;
  const requested: Signal = force ? "SIGKILL" : "SIGTERM";
  const refuse = (message: string): KillResult => ({
    port,
    pid,
    signal: requested,
    ok: false,
    message,
  });

  if (row.docker !== null && !force) {
    return refuse(
      `port ${port} is published by container ${row.docker}; stop it with: docker stop ${row.docker}`,
    );
  }
  if (pid === null) {
    return refuse(
      `the owner of port ${port} is not visible to this user; retry with elevated privileges`,
    );
  }
  if (PROTECTED_PIDS.has(pid)) {
    return refuse(`refusing to stop protected pid ${pid}`);
  }

  const who = `${row.name ?? "process"} (pid ${pid}) on port ${port}`;
  const { signal, error } = await deps.send(pid, force);
  if (error !== null) {
    return { port, pid, signal, ok: false, message: `${who}: ${error}` };
  }
  if (!(await released(port, pid, deps))) {
    const hint = force ? "" : "; try a force kill";
    return {
      port,
      pid,
      signal,
      ok: false,
      message: `${who} is still running after ${deps.waitMs / 1000} seconds${hint}`,
    };
  }
  const verb = signal === "SIGKILL" ? "force stopped" : "stopped";
  return { port, pid, signal, ok: true, message: `${verb} ${who}` };
}

/** Stops one process, provided it still listens on the port. */
export async function stopListener(
  target: { port: number; pid: number | null },
  force: boolean,
  deps: KillDeps = systemDeps,
): Promise<KillResult> {
  const { port, pid } = target;
  const rows = await deps.collect({ from: port, to: port });
  const row = rows.find((candidate) => candidate.pid === pid);
  if (row) return stopRow(row, force, deps);
  return {
    port,
    pid,
    signal: force ? "SIGKILL" : "SIGTERM",
    ok: false,
    message: `pid ${pid ?? "-"} is no longer listening on port ${port}`,
  };
}

/**
 * Stops every process listening on a port, such as a server and its workers.
 * Processes that appear after the call starts are left alone.
 */
export async function stopPort(
  port: number,
  force: boolean,
  deps: KillDeps = systemDeps,
): Promise<KillResult[]> {
  let rows = await deps.collect({ from: port, to: port });
  const results: KillResult[] = [];
  for (const [index, { pid }] of rows.entries()) {
    if (index > 0) rows = await deps.collect({ from: port, to: port });
    // Stopping a server usually takes its workers down with it.
    const row = rows.find((candidate) => candidate.pid === pid);
    if (row) results.push(await stopRow(row, force, deps));
  }
  return results;
}
