import { readFileSync } from "node:fs";
import { basename } from "node:path";
import {
  COMMAND_TIMEOUT_MS,
  type Runner,
  type RunResult,
} from "../src/exec.ts";
import type { Listener } from "../src/types.ts";

export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

export function result(stdout: string, code: number | null = 0): RunResult {
  return {
    stdout,
    stderr: "",
    code,
    missing: false,
    timedOut: false,
    timeoutMs: COMMAND_TIMEOUT_MS,
  };
}

export const missing: RunResult = {
  ...result("", null),
  missing: true,
};

/** A runner that answers by executable name and records every call. */
export function fakeRunner(
  answer: (file: string, args: string[]) => RunResult,
): { run: Runner; calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    run: async (file, args) => {
      const name = basename(file);
      calls.push([name, ...args]);
      return answer(name, args);
    },
  };
}

export function listener(fields: Partial<Listener> = {}): Listener {
  return {
    port: 8000,
    address: "127.0.0.1",
    pid: 4312,
    name: "python",
    command: "uvicorn app.main:app --reload",
    cwd: "/home/dev/billing-api",
    repo: "billing-api",
    branch: "feat/webhooks",
    docker: null,
    uptimeSeconds: 86400,
    memoryBytes: 73400320,
    ...fields,
  };
}
