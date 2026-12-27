import assert from "node:assert/strict";
import { test } from "node:test";
import { displayWidth } from "../src/format.ts";
import { renderTable } from "../src/render.ts";
import { listener } from "./helpers.ts";

const rows = [
  listener(),
  listener({
    port: 5432,
    pid: null,
    name: null,
    command: null,
    repo: null,
    branch: null,
    docker: "billing-db",
    uptimeSeconds: null,
    memoryBytes: null,
  }),
];

test("renderTable aligns columns and shows - for unknown fields", () => {
  assert.deepEqual(renderTable(rows, { width: 120, color: false }), [
    "PORT  PID   PROCESS  REPO@BRANCH                DOCKER      UPTIME  MEM    COMMAND",
    "8000  4312  python   billing-api@feat/webhooks  -           1d 0h   70 MB  uvicorn app.main:app --reload",
    "5432  -     -        -                          billing-db  -       -      -",
  ]);
});

test("renderTable never exceeds the width", () => {
  const long = listener({
    name: "a-very-long-process-name-indeed",
    command: "node ".repeat(100),
    docker: "日本語のコンテナ名がとても長い場合",
  });
  for (let width = 1; width <= 200; width++) {
    for (const line of renderTable([...rows, long], { width, color: false })) {
      assert.ok(displayWidth(line) <= width, `width ${width}: ${line}`);
    }
  }
});

test("renderTable squeezes names before dropping the command", () => {
  const [, row = ""] = renderTable([listener({ docker: "web" })], {
    width: 80,
    color: false,
  });
  assert.match(row, /…/);
  assert.match(row, /uvicorn app\.mai…$/);
});

test("renderTable strips escape sequences and colours only when asked", () => {
  const evil = listener({ command: "x\x1b[2J" });
  const plain = renderTable([evil], { width: 120, color: false }).join("\n");
  assert.ok(!plain.includes("\x1b"));
  const colored = renderTable([evil], { width: 120, color: true });
  assert.ok(colored[1]?.startsWith("\x1b[36m8000"));
  assert.ok(!colored.join("").includes("\x1b[2J"));
});
