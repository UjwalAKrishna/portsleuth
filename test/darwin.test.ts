import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectDarwin,
  parseEtime,
  parseLsofCwds,
  parseLsofListeners,
  parsePs,
  readLsofListeners,
} from "../src/platform/darwin.ts";
import { fakeRunner, fixture, result } from "./helpers.ts";

test("parseLsofListeners handles wildcards, IPv6, escapes and missing names", () => {
  assert.deepEqual(parseLsofListeners(fixture("lsof-listen.txt")), [
    { port: 49152, address: "*", pid: 501, name: "rapportd" },
    { port: 49152, address: "*", pid: 501, name: "rapportd" },
    { port: 5173, address: "*", pid: 2210, name: "node" },
    {
      port: 9222,
      address: "127.0.0.1",
      pid: 2380,
      name: "Google Chrome Helper",
    },
    { port: 9222, address: "::1", pid: 2380, name: "Google Chrome Helper" },
    { port: 7000, address: "127.0.0.1", pid: 2999, name: null },
  ]);
});

test("parseLsofCwds decodes paths and skips unreadable directories", () => {
  assert.deepEqual(
    [...parseLsofCwds(fixture("lsof-cwd.txt"))],
    [
      [501, "/"],
      [2210, "/Users/dev/web app"],
      [2380, "/Users/dev/café"],
    ],
  );
});

test("parseEtime reads every ps elapsed time form", () => {
  assert.equal(parseEtime("00:09"), 9);
  assert.equal(parseEtime("04:07"), 247);
  assert.equal(parseEtime("01:02:03"), 3723);
  assert.equal(parseEtime("12-03:04:05"), 1047845);
  assert.equal(parseEtime("-"), null);
});

test("parsePs keeps spaces in commands and tolerates missing fields", () => {
  const processes = parsePs(`${fixture("ps.txt")} 42 - -\n`);
  assert.deepEqual(processes.get(2210), {
    command: "node /Users/dev/web app/node_modules/.bin/vite --port 5173",
    uptimeSeconds: 3723,
    memoryBytes: 188743680,
  });
  assert.deepEqual(processes.get(42), {
    command: null,
    uptimeSeconds: null,
    memoryBytes: null,
  });
});

test("collectDarwin joins sockets, ps and cwd, keeping partial rows", async () => {
  const { run, calls } = fakeRunner((file, args) => {
    if (file === "ps") return result(fixture("ps.txt"));
    // lsof exits 1 when any requested pid has gone, but still prints the rest.
    if (args.includes("cwd")) return result(fixture("lsof-cwd.txt"), 1);
    return result(fixture("lsof-listen.txt"));
  });
  const listeners = await collectDarwin((port) => port < 9000, run);
  assert.deepEqual(listeners, [
    {
      port: 5173,
      address: "*",
      pid: 2210,
      name: "node",
      command: "node /Users/dev/web app/node_modules/.bin/vite --port 5173",
      cwd: "/Users/dev/web app",
      uptimeSeconds: 3723,
      memoryBytes: 188743680,
    },
    {
      port: 7000,
      address: "127.0.0.1",
      pid: 2999,
      name: null,
      command: null,
      cwd: null,
      uptimeSeconds: null,
      memoryBytes: null,
    },
  ]);
  assert.ok(calls.some((call) => call.at(-1) === "2210,2999"));
});

test("collectDarwin separates an empty result from a failure", async () => {
  const empty = fakeRunner(() => result("", 1));
  assert.deepEqual(await collectDarwin(() => true, empty.run), []);

  const failed = fakeRunner(() => ({
    ...result("", 1),
    stderr: "lsof: unacceptable port specification",
  }));
  await assert.rejects(
    collectDarwin(() => true, failed.run),
    /lsof failed: lsof: unacceptable/,
  );
});

test("readLsofListeners rejects the partial output of a timed out lsof", () => {
  const partial = {
    ...result(fixture("lsof-listen.txt"), null),
    timedOut: true,
  };
  assert.throws(() => readLsofListeners(partial), /did not finish within 3/);
});
