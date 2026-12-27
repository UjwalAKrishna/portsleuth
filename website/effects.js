// Motion and page behaviour. The page is complete without this file.
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const root = document.documentElement;

/** Calls `update` at most once per frame with the latest event. */
function onFrame(target, type, update) {
  let pending = null;
  target.addEventListener(
    type,
    (event) => {
      if (!pending) {
        requestAnimationFrame(() => {
          update(pending);
          pending = null;
        });
      }
      pending = event;
    },
    { passive: true },
  );
}

function setUpScroll() {
  const header = document.querySelector('.site-header');
  const update = () => {
    const range = root.scrollHeight - innerHeight;
    root.style.setProperty('--progress', range > 0 ? String(Math.min(1, scrollY / range)) : '0');
    header.classList.toggle('is-condensed', scrollY > 24);
  };
  onFrame(window, 'scroll', update);
  update();
}

/** Fade and rise for blocks that start below the screen. Anything already visible is left alone. */
function setUpReveal() {
  if (!motion.matches) return;
  const selector =
    '.section-head, .problem-copy, .board, .bento > li, .steps, .steps > li, #sim, .outputs > *, .refs > *, .tabs, .table-scroll.glass, .video-frame, .faq details, .cta';
  const observer = new IntersectionObserver(
    (entries) => {
      let order = 0;
      for (const entry of entries) {
        // Also reveal what was jumped past, for example by following an anchor link.
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
        entry.target.style.setProperty('--delay', `${order++ * 70}ms`);
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -6% 0px' },
  );
  for (const element of document.querySelectorAll(selector)) {
    if (element.getBoundingClientRect().top < innerHeight) continue;
    element.classList.add('reveal');
    observer.observe(element);
  }
  addEventListener('beforeprint', () => {
    for (const element of document.querySelectorAll('.reveal')) element.classList.add('is-in');
  });
}

/** Pointer spotlight on cards, magnetic buttons and the tilt of the hero terminal. */
function setUpPointer() {
  if (!motion.matches || !finePointer.matches) return;

  for (const card of document.querySelectorAll('.bento > li, .steps > li, .code')) {
    card.classList.add('spot');
    onFrame(card, 'pointermove', (event) => {
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${event.clientX - box.left}px`);
      card.style.setProperty('--my', `${event.clientY - box.top}px`);
    });
  }

  for (const button of document.querySelectorAll('.button')) {
    onFrame(button, 'pointermove', (event) => {
      if (!button.matches(':hover')) return;
      const box = button.getBoundingClientRect();
      button.style.setProperty('--dx', `${(event.clientX - box.left - box.width / 2) * 0.12}px`);
      button.style.setProperty('--dy', `${(event.clientY - box.top - box.height / 2) * 0.2}px`);
    });
    button.addEventListener('pointerleave', () => {
      requestAnimationFrame(() => {
        button.style.setProperty('--dx', '0px');
        button.style.setProperty('--dy', '0px');
      });
    });
  }

  const stage = document.querySelector('.stage');
  onFrame(stage, 'pointermove', (event) => {
    const box = stage.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / Math.min(box.height, innerHeight) - 0.5;
    stage.style.setProperty('--ry', `${x * 5}deg`);
    stage.style.setProperty('--rx', `${Math.max(-0.5, Math.min(0.5, y)) * -4}deg`);
  });
  stage.addEventListener('pointerleave', () => {
    requestAnimationFrame(() => {
      stage.style.setProperty('--ry', '0deg');
      stage.style.setProperty('--rx', '0deg');
    });
  });
}

/** Tabs over the install panels. Without this every panel is listed with its heading. */
function setUpTabs() {
  const host = document.getElementById('tabs');
  const panels = [...host.querySelectorAll('.tab-panel')];
  const list = document.createElement('div');
  list.className = 'tab-list';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'Install options');

  const tabs = panels.map((panel, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = `tab-${index}`;
    tab.textContent = panel.dataset.tab;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `panel-${index}`);
    panel.id = `panel-${index}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.querySelector('h3').hidden = true;
    tab.addEventListener('click', () => select(index));
    list.append(tab);
    return tab;
  });

  function select(index) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
  }

  list.addEventListener('keydown', (event) => {
    const current = tabs.indexOf(event.target);
    const next = {
      ArrowRight: (current + 1) % tabs.length,
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    tabs[next].focus();
  });

  host.prepend(list);
  select(0);
}

/** The port board: ports light up, one is stopped and goes dark, then it starts over. */
function setUpBoard() {
  if (!motion.matches) return;
  const board = document.getElementById('board');
  const toggle = document.getElementById('board-toggle');
  const status = document.getElementById('board-status');
  const target = document.getElementById('board-target');
  const name = target.querySelector('.port-name');
  const busy = [...board.querySelectorAll('.port.is-busy')];
  const total = busy.length;

  const say = (text) => () => {
    status.textContent = text;
  };
  const restore = () => {
    target.classList.add('is-busy');
    target.classList.remove('is-killed', 'is-selected');
    name.textContent = 'uvicorn';
  };
  // [delay before the step in ms, step]
  const steps = [
    [
      0,
      () => {
        restore();
        for (const port of busy) port.classList.add('is-dark');
        status.textContent = 'Listing ports 3000-9999';
      },
    ],
    ...busy.map((port, index) => [index ? 260 : 600, () => port.classList.remove('is-dark')]),
    [500, say(`${total} of these ports are in use`)],
    [2200, () => target.classList.add('is-selected')],
    [200, say('k  Stop uvicorn (pid 49102) on port 8000? y/n')],
    [
      1900,
      () => {
        target.classList.remove('is-busy', 'is-selected');
        target.classList.add('is-killed');
        name.textContent = 'free';
        status.textContent = 'stopped uvicorn (pid 49102) on port 8000';
      },
    ],
    [3200, () => {}],
  ];

  let next = 0;
  let timer = 0;
  let paused = false;
  let visible = false;

  const run = () => {
    if (timer || paused || !visible || document.hidden) return;
    timer = setTimeout(() => {
      timer = 0;
      steps[next][1]();
      next = (next + 1) % steps.length;
      run();
    }, steps[next][0]);
  };
  const halt = () => {
    clearTimeout(timer);
    timer = 0;
  };

  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      board.classList.toggle('is-idle', !visible);
      if (visible) run();
      else halt();
    },
    { threshold: 0.35 },
  ).observe(board);
  document.addEventListener('visibilitychange', () => (document.hidden ? halt() : run()));
  toggle.addEventListener('click', () => {
    paused = !paused;
    toggle.textContent = paused ? 'Play' : 'Pause';
    board.classList.toggle('is-paused', paused);
    if (paused) halt();
    else run();
  });
  toggle.hidden = false;
}

/** Stops the decorative loops while the tab is in the background. */
function setUpVisibility() {
  document.addEventListener('visibilitychange', () => {
    root.classList.toggle('is-hidden', document.hidden);
  });
}

setUpScroll();
setUpTabs();
setUpReveal();
setUpPointer();
setUpBoard();
setUpVisibility();
