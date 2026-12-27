import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_RANGE, parseCommand, UsageError } from "../src/args.ts";

test("defaults to the interactive list over the default range", () => {
  assert.deepEqual(parseCommand([]), {
    kind: "auto",
    range: DEFAULT_RANGE,
    json: false,
    color: true,
  });
});

test("--json alone means list, and --all overrides --range", () => {
  assert.deepEqual(
    parseCommand(["--json", "--all", "--range", "1-2", "--no-color"]),
    { kind: "list", range: null, json: true, color: false },
  );
});

test("parses a range and the kill command", () => {
  assert.deepEqual(parseCommand(["list", "--range", "80-443"]), {
    kind: "list",
    range: { from: 80, to: 443 },
    json: false,
    color: true,
  });
  assert.deepEqual(parseCommand(["kill", "8000", "--force", "--json"]), {
    kind: "kill",
    port: 8000,
    force: true,
    json: true,
  });
});

test("help and version win over other arguments", () => {
  assert.equal(parseCommand(["kill", "-h"]).kind, "help");
  assert.equal(parseCommand(["-v"]).kind, "version");
});

for (const argv of [
  ["bogus"],
  ["--bogus"],
  ["list", "8000"],
  ["list", "--force"],
  ["--range"],
  ["--range", "8000"],
  ["--range", "9000-8000"],
  ["--range", "0-70000"],
  ["kill"],
  ["kill", "0"],
  ["kill", "80a"],
  ["kill", "65536"],
  ["kill", "80", "81"],
  ["kill", "80", "--all"],
]) {
  test(`rejects: ${argv.join(" ")}`, () => {
    assert.throws(() => parseCommand(argv), UsageError);
  });
}
