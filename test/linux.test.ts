import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  collectLinux,
  parseCmdline,
  parseRss,
  parseSs,
  parseUptime,
  processName,
} from "../src/platform/linux.ts";
import { fakeRunner, fixture, missing, result } from "./helpers.ts";

const procRoot = fileURLToPath(new URL("./fixtures/proc", import.meta.url));

test("parseSs reads owners, IPv6 addresses and unowned sockets", () => {
  assert.deepEqual(parseSs(fixture("ss-ltnpH.txt")), [
    { port: 3000, address: "*", pid: 21873, name: "node" },
    { port: 4322, address: "*", pid: 2328, name: "MainThread" },
    { port: 53, address: "127.0.0.53%lo", pid: null, name: null },
    { port: 8000, address: "127.0.0.1", pid: 4312, name: "uvicorn" },
    { port: 8080, address: "0.0.0.0", pid: 902, name: "nginx" },
    { port: 8080, address: "0.0.0.0", pid: 901, name: "nginx" },
    { port: 8080, address: "::", pid: 902, name: "nginx" },
    { port: 8080, address: "::", pid: 901, name: "nginx" },
    { port: 5432, address: "0.0.0.0", pid: null, name: null },
    { port: 6010, address: "::1", pid: 7001, name: "Web Content (x)" },
  ]);
});

test("parseSs tolerates single-space columns and blank lines", () => {
  assert.deepEqual(
    parseSs('\nLISTEN 0 5 [::1]:631 [::]:* users:(("cupsd",pid=8,fd=1))\n'),
    [{ port: 631, address: "::1", pid: 8, name: "cupsd" }],
  );
});

test("processName replaces Node's thread names with the executable", () => {
  const exe = "/opt/node/24.24.0/bin/node";
  assert.equal(processName("MainThread", exe), "node");
  assert.equal(processName("node-MainThread", `${exe} (deleted)`), "node");
  assert.equal(processName("uvicorn", "/usr/bin/python3.12"), "uvicorn");
  assert.equal(processName("MainThread", null), "MainThread");
  assert.equal(processName(null, exe), null);
});

test("parseCmdline quotes only arguments that need it", () => {
  assert.equal(
    parseCmdline("node\0server.js\0--name\0it's here\0"),
    "node server.js --name 'it'\\''s here'",
  );
  assert.equal(
    parseCmdline("nginx: master process nginx\0\0"),
    "nginx: master process nginx",
  );
  assert.equal(parseCmdline(""), null);
});

test("parseUptime survives parentheses in the process name", () => {
  const stat = fixture("proc/4312/stat");
  assert.equal(parseUptime(stat, "93842.17 180233.90"), 86400);
  assert.equal(parseUptime("garbage", "93842.17"), null);
});

test("parseRss returns null when the field is missing", () => {
  assert.equal(parseRss("Name:\tuvicorn\nVmRSS:\t   100 kB\n"), 102400);
  assert.equal(parseRss("Name:\tkthreadd\n"), null);
});

test("collectLinux joins ss with /proc and leaves unreadable fields null", async () => {
  const { run } = fakeRunner(() => result(fixture("ss-ltnpH.txt")));
  const listeners = await collectLinux(
    (port) => port === 8000 || port === 3000,
    run,
    procRoot,
  );
  assert.deepEqual(listeners, [
    {
      port: 3000,
      address: "*",
      pid: 21873,
      name: "node",
      command: null,
      cwd: null,
      uptimeSeconds: null,
      memoryBytes: null,
    },
    {
      port: 8000,
      address: "127.0.0.1",
      pid: 4312,
      name: "uvicorn",
      command: "python3 '/srv/billing api/main.py' --reload",
      cwd: null,
      uptimeSeconds: 86400,
      memoryBytes: 73400320,
    },
  ]);
});

test("collectLinux falls back to lsof when ss is missing", async () => {
  const { run, calls } = fakeRunner((file) =>
    file === "ss" ? missing : result(fixture("lsof-listen.txt")),
  );
  const listeners = await collectLinux((port) => port === 5173, run, procRoot);
  assert.deepEqual(
    calls.map(([file]) => file),
    ["ss", "lsof"],
  );
  assert.equal(listeners[0]?.pid, 2210);
});

test("collectLinux explains when neither tool is available", async () => {
  const { run } = fakeRunner(() => missing);
  await assert.rejects(
    collectLinux(() => true, run, procRoot),
    /ss was not found and lsof was not found/,
  );
});
