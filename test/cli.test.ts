import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

function runCli(
  args: string[],
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], (error, stdout, stderr) => {
      const code = typeof error?.code === "number" ? error.code : 0;
      resolve({ code, stdout, stderr });
    });
  });
}

async function listenHere(t: TestContext): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return address.port;
}

test("list --all --json reports a real listener with its pid", async (t) => {
  const port = await listenHere(t);
  const { code, stdout, stderr } = await runCli(["--all", "--json"]);
  assert.equal(code, 0, stderr);
  const report = JSON.parse(stdout);
  assert.equal(report.version, 1);
  assert.equal(report.platform, process.platform);
  const row = report.listeners.find(
    (candidate: { port: number }) => candidate.port === port,
  );
  assert.equal(row?.pid, process.pid);
  assert.match(row.name, /^node/);
  assert.equal(row.address, "127.0.0.1");
  assert.ok(row.memoryBytes > 0);
  assert.ok(row.uptimeSeconds >= 0);
  assert.match(row.command, /node/);
});

test("list prints a plain table when piped", async (t) => {
  const port = await listenHere(t);
  const { code, stdout } = await runCli(["list", "--range", `${port}-${port}`]);
  assert.equal(code, 0);
  const [header, row] = stdout.split("\n");
  assert.match(header ?? "", /^PORT +PID +PROCESS +REPO@BRANCH/);
  assert.match(row ?? "", new RegExp(`^${port} +${process.pid} `));
});

for (const flags of [[], ["--force"]]) {
  test(`kill ${flags.join(" ")} stops a spawned server`, async (t) => {
    const script =
      "const s=require('net').createServer().listen(0,'127.0.0.1',()=>console.log(s.address().port))";
    const child = spawn(process.execPath, ["-e", script], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => child.kill("SIGKILL"));
    const exited = once(child, "exit");
    const [output] = await once(child.stdout, "data");
    const port = Number(String(output));

    const { code, stdout, stderr } = await runCli([
      ...["kill", String(port), "--json"],
      ...flags,
    ]);
    assert.equal(code, 0, stderr);
    const { signal, ...result } = JSON.parse(stdout);
    assert.deepEqual(result, { port, pid: child.pid, ok: true });
    // Windows has no graceful stop for console processes.
    const forced = flags.length > 0 || process.platform === "win32";
    assert.equal(signal, forced ? "SIGKILL" : "SIGTERM");
    await exited;
  });
}

test("kill exits 1 when nothing listens on the port", async () => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  server.close();
  await once(server, "close");
  const { code, stderr } = await runCli(["kill", String(address.port)]);
  assert.equal(code, 1);
  assert.match(stderr, /nothing is listening/);
});

test("help, version and usage errors", async () => {
  const help = await runCli(["--help"]);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /Usage:/);
  assert.match((await runCli(["-v"])).stdout, /^\d+\.\d+\.\d+\n$/);
  const usage = await runCli(["nope"]);
  assert.equal(usage.code, 2);
  assert.equal(usage.stdout, "");
  assert.match(usage.stderr, /unknown command/);
});
