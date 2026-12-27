import { constants } from "node:os";
import { copyToClipboard, restartCommand } from "./clipboard.ts";
import { collect, type PortRange } from "./collect.ts";
import { type KillResult, stopListener } from "./kill.ts";
import { renderScreen } from "./render.ts";
import type { Listener } from "./types.ts";

const REFRESH_MS = 2000;
const ENTER_SCREEN = "\x1b[?1049h\x1b[?25l";
const LEAVE_SCREEN = "\x1b[?25h\x1b[?1049l";
const EXIT_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const;

export interface TuiState {
  listeners: Listener[];
  selected: number;
  loaded: boolean;
  detail: boolean;
  status: string;
  confirm: { target: Listener; force: boolean } | null;
}

export type TuiEvent =
  | { type: "key"; key: string }
  | { type: "refreshed"; listeners: Listener[] }
  | { type: "status"; text: string };

export type TuiEffect =
  | { type: "kill"; target: Listener; force: boolean }
  | { type: "copy"; target: Listener }
  | { type: "quit" };

export interface Step {
  state: TuiState;
  effects: TuiEffect[];
}

export const INITIAL_STATE: TuiState = {
  listeners: [],
  selected: 0,
  loaded: false,
  detail: false,
  status: "",
  confirm: null,
};

function describe({ name, pid, port }: Listener): string {
  return `${name ?? "process"} (pid ${pid ?? "-"}) on port ${port}`;
}

/** Question shown while a kill waits for confirmation. */
export function confirmPrompt(state: TuiState): string | null {
  if (!state.confirm) return null;
  const { target, force } = state.confirm;
  const verb = force ? "Force kill" : "Stop";
  const container = target.docker ? `, container ${target.docker}` : "";
  return `${verb} ${describe(target)}${container}? y/n`;
}

function sameOwner(a: Listener, b: Listener): boolean {
  return a.port === b.port && a.pid === b.pid;
}

function refreshed(state: TuiState, listeners: Listener[]): TuiState {
  const current = state.listeners[state.selected];
  let selected = -1;
  if (current) {
    selected = listeners.findIndex((row) => sameOwner(row, current));
    // A restarted server keeps its port but gets a new pid.
    if (selected < 0) {
      selected = listeners.findIndex((row) => row.port === current.port);
    }
  }
  if (selected < 0) {
    selected = Math.max(0, Math.min(state.selected, listeners.length - 1));
  }
  const next = { ...state, listeners, selected, loaded: true };
  const target = state.confirm?.target;
  if (target && !listeners.some((row) => sameOwner(row, target))) {
    next.confirm = null;
    next.status = `${describe(target)} has already exited`;
  }
  return next;
}

function pressed(state: TuiState, key: string): Step {
  if (key === "ctrl-c") return { state, effects: [{ type: "quit" }] };

  if (state.confirm) {
    const { target, force } = state.confirm;
    if (key === "y" || key === "Y") {
      const status = `Stopping ${describe(target)}...`;
      return {
        state: { ...state, confirm: null, status },
        effects: [{ type: "kill", target, force }],
      };
    }
    // Any other key is a safe "no".
    return {
      state: { ...state, confirm: null, status: "Cancelled" },
      effects: [],
    };
  }

  const target = state.listeners[state.selected];
  const last = Math.max(0, state.listeners.length - 1);
  switch (key) {
    case "q":
      return { state, effects: [{ type: "quit" }] };
    case "up":
      return {
        state: { ...state, selected: Math.max(0, state.selected - 1) },
        effects: [],
      };
    case "down":
      return {
        state: { ...state, selected: Math.min(last, state.selected + 1) },
        effects: [],
      };
    case "enter":
      return { state: { ...state, detail: !state.detail }, effects: [] };
    case "k":
    case "K":
      if (!target) break;
      return {
        state: { ...state, confirm: { target, force: key === "K" } },
        effects: [],
      };
    case "r":
      if (!target) break;
      return { state, effects: [{ type: "copy", target }] };
  }
  return { state, effects: [] };
}

/** Pure state transition for a key press, a refresh or an action result. */
export function reduce(state: TuiState, event: TuiEvent): Step {
  switch (event.type) {
    case "key":
      return pressed(state, event.key);
    case "refreshed":
      return { state: refreshed(state, event.listeners), effects: [] };
    case "status":
      return { state: { ...state, status: event.text }, effects: [] };
  }
}

const NAMED_KEYS: Record<string, string> = {
  "\x03": "ctrl-c",
  "\r": "enter",
  "\n": "enter",
  "\x1b": "escape",
  "\x1b[A": "up",
  "\x1bOA": "up",
  "\x1b[B": "down",
  "\x1bOB": "down",
};

/** Splits raw terminal input into key names; other sequences are kept whole. */
export function decodeKeys(input: string): string[] {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: terminal keys start with ESC
  const keys = input.match(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1bO.|./gsu) ?? [];
  return keys.map((key) => NAMED_KEYS[key] ?? key);
}

export interface TuiOptions {
  range: PortRange | null;
  color: boolean;
}

type Input = Pick<
  NodeJS.ReadStream,
  "setRawMode" | "setEncoding" | "resume" | "pause" | "on" | "off"
>;
type Output = Pick<
  NodeJS.WriteStream,
  "columns" | "rows" | "write" | "on" | "off"
>;

/** Everything the loop touches outside itself, replaceable in tests. */
export interface TuiIo {
  stdin: Input;
  stdout: Output;
  collect: (range: PortRange | null) => Promise<Listener[]>;
  stop: (target: Listener, force: boolean) => Promise<KillResult>;
  copy: (text: string) => Promise<boolean>;
  refreshMs: number;
}

const systemIo = (): TuiIo => ({
  stdin: process.stdin,
  stdout: process.stdout,
  collect,
  stop: stopListener,
  copy: copyToClipboard,
  refreshMs: REFRESH_MS,
});

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs the interactive view until the user quits or a signal arrives, and
 * resolves with the exit code. The terminal is restored before it settles.
 */
export async function runTui(
  { range, color }: TuiOptions,
  io: TuiIo = systemIo(),
): Promise<number> {
  const { stdin, stdout } = io;
  const done = Promise.withResolvers<number>();
  let state = INITIAL_STATE;
  let active = true;
  let lastFrame = "";
  let timer: NodeJS.Timeout | undefined;
  let refreshing = false;
  let refreshAgain = false;
  let pendingKill: Promise<void> = Promise.resolve();

  const draw = () => {
    if (!active) return;
    const lines = renderScreen(
      { ...state, range, prompt: confirmPrompt(state) },
      {
        // Writing the last column makes some terminals wrap early.
        width: Math.max(1, (stdout.columns || 80) - 1),
        height: Math.max(1, stdout.rows || 24),
        color,
      },
    );
    const frame = `\x1b[H${lines.map((line) => `${line}\x1b[K`).join("\r\n")}\x1b[J`;
    if (frame === lastFrame) return;
    lastFrame = frame;
    stdout.write(frame);
  };

  const refresh = async () => {
    if (refreshing) {
      refreshAgain = true;
      return;
    }
    refreshing = true;
    clearTimeout(timer);
    try {
      const listeners = await io.collect(range);
      dispatch({ type: "refreshed", listeners });
    } catch (error) {
      dispatch({ type: "status", text: errorText(error) });
    }
    refreshing = false;
    if (!active) return;
    const wait = refreshAgain ? 0 : io.refreshMs;
    refreshAgain = false;
    timer = setTimeout(refresh, wait);
  };

  const kill = async (target: Listener, force: boolean) => {
    let text: string;
    try {
      text = (await io.stop(target, force)).message;
    } catch (error) {
      text = errorText(error);
    }
    dispatch({ type: "status", text });
    if (active) refresh();
  };

  const copy = async (target: Listener) => {
    const command = restartCommand(target);
    let text = `The command line of ${describe(target)} is not available`;
    if (command !== null) {
      text = (await io.copy(command))
        ? `Copied: ${command}`
        : `No clipboard tool found. Restart with: ${command}`;
    }
    dispatch({ type: "status", text });
  };

  const perform = (effect: TuiEffect) => {
    switch (effect.type) {
      case "quit":
        // Let a confirmed kill finish, with the terminal already restored.
        restore();
        pendingKill.then(() => done.resolve(0));
        break;
      case "kill":
        pendingKill = kill(effect.target, effect.force);
        break;
      case "copy":
        copy(effect.target);
        break;
    }
  };

  const dispatch = (event: TuiEvent) => {
    if (!active) return;
    const step = reduce(state, event);
    state = step.state;
    draw();
    for (const effect of step.effects) perform(effect);
  };

  const onData = (chunk: string) => {
    for (const key of decodeKeys(chunk)) dispatch({ type: "key", key });
  };
  const onEnd = () => perform({ type: "quit" });
  const onSignal = (signal: NodeJS.Signals) => {
    restore();
    done.resolve(128 + (constants.signals[signal] ?? 0));
  };
  const onError = (error: Error) => {
    restore();
    done.reject(error);
  };

  const restore = () => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    stdin.off("data", onData);
    stdin.off("end", onEnd);
    stdout.off("resize", draw);
    for (const signal of EXIT_SIGNALS) process.off(signal, onSignal);
    process.off("uncaughtException", onError);
    process.off("exit", restore);
    try {
      stdin.setRawMode(false);
    } catch {
      // The terminal is already gone, for example after its window closed.
    }
    stdin.pause();
    stdout.write(LEAVE_SCREEN);
  };

  process.on("exit", restore);
  process.on("uncaughtException", onError);
  for (const signal of EXIT_SIGNALS) process.on(signal, onSignal);
  stdout.on("resize", draw);
  stdin.on("data", onData);
  stdin.on("end", onEnd);
  try {
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdout.write(ENTER_SCREEN);
    draw();
    refresh();
    return await done.promise;
  } finally {
    restore();
  }
}
