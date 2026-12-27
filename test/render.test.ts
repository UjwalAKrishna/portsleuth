import assert from "node:assert/strict";
import { test } from "node:test";
import { displayWidth } from "../src/format.ts";
import {
  renderDetail,
  renderJson,
  renderScreen,
  renderTable,
  type ScreenView,
} from "../src/render.ts";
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

const view: ScreenView = {
  listeners: rows,
  selected: 0,
  range: { from: 3000, to: 9999 },
  loaded: true,
  detail: false,
  status: "ready",
  prompt: null,
};

test("renderDetail wraps long values instead of cutting them", () => {
  const command = `node ${"x".repeat(100)}`;
  const lines = renderDetail(listener({ command }), {
    width: 50,
    color: false,
  });
  assert.ok(lines.every((line) => displayWidth(line) <= 50));
  assert.ok(lines.some((line) => /^Branch +feat\/webhooks$/.test(line)));
  const start = lines.findIndex((line) => line.startsWith("Command"));
  const text = lines.slice(start).map((line) => line.slice(12));
  assert.equal(text.join(""), command);
});

test("renderScreen fills exactly the terminal at any size", () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    listener({ port: 3000 + i }),
  );
  for (const detail of [false, true]) {
    for (let height = 1; height <= 40; height++) {
      for (const width of [2, 20, 79, 200]) {
        const lines = renderScreen(
          { ...view, listeners: many, selected: 39, detail },
          { width, height, color: false },
        );
        assert.equal(lines.length, height);
        for (const line of lines) assert.ok(displayWidth(line) <= width, line);
        if (height >= 5 && width >= 20) {
          assert.ok(lines.some((line) => line.startsWith("> 3039")));
        }
      }
    }
  }
});

test("renderScreen shows the prompt instead of the status", () => {
  const size = { width: 100, height: 10, color: false };
  assert.equal(renderScreen(view, size).at(-2), "ready");
  const asking = renderScreen({ ...view, prompt: "Stop it? y/n" }, size);
  assert.equal(asking.at(-2), "Stop it? y/n");
});

test("renderScreen explains an empty list", () => {
  const lines = renderScreen(
    { ...view, listeners: [] },
    { width: 80, height: 10, color: false },
  );
  assert.ok(lines.includes("Nothing is listening on ports 3000-9999."));
});

test("renderJson wraps the listeners in a versioned report", () => {
  assert.deepEqual(JSON.parse(renderJson(rows, "linux")), {
    version: 1,
    platform: "linux",
    listeners: rows,
  });
});
