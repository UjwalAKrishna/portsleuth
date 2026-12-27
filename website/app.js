// render.js and format.js are the product's compiled renderer, copied by scripts/demo/capture.mjs.
import { renderScreen } from './render.js?v=2';
import { createPlayer, parseAnsi, renderLine } from './terminal-player.js?v=2';

const RANGE = { from: 3000, to: 9999 };
const SCREEN = { width: 112, height: 23, color: true };
const COPIED_MS = 2000;
const KEYS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  Enter: 'enter',
  Escape: 'escape',
  k: 'k',
  K: 'K',
  r: 'r',
  y: 'y',
  Y: 'y',
  n: 'n',
};

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

function setUpCopyButtons() {
  for (const button of document.querySelectorAll('[data-copy]')) {
    const source = document.getElementById(button.dataset.copy);
    let timer;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(source.textContent);
        button.textContent = 'Copied';
      } catch {
        // Clipboard access was refused: select the text so it can be copied by hand.
        getSelection().selectAllChildren(source);
        button.textContent = 'Selected';
      }
      clearTimeout(timer);
      timer = setTimeout(() => (button.textContent = 'Copy'), COPIED_MS);
    });
  }
}

async function setUpReplay() {
  const host = document.getElementById('replay');
  try {
    createPlayer(host, { data: await loadJson('demo-data.json?v=2'), autoplay: true });
  } catch (error) {
    console.error(error);
    host.textContent = 'The replay could not be loaded. The video above shows the same scenes.';
  }
}

const describe = ({ name, pid, port }) => `${name} (pid ${pid}) on port ${port}`;

/** A stand-in for the interactive list: real renderer, sample listeners, no processes. */
async function setUpSimulator() {
  const sample = await loadJson('listeners.json?v=2');
  const root = document.getElementById('sim');
  const viewport = document.getElementById('sim-viewport');
  const screen = document.getElementById('sim-screen');
  const announcer = document.getElementById('sim-status');
  let state;

  const reset = () => {
    state = { listeners: sample, selected: 0, detail: false, status: '', confirm: null };
  };

  function prompt() {
    if (!state.confirm) return null;
    const { target, force } = state.confirm;
    const container = target.docker ? `, container ${target.docker}` : '';
    return `${force ? 'Force kill' : 'Stop'} ${describe(target)}${container}? y/n`;
  }

  function draw() {
    const view = { ...state, range: RANGE, loaded: true, prompt: prompt() };
    const lines = parseAnsi(renderScreen(view, SCREEN).join('\n')).map((segments) => {
      const line = document.createElement('div');
      line.className = 'tp-line tp-tight';
      line.append(renderLine(segments));
      return line;
    });
    screen.replaceChildren(...lines);
    const current = state.listeners[state.selected];
    announcer.textContent =
      prompt() ?? (state.status || (current ? `Selected ${describe(current)}` : 'No listeners'));
  }

  function stop({ target, force }) {
    if (target.docker && !force) {
      state.status = `port ${target.port} is published by container ${target.docker}; stop it with: docker stop ${target.docker}`;
      return;
    }
    state.listeners = state.listeners.filter((row) => row !== target);
    state.selected = Math.max(0, Math.min(state.selected, state.listeners.length - 1));
    state.status = `${force ? 'force stopped' : 'stopped'} ${describe(target)}`;
  }

  function press(key) {
    const target = state.listeners[state.selected];
    if (key === 'reset') {
      reset();
    } else if (state.confirm) {
      if (key === 'y') stop(state.confirm);
      else state.status = 'Cancelled';
      state.confirm = null;
    } else if (key === 'up') {
      state.selected = Math.max(0, state.selected - 1);
    } else if (key === 'down') {
      state.selected = Math.max(0, Math.min(state.listeners.length - 1, state.selected + 1));
    } else if (key === 'enter') {
      state.detail = !state.detail;
    } else if (target && (key === 'k' || key === 'K')) {
      state.confirm = { target, force: key === 'K' };
    } else if (target && key === 'r') {
      state.status = `In a terminal this copies: cd ${target.cwd} && ${target.command}`;
    }
    draw();
  }

  viewport.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = KEYS[event.key];
    // Escape only cancels a confirmation; otherwise the browser keeps it.
    if (!key || (key === 'escape' && !state.confirm)) return;
    event.preventDefault();
    press(key);
  });
  document.getElementById('sim-controls').addEventListener('click', (event) => {
    const key = event.target.closest('[data-key]')?.dataset.key;
    if (key) press(key);
  });

  reset();
  draw();
  root.hidden = false;
}

setUpCopyButtons();
setUpReplay();
setUpSimulator().catch((error) => console.error(error));
