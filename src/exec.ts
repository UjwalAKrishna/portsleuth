import { execFile } from "node:child_process";
import { join } from "node:path";

/** Limit for external commands; a call site may pass a longer one. */
export const COMMAND_TIMEOUT_MS = 3000;

export interface RunResult {
  stdout: string;
  stderr: string;
  /** Exit code, or null when the command never ran or was killed. */
  code: number | null;
  missing: boolean;
  timedOut: boolean;
  /** The limit the command ran under. */
  timeoutMs: number;
}

export type Runner = (
  file: string,
  args: string[],
  timeoutMs: number,
) => Promise<RunResult>;

/** Thrown when no information about listening ports could be collected at all. */
export class CollectError extends Error {
  override name = "CollectError";
}

function windowsRoot(): string {
  return process.env.SystemRoot ?? "C:\\Windows";
}

/** Full path of a Windows system tool, so a same-named file elsewhere is never run. */
export function system32(...parts: string[]): string {
  return join(windowsRoot(), "System32", ...parts);
}

/** Runs a command without a shell. Never rejects: failures are described in the result. */
export const run: Runner = (file, args, timeoutMs) =>
  new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
        windowsHide: true,
        encoding: "utf8",
        // Windows looks for executables in the working directory before PATH.
        cwd: process.platform === "win32" ? windowsRoot() : undefined,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({
            stdout,
            stderr,
            code: 0,
            missing: false,
            timedOut: false,
            timeoutMs,
          });
          return;
        }
        resolve({
          stdout,
          stderr: stderr || error.message,
          code: typeof error.code === "number" ? error.code : null,
          missing: (error as NodeJS.ErrnoException).code === "ENOENT",
          timedOut: error.killed === true,
          timeoutMs,
        });
      },
    );
    // PowerShell waits for end of input before exiting when stdin is a pipe.
    child.stdin?.end();
  });

/** One-line reason a command failed, for error messages. */
export function failureReason(file: string, result: RunResult): string {
  if (result.missing) return `${file} was not found`;
  if (result.timedOut)
    return `${file} did not finish within ${result.timeoutMs / 1000} seconds`;
  const firstLine = result.stderr.trim().split(/\r?\n/, 1)[0];
  return firstLine
    ? `${file} failed: ${firstLine}`
    : `${file} failed with exit code ${result.code}`;
}
