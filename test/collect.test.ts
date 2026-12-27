import assert from "node:assert/strict";
import { test } from "node:test";
import { dedupe, enrich } from "../src/collect.ts";
import type { RawListener } from "../src/types.ts";

function raw(fields: Partial<RawListener>): RawListener {
  return {
    port: 8000,
    address: "127.0.0.1",
    pid: 1,
    name: "node",
    command: null,
    cwd: null,
    uptimeSeconds: null,
    memoryBytes: null,
    ...fields,
  };
}

test("dedupe merges IPv4 and IPv6 rows and sorts by port", () => {
  const rows = dedupe([
    raw({ port: 9000, pid: 5 }),
    raw({ address: "::" }),
    raw({ address: "0.0.0.0" }),
    raw({ address: "::1", pid: 2 }),
    raw({ address: "127.0.0.1", pid: 2 }),
  ]);
  assert.deepEqual(
    rows.map(({ port, pid, address }) => [port, pid, address]),
    [
      [8000, 1, "0.0.0.0"],
      [8000, 2, "127.0.0.1"],
      [9000, 5, "127.0.0.1"],
    ],
  );
});

test("enrich adds git and container context, looking up each cwd once", () => {
  let lookups = 0;
  const rows = enrich(
    [
      raw({ cwd: "/work/api" }),
      raw({ port: 8001, cwd: "/work/api" }),
      raw({ port: 5432, pid: null, name: null }),
    ],
    new Map([[5432, "billing-db"]]),
    () => {
      lookups++;
      return { repo: "api", branch: "main" };
    },
  );
  assert.equal(lookups, 1);
  assert.equal(rows[1]?.repo, "api");
  assert.equal(rows[0]?.docker, null);
  assert.deepEqual([rows[2]?.docker, rows[2]?.repo], ["billing-db", null]);
});

test("enrich labels only Docker's forwarder when a port is shared", () => {
  const rows = enrich(
    [raw({ name: "node" }), raw({ pid: 2, name: "com.docker.backend.exe" })],
    new Map([[8000, "web"]]),
  );
  assert.deepEqual(
    rows.map((row) => row.docker),
    [null, "web"],
  );
});
