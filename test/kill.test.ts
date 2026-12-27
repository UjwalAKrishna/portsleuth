import assert from "node:assert/strict";
import { test } from "node:test";
import { type KillDeps, stopListener, stopPort } from "../src/kill.ts";
import type { Listener } from "../src/types.ts";
import { listener } from "./helpers.ts";

/** Simulates processes that exit when signalled, recording what was sent. */
function world(rows: Listener[], options: { stubborn?: boolean } = {}) {
  let current = rows;
  const sent: [number, boolean][] = [];
  const deps: KillDeps = {
    collect: async ({ from }) => current.filter((row) => row.port === from),
    send: async (pid, force) => {
      sent.push([pid, force]);
      if (!options.stubborn) current = current.filter((r) => r.pid !== pid);
      return { signal: force ? "SIGKILL" : "SIGTERM", error: null };
    },
    isAlive: (pid) => current.some((row) => row.pid === pid),
    waitMs: 0,
  };
  return { deps, sent };
}

test("stopListener signals a pid that still holds the port", async () => {
  const { deps, sent } = world([listener()]);
  const result = await stopListener({ port: 8000, pid: 4312 }, false, deps);
  assert.deepEqual(result, {
    port: 8000,
    pid: 4312,
    signal: "SIGTERM",
    ok: true,
    message: "stopped python (pid 4312) on port 8000",
  });
  assert.deepEqual(sent, [[4312, false]]);
});

test("stopListener never signals a pid that left the port", async () => {
  const { deps, sent } = world([listener({ pid: 99 })]);
  const result = await stopListener({ port: 8000, pid: 4312 }, true, deps);
  assert.equal(result.ok, false);
  assert.match(result.message, /no longer listening/);
  assert.deepEqual(sent, []);
});

test("refuses protected pids, unknown owners and container ports", async () => {
  for (const row of [
    listener({ pid: 0 }),
    listener({ pid: 4 }),
    listener({ pid: process.pid }),
    listener({ pid: null }),
    listener({ docker: "web" }),
  ]) {
    const { deps, sent } = world([row]);
    const [result] = await stopPort(8000, false, deps);
    assert.equal(result?.ok, false);
    assert.deepEqual(sent, []);
  }
});

test("reports a process that ignores the signal", async () => {
  const { deps } = world([listener()], { stubborn: true });
  const [result] = await stopPort(8000, false, deps);
  assert.equal(result?.ok, false);
  assert.match(result?.message ?? "", /still running.*force kill/);
});

test("reports a signal that could not be sent", async () => {
  const { deps } = world([listener()]);
  deps.send = async () => ({ signal: "SIGTERM", error: "permission denied" });
  const [result] = await stopPort(8000, false, deps);
  assert.equal(result?.ok, false);
  assert.match(result?.message ?? "", /permission denied/);
});

test("stopPort stops every owner but skips ones that already exited", async () => {
  const both = world([listener({ pid: 10 }), listener({ pid: 11 })]);
  assert.equal((await stopPort(8000, true, both.deps)).length, 2);
  assert.deepEqual(both.sent, [
    [10, true],
    [11, true],
  ]);

  const parent = world([listener({ pid: 10 }), listener({ pid: 11 })]);
  let running = [listener({ pid: 10 }), listener({ pid: 11 })];
  parent.deps.collect = async () => running;
  parent.deps.isAlive = () => false;
  const { send } = parent.deps;
  parent.deps.send = (pid, force) => {
    running = [];
    return send(pid, force);
  };
  assert.equal((await stopPort(8000, false, parent.deps)).length, 1);
  assert.deepEqual(parent.sent, [[10, false]]);
});

test("stopPort returns nothing for a free port", async () => {
  assert.deepEqual(await stopPort(8000, false, world([]).deps), []);
});
