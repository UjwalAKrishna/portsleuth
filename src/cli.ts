#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { type Command, parseCommand, UsageError } from "./args.ts";
import { collect } from "./collect.ts";
import { sanitize } from "./format.ts";
import { stopPort } from "./kill.ts";
import { describeRange, renderTable } from "./render.ts";
import { runTui } from "./tui.ts";

const EXIT_KILL_FAILED = 1;
const EXIT_ERROR = 2;
/** Width used when stdout is a pipe or file and has no size of its own. */
const PIPED_WIDTH = 160;

const HELP = `portsleuth: see what owns each local port, then stop it

Usage:
  portsleuth [options]              interactive list of listening ports
  portsleuth list [options]         print the table once
  portsleuth kill <port> [--force]  stop whatever listens on a port

Options:
  --range <a-b>   port range to show (default 3000-9999)
  --all           show every listening TCP port
  --json          print JSON to stdout
  --force         with kill: stop the process immediately
  --no-color      disable colour (NO_COLOR is also honoured)
  -h, --help      show this help
  -v, --version   show the version

Exit codes: 0 success, 1 nothing to kill or kill failed, 2 usage or runtime error
`;

function version(): string {
  const url = new URL("../package.json", import.meta.url);
  const manifest = JSON.parse(readFileSync(url, "utf8")) as { version: string };
  return manifest.version;
}

async function list(
  command: Extract<Command, { kind: "auto" | "list" }>,
): Promise<number> {
  const listeners = await collect(command.range);
  if (command.json) {
    const report = { version: 1, platform: process.platform, listeners };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }
  if (listeners.length === 0) {
    const hint = command.range === null ? "" : " Use --all to see every port.";
    process.stdout.write(
      `Nothing is listening on ${describeRange(command.range)}.${hint}\n`,
    );
    return 0;
  }
  const lines = renderTable(listeners, {
    width: process.stdout.columns || PIPED_WIDTH,
    color: useColor(command),
  });
  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

/** The interactive view needs a terminal on both ends. */
function isInteractive(): boolean {
  return process.stdin.isTTY === true && process.stdout.isTTY === true;
}

function useColor(command: { color: boolean }): boolean {
  return command.color && !process.env.NO_COLOR && process.stdout.isTTY;
}

async function kill(
  command: Extract<Command, { kind: "kill" }>,
): Promise<number> {
  const { port, force, json } = command;
  const results = await stopPort(port, force);
  if (results.length === 0) {
    results.push({
      port,
      pid: null,
      signal: force ? "SIGKILL" : "SIGTERM",
      ok: false,
      message: `nothing is listening on port ${port}`,
    });
  }
  for (const { message, ...result } of results) {
    if (json) process.stdout.write(`${JSON.stringify(result)}\n`);
    if (!result.ok) process.stderr.write(`portsleuth: ${sanitize(message)}\n`);
    else if (!json) process.stdout.write(`${sanitize(message)}\n`);
  }
  return results.every((result) => result.ok) ? 0 : EXIT_KILL_FAILED;
}

async function main(argv: string[]): Promise<number> {
  const command = parseCommand(argv);
  switch (command.kind) {
    case "help":
      process.stdout.write(HELP);
      return 0;
    case "version":
      process.stdout.write(`${version()}\n`);
      return 0;
    case "kill":
      return kill(command);
    case "auto":
      if (!isInteractive()) return list(command);
      // Exit at once: a refresh may still be running in the background.
      return process.exit(
        await runTui({ range: command.range, color: useColor(command) }),
      );
    case "list":
      return list(command);
  }
}

process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  // The reader closed the pipe, as `portsleuth list | head -1` does.
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`portsleuth: ${sanitize(message)}\n`);
  if (error instanceof UsageError) {
    process.stderr.write("Run portsleuth --help for usage.\n");
  }
  process.exitCode = EXIT_ERROR;
}
