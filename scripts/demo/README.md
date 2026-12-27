# Demo media

Builds `website/demo-data.json`, the website's copies of `render.js`, `format.js` and `listeners.json`,
`assets/demo.mp4`, `assets/demo.gif` and `assets/og-preview.png`.

The demo is a replay of sample data, not a live capture. `capture.mjs` sends key presses and the
listeners in `listeners.json` through the compiled reducer and renderer in `dist/`, and saves each
screen they return. No process is listed or stopped on the machine that runs it.

## Setup

Needs Node 22 or later, and `ffmpeg` and `ffprobe` on `PATH`. From the repository root:

```sh
npm ci && npm run build
npm --prefix scripts/demo install --no-package-lock
npx --prefix scripts/demo playwright install chromium
```

To use an existing Playwright install instead of the last two commands, set `PLAYWRIGHT_DIR` to the
folder that contains its `node_modules`.

## Regenerate

```sh
npm --prefix scripts/demo run capture
npm --prefix scripts/demo run record
npm --prefix scripts/demo run og
```

Recording runs in real time and takes about two minutes with encoding. It fails if the video is not
30-60 s, the MP4 is 10 MB or more, or the GIF is 5 MB or more.

`assets/logo.svg` is written by hand. `terminal-player.js` and `terminal-player.css` are also used
by the website, so copy any change to `website/`. The website also holds copies of `demo.mp4`,
`og-preview.png` and `logo.svg`, and a `poster.jpg` frame taken from the video:

```sh
cp assets/demo.mp4 assets/og-preview.png assets/logo.svg website/
ffmpeg -y -ss 7 -i assets/demo.mp4 -frames:v 1 -q:v 4 website/poster.jpg
```
