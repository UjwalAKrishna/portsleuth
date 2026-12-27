import assert from "node:assert/strict";
import { test } from "node:test";
import type { Runner } from "../src/exec.ts";
import {
  collectWin32,
  inferCwd,
  type PathKind,
  POWERSHELL_TIMEOUT_MS,
  parsePowerShell,
} from "../src/platform/win32.ts";
import { fakeRunner, fixture, result } from "./helpers.ts";

const NOW = 1767312000000;

const kinds: Record<string, "file" | "directory"> = {
  "C:\\Program Files\\nodejs\\node.exe": "file",
  "C:\\work\\web app\\node_modules\\vite\\bin\\vite.js": "file",
  "C:\\work\\web app\\package.json": "file",
  "C:\\npm\\node_modules\\serve\\main.js": "file",
  "C:\\work\\api\\server.py": "file",
  "C:\\work\\api": "directory",
};
const kindOf: PathKind = (path) => kinds[path] ?? null;

test("parsePowerShell reads an array of rows", () => {
  const rows = parsePowerShell(fixture("powershell-array.json"), NOW, kindOf);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], {
    port: 5173,
    address: "::1",
    pid: 9120,
    name: "node.exe",
    command:
      '"C:\\Program Files\\nodejs\\node.exe" "C:\\work\\web app\\node_modules\\vite\\bin\\vite.js" --port 5173',
    cwd: "C:\\work\\web app",
    uptimeSeconds: 3600,
    memoryBytes: 104857600,
  });
  assert.equal(rows[0]?.command, null);
  assert.equal(rows[2]?.uptimeSeconds, null);
});

test("parsePowerShell accepts a single object, empty output and a BOM", () => {
  const single = fixture("powershell-single.json");
  assert.equal(parsePowerShell(`\ufeff${single}`, NOW, kindOf)[0]?.port, 8000);
  assert.deepEqual(parsePowerShell("\r\n", NOW, kindOf), []);
  assert.deepEqual(parsePowerShell("[]", NOW, kindOf), []);
  assert.deepEqual(parsePowerShell("null", NOW, kindOf), []);
});

test("parsePowerShell trims the command and keeps its inner spacing", () => {
  const row = { port: 3000, command: " node  src/index.ts  " };
  const [listener] = parsePowerShell(JSON.stringify(row), NOW, kindOf);
  assert.equal(listener?.command, "node  src/index.ts");
});

test("inferCwd uses script and directory arguments but not the executable", () => {
  assert.equal(
    inferCwd("python C:/work/api/server.py", kindOf),
    "C:\\work\\api",
  );
  assert.equal(inferCwd('serve "C:\\work\\api"', kindOf), "C:\\work\\api");
  assert.equal(
    inferCwd('"C:\\Program Files\\nodejs\\node.exe" server.js', kindOf),
    null,
  );
  assert.equal(inferCwd("node C:\\gone\\server.js", kindOf), null);
});

test("inferCwd ignores globally installed tools", () => {
  assert.equal(
    inferCwd("node C:\\npm\\node_modules\\serve\\main.js", kindOf),
    null,
  );
});

test("collectWin32 filters ports and retries once after a timeout", async () => {
  let attempts = 0;
  const { run } = fakeRunner(() => {
    attempts++;
    return attempts === 1
      ? { ...result("", null), timedOut: true }
      : result(fixture("powershell-array.json"));
  });
  const rows = await collectWin32((port) => port > 3000, run);
  assert.deepEqual(
    rows.map((row) => row.port),
    [5173],
  );
  assert.equal(attempts, 2);
});

test("collectWin32 gives PowerShell 10 seconds and reports a timeout", async () => {
  const limits: number[] = [];
  const hung: Runner = async (_file, _args, timeoutMs) => {
    limits.push(timeoutMs);
    return { ...result("", null), timedOut: true, timeoutMs };
  };
  await assert.rejects(
    collectWin32(() => true, hung),
    {
      name: "CollectError",
      message:
        "could not list ports: PowerShell did not finish within 10 seconds",
    },
  );
  assert.deepEqual(limits, [POWERSHELL_TIMEOUT_MS, POWERSHELL_TIMEOUT_MS]);
});

test("collectWin32 reports failures and invalid JSON", async () => {
  const failed = fakeRunner(() => ({ ...result("", 1), stderr: "denied" }));
  await assert.rejects(
    collectWin32(() => true, failed.run),
    /PowerShell failed: denied/,
  );
  const garbled = fakeRunner(() => result("not json"));
  await assert.rejects(
    collectWin32(() => true, garbled.run),
    /not valid JSON/,
  );
});
