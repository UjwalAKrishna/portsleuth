import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import {
  confirmPrompt,
  decodeKeys,
  INITIAL_STATE,
  reduce,
  runTui,
  type TuiIo,
  type TuiState,
} from "../src/tui.ts";
import type { Listener } from "../src/types.ts";
import { listener } from "./helpers.ts";

const api = listener({ port: 3000, pid: 1 });
const web = listener({ port: 5173, pid: 2, name: "node" });
const db = listener({ port: 5432, pid: 3, docker: "db" });

function load(rows: Listener[], state: TuiState = INITIAL_STATE): TuiState {
  return reduce(state, { type: "refreshed", listeners: rows }).state;
}

function press(state: TuiState, ...keys: string[]) {
  let step = { state, effects: [] } as ReturnType<typeof reduce>;
  for (const key of keys) step = reduce(step.state, { type: "key", key });
  return step;
}

test("selection moves and clamps at both ends", () => {
  const state = load([api, web, db]);
  assert.equal(press(state, "up").state.selected, 0);
  assert.equal(press(state, "down").state.selected, 1);
  assert.equal(press(state, "down", "down", "down").state.selected, 2);
  assert.equal(press(load([]), "down").state.selected, 0);
});

test("selection follows its port across refreshes", () => {
  const onWeb = press(load([api, web, db]), "down").state;
  assert.equal(load([web, db], onWeb).selected, 0);
  const restarted = listener({ port: 5173, pid: 77 });
  assert.equal(load([api, db, restarted], onWeb).selected, 2);
  assert.equal(load([api], onWeb).selected, 0);
  assert.equal(load([], onWeb).selected, 0);
});

for (const [key, force] of [
  ["k", false],
  ["K", true],
] as const) {
  test(`${key} asks before killing`, () => {
    const asked = press(load([api, web]), "down", key);
    assert.deepEqual(asked.effects, []);
    assert.match(confirmPrompt(asked.state) ?? "", /node \(pid 2\).*y\/n$/);

    const yes = press(asked.state, "y");
    assert.deepEqual(yes.effects, [{ type: "kill", target: web, force }]);
    assert.equal(yes.state.confirm, null);

    for (const other of ["n", "escape", "down", "q"]) {
      const no = press(asked.state, other);
      assert.deepEqual(no.effects, []);
      assert.equal(no.state.confirm, null);
      assert.equal(no.state.selected, 1);
    }
  });
}

test("the confirmation keeps its target and is dropped when it exits", () => {
  const asked = press(load([api, web]), "down", "k").state;
  assert.equal(load([web], asked).confirm?.target, web);
  const gone = load([api], asked);
  assert.equal(gone.confirm, null);
  assert.match(gone.status, /already exited/);
});

test("enter toggles details, r copies, q and ctrl-c quit", () => {
  const state = load([api]);
  assert.equal(press(state, "enter").state.detail, true);
  assert.equal(press(state, "enter", "enter").state.detail, false);
  assert.deepEqual(press(state, "r").effects, [{ type: "copy", target: api }]);
  assert.deepEqual(press(state, "q").effects, [{ type: "quit" }]);
  assert.deepEqual(press(state, "k", "ctrl-c").effects, [{ type: "quit" }]);
});

test("action keys do nothing on an empty list", () => {
  const state = load([]);
  for (const key of ["k", "K", "r", "x"]) {
    assert.deepEqual(press(state, key), { state, effects: [] });
  }
});

test("decodeKeys names arrows and keeps unknown sequences whole", () => {
  assert.deepEqual(decodeKeys("\x1b[A\x1bOBkK\r\x03\x1b[3~\x1b"), [
    ...["up", "down", "k", "K", "enter", "ctrl-c", "\x1b[3~", "escape"],
  ]);
});

/** Runs the real loop against in-memory streams. */
function terminal(overrides: Partial<TuiIo> = {}) {
  let output = "";
  const rawModes: boolean[] = [];
  const stdin = Object.assign(new PassThrough(), {
    setRawMode(mode: boolean) {
      rawModes.push(mode);
      return stdin;
    },
  }) as unknown as PassThrough & NodeJS.ReadStream;
  const stdout = Object.assign(new PassThrough(), {
    columns: 100,
    rows: 24,
  }) as unknown as PassThrough & NodeJS.WriteStream;
  stdout.on("data", (chunk) => {
    output += chunk;
  });
  const listenersBefore = process.listenerCount("exit");
  const exit = runTui(
    { range: { from: 3000, to: 9999 }, color: false },
    {
      stdin,
      stdout,
      collect: async () => [api, web],
      stop: async ({ port, pid }) => ({
        ...{ port, pid, signal: "SIGTERM", ok: true, message: "stopped it" },
      }),
      copy: async () => false,
      refreshMs: 60_000,
      ...overrides,
    },
  );
  const settle = async () => {
    for (let i = 0; i < 5; i++) await tick();
  };
  return {
    stdin,
    stdout,
    exit,
    settle,
    output: () => output,
    clear: () => {
      output = "";
    },
    assertRestored() {
      assert.deepEqual(rawModes, [true, false]);
      assert.ok(output.endsWith("\x1b[?25h\x1b[?1049l"));
      assert.equal(process.listenerCount("exit"), listenersBefore);
    },
  };
}

test("the loop draws, kills after y, and restores the terminal on q", async () => {
  const killed: [number, boolean][] = [];
  const term = terminal({
    stop: async ({ port, pid }, force) => {
      killed.push([port, force]);
      return { port, pid, signal: "SIGKILL", ok: true, message: "stopped it" };
    },
  });
  await term.settle();
  assert.ok(term.output().startsWith("\x1b[?1049h\x1b[?25l"));
  assert.match(term.output(), /> 3000/);

  term.stdin.write("\x1b[B");
  await term.settle();
  term.stdin.write("K");
  await term.settle();
  assert.match(term.output(), /Force kill node \(pid 2\) on port 5173\? y\/n/);
  assert.deepEqual(killed, []);
  term.stdin.write("y");
  await term.settle();
  assert.deepEqual(killed, [[5173, true]]);
  assert.match(term.output(), /stopped it/);

  term.stdin.write("q");
  await term.settle();
  assert.equal(await term.exit, 0);
  term.assertRestored();
});

test("the loop redraws on resize and shows the command without a clipboard", async () => {
  const term = terminal();
  await term.settle();
  term.stdin.write("r");
  await term.settle();
  assert.match(term.output(), /Restart with: cd .*billing-api.* && uvicorn/);
  term.clear();
  term.stdout.columns = 30;
  term.stdout.emit("resize");
  await term.settle();
  assert.match(term.output(), /> 3000/);
  term.stdin.write("\x03");
  await term.exit;
  await term.settle();
  term.assertRestored();
});

test("collection errors reach the status line and the loop keeps running", async () => {
  const term = terminal({
    collect: async () => {
      throw new Error("lsof was not found");
    },
  });
  await term.settle();
  assert.match(term.output(), /lsof was not found/);
  term.stdin.write("q");
  assert.equal(await term.exit, 0);
});

test("a signal restores the terminal and sets the exit code", async () => {
  const term = terminal();
  await term.settle();
  process.emit("SIGHUP", "SIGHUP");
  assert.equal(await term.exit, 129);
  await term.settle();
  term.assertRestored();
});

test("an unexpected error restores the terminal and is reported", async () => {
  const term = terminal();
  await term.settle();
  const others = process.listeners("uncaughtException");
  const onError = others.at(-1) as (error: Error) => void;
  onError(new Error("boom"));
  await assert.rejects(term.exit, /boom/);
  await term.settle();
  term.assertRestored();
});
