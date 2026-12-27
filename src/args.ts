import { parseArgs } from "node:util";
import type { PortRange } from "./collect.ts";

export const DEFAULT_RANGE: PortRange = { from: 3000, to: 9999 };

export class UsageError extends Error {
  override name = "UsageError";
}

export type Command =
  | { kind: "help" }
  | { kind: "version" }
  | {
      /** "auto" is interactive on a terminal and a plain list elsewhere. */
      kind: "auto" | "list";
      range: PortRange | null;
      json: boolean;
      color: boolean;
    }
  | { kind: "kill"; port: number; force: boolean; json: boolean };

function parsePort(text: string): number {
  const port = /^\d{1,5}$/.test(text) ? Number(text) : 0;
  if (port < 1 || port > 65535) {
    throw new UsageError(`invalid port "${text}": expected 1-65535`);
  }
  return port;
}

export function parseRange(text: string): PortRange {
  const match = /^(\d+)-(\d+)$/.exec(text);
  if (!match?.[1] || !match[2]) {
    throw new UsageError(`invalid range "${text}": expected <from>-<to>`);
  }
  const range = { from: parsePort(match[1]), to: parsePort(match[2]) };
  if (range.from > range.to) {
    throw new UsageError(`invalid range "${text}": start is above end`);
  }
  return range;
}

function parseOptions(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        range: { type: "string" },
        all: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        force: { type: "boolean", default: false },
        "no-color": { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : `${error}`);
  }
}

/** Parses command line arguments, throwing UsageError when they are invalid. */
export function parseCommand(argv: string[]): Command {
  const { values, positionals } = parseOptions(argv);
  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };

  const [name, ...rest] = positionals;
  if (name === "kill") {
    const [port, ...extra] = rest;
    if (port === undefined) throw new UsageError("kill needs a port");
    if (extra.length > 0) throw new UsageError("kill takes a single port");
    if (values.range !== undefined || values.all) {
      throw new UsageError("--range and --all do not apply to kill");
    }
    return {
      kind: "kill",
      port: parsePort(port),
      force: values.force,
      json: values.json,
    };
  }

  if (name !== undefined && name !== "list") {
    throw new UsageError(`unknown command "${name}"`);
  }
  if (rest.length > 0) throw new UsageError(`unexpected argument "${rest[0]}"`);
  if (values.force) throw new UsageError("--force only applies to kill");
  const range =
    values.range === undefined ? DEFAULT_RANGE : parseRange(values.range);
  return {
    kind: name === "list" || values.json ? "list" : "auto",
    range: values.all ? null : range,
    json: values.json,
    color: !values["no-color"],
  };
}
