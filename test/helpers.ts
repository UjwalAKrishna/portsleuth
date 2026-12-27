import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { Runner, RunResult } from "../src/exec.ts";

export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

export function result(stdout: string, code: number | null = 0): RunResult {
  return { stdout, stderr: "", code, missing: false, timedOut: false };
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
