/*
 * Writes website/demo-data.json by replaying listeners.json through the compiled product:
 * key presses go through the real key decoder and reducer, and every screen comes from the
 * real renderer. Nothing on this machine is listed or stopped.
 */
import { copyFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseCommand } from '../../dist/args.js';
import { stopListener } from '../../dist/kill.js';
import { renderJson, renderScreen, renderTable } from '../../dist/render.js';
import { confirmPrompt, decodeKeys, INITIAL_STATE, reduce } from '../../dist/tui.js';
import { writeDemoData } from './capture-helpers.mjs';

const SCREEN = { width: 112, height: 23, color: true };
const CARD_WIDTH = 102;
const DOWN = '\x1b[B';
const ENTER = '\r';

const fixture = JSON.parse(await readFile(new URL('./listeners.json', import.meta.url), 'utf8'));
let running = fixture;

/** The product's collect(), answered from the fixture. */
const collect = async (range) =>
  running.filter(({ port }) => range === null || (port >= range.from && port <= range.to));

const stopDeps = {
  collect,
  send: async (pid) => {
    running = running.filter((row) => row.pid !== pid);
    return { signal: 'SIGTERM', error: null };
  },
  isAlive: (pid) => running.some((row) => row.pid === pid),
  waitMs: 0,
};

const { range } = parseCommand([]);
let state = INITIAL_STATE;

const pause = (ms) => ({ type: 'pause', ms });
const frame = () => ({
  type: 'frame',
  text: renderScreen({ ...state, range, prompt: confirmPrompt(state) }, SCREEN).join('\n'),
});

function dispatch(event) {
  const step = reduce(state, event);
  state = step.state;
  return step.effects;
}

const refresh = async () => dispatch({ type: 'refreshed', listeners: await collect(range) });

/** Sends raw terminal input and returns the resulting screen. */
function press(input) {
  const effects = decodeKeys(input).flatMap((key) => dispatch({ type: 'key', key }));
  return { screen: frame(), effects };
}

function select(port) {
  const target = state.listeners.findIndex((row) => row.port === port);
  const steps = [];
  while (state.selected < target) steps.push(pause(450), press(DOWN).screen);
  return steps;
}

// Scene 1: the list, then down to the forgotten server.
const list = [{ type: 'command', text: 'npx portsleuth' }, frame(), pause(500)];
await refresh();
list.push(frame(), pause(2200), ...select(8080));

// Scene 2: open and close the detail pane.
const detail = [frame(), pause(700), press(ENTER).screen, pause(6000), press(ENTER).screen];

// Scene 3: stop it and wait for the refresh.
const stop = [frame(), pause(700), press('k').screen, pause(2800)];
const confirmed = press('y');
const kill = confirmed.effects.find((effect) => effect.type === 'kill');
if (!kill) throw new Error('Pressing k then y did not ask for a stop.');
stop.push(confirmed.screen, pause(700));
const result = await stopListener(kill.target, kill.force, stopDeps);
if (!result.ok) throw new Error(`The stop failed: ${result.message}`);
dispatch({ type: 'status', text: result.message });
stop.push(frame(), pause(1300));
await refresh();
stop.push(frame());
if (state.listeners.some((row) => row.port === 8080)) throw new Error('Port 8080 is still listed.');

// Scene 4: JSON for one port.
const jsonArgs = ['--json', '--range', '8000-8000'];
const json = renderJson(await collect(parseCommand(jsonArgs).range), 'linux');

const data = {
  product: 'portsleuth',
  tagline: 'See what owns every local port before you kill it.',
  install: 'npx portsleuth',
  url: 'https://portsleuth.pages.dev',
  accent: '#a78bfa',
  note: 'Rendered by portsleuth from sample data',
  timing: { titleMs: 2800, closingMs: 3500 },
  og: {
    command: 'npx portsleuth list',
    text: renderTable(fixture, { width: CARD_WIDTH, color: true }).join('\n'),
  },
  scenes: [
    {
      title: 'List local ports',
      caption: 'Each port is listed with its process, repo and branch, Docker container, uptime and memory.',
      hold: 2500,
      steps: list,
    },
    {
      title: 'Inspect one listener',
      caption: 'Enter shows the full command, directory, repo and branch of a server left running for six days.',
      hold: 1200,
      steps: detail,
    },
    {
      title: 'Stop it',
      caption: 'Press k, confirm with y, and the port is free.',
      hold: 3500,
      steps: stop,
    },
    {
      title: 'Use it in scripts',
      caption: 'Add --json to get the same fields as structured data.',
      hold: 5500,
      steps: [
        { type: 'command', text: `npx portsleuth ${jsonArgs.join(' ')}` },
        { type: 'output', text: json },
      ],
    },
  ],
};

await writeDemoData(fileURLToPath(new URL('../../website/demo-data.json', import.meta.url)), data);

// The website's key simulator draws with the same compiled renderer and sample listeners.
const website = new URL('../../website/', import.meta.url);
for (const source of ['../../dist/render.js', '../../dist/format.js', './listeners.json']) {
  const name = source.slice(source.lastIndexOf('/') + 1);
  await copyFile(new URL(source, import.meta.url), new URL(name, website));
}
