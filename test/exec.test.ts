import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMAND_TIMEOUT_MS, failureReason, run } from "../src/exec.ts";

test("run stops a command at the given limit and names it", async () => {
  const hang = ["-e", "setTimeout(() => {}, 60_000)"];
  const result = await run(process.execPath, hang, 200);
  assert.equal(result.timedOut, true);
  assert.equal(
    failureReason("node", result),
    "node did not finish within 0.2 seconds",
  );
});

test("run returns the output of a command that finishes", async () => {
  const print = ["-e", "process.stdout.write('ok')"];
  const result = await run(process.execPath, print, COMMAND_TIMEOUT_MS);
  assert.deepEqual([result.stdout, result.code], ["ok", 0]);
});
