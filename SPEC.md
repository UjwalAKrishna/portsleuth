# portsleuth — product specification

## 1. Problem and scope

Every developer runs `lsof -i :8000` then `kill -9 <PID>` weekly. Killing is easy; knowing _what_ holds the port
is not: a forgotten API server from another repo, a Docker container, a background Vite process?
`portsleuth` is a terminal UI that lists listening dev ports and resolves each one to human context before you kill it.

One sharp problem: **show what owns each local port, then let me stop it with one key.**

Out of scope: remote hosts, port scanning, UDP, firewall rules, process supervision, config files, daemons.

## 2. Stack

- TypeScript, compiled with `tsc` to ESM in `dist/`. Node `>=22`. **Zero runtime dependencies.**
  The TUI is hand-written with raw-mode stdin and ANSI escape codes. No blessed, ink or similar.
- Dev dependencies only: `typescript`, `@types/node`, `@biomejs/biome`.
- Tests: built-in `node:test` against TypeScript sources via native type stripping (erasable syntax only,
  `.ts` import extensions with `rewriteRelativeImportExtensions`).
- npm scripts: `lint` (biome check), `typecheck` (tsc --noEmit), `build` (tsc), `test` (node --test).

## 3. User flow

```
npx portsleuth               # interactive list of listening ports 3000-9999
npx portsleuth --json        # one-shot JSON for scripts
npx portsleuth kill 8000     # graceful stop of whatever listens on 8000
```

## 4. CLI contract

| Command                  | Meaning                                                                       |
| :----------------------- | :---------------------------------------------------------------------------- |
| `portsleuth`             | Interactive TUI. If stdout is not a TTY, behaves like `list`.                 |
| `portsleuth list`        | Print the table once and exit.                                                |
| `portsleuth kill <port>` | Gracefully stop every listener on that port. `--force` for a hard kill.       |

| Flag                          | Meaning                                               |
| :---------------------------- | :---------------------------------------------------- |
| `--range <a-b>`               | Port range, default `3000-9999`.                      |
| `--all`                       | All listening TCP ports, ignores `--range`.           |
| `--json`                      | With `list` (or alone): JSON to stdout, nothing else. |
| `--no-color`                  | Disable ANSI colour. Also honour `NO_COLOR`.          |
| `-h, --help`, `-v, --version` | Usual meaning.                                        |

Exit codes: `0` success, `1` kill target not found, or a stop refused or failed, `2` usage or runtime error.

`--force` applies only to `kill`; `--range` and `--all` do not apply to it.

Safety: the port is collected again before each signal; pid 0, pid 4 (the Windows System process) and
portsleuth itself are never signalled; without `--force` (or `K`) a port published by a Docker container is
refused with a `docker stop` suggestion. In the TUI, `k` and `K` act on the selected process only. On Windows
a graceful stop that `taskkill` refuses, as for console processes, is forced and reported as `SIGKILL`.

### Data collected per listener

`port`, `address`, `pid`, `name`, `command` (full command line), `cwd`, `repo` (git repo directory name),
`branch`, `docker` (container name when the port is published by a container), `uptimeSeconds`, `memoryBytes` (RSS).
Any field that cannot be resolved is `null` and shown as `-`. Never guess.

### Platform back ends (each a parser of command output, tested with fixtures)

- **Linux**: `ss -ltnpH` for sockets; `/proc/<pid>/cmdline`, `/proc/<pid>/cwd`, `/proc/<pid>/stat` and
  `/proc/<pid>/status` for details. Fall back to `lsof -iTCP -sTCP:LISTEN -nP -F pcn` if `ss` is missing.
- **macOS**: `lsof -iTCP -sTCP:LISTEN -nP -F pcn`; `ps -o pid=,etime=,rss=,command= -p <pids>`;
  `lsof -a -d cwd -Fn -p <pids>` for cwd.
- **Windows**: one PowerShell call returning JSON from `Get-NetTCPConnection -State Listen` joined with
  `Get-CimInstance Win32_Process` (name, command line, creation date, working set). Windows does not expose
  another process's cwd; infer it only when the command line contains an absolute path to an existing
  directory or file, otherwise `null`.
- **Git context**: walk up from `cwd` to find `.git`, read `HEAD` directly (handle detached HEAD and the
  `gitdir:` file used by worktrees). Do not spawn `git`.
- **Docker**: if `docker` is on PATH, run `docker ps --format "{{.Names}}\t{{.Ports}}"` once and map published
  host ports to container names. Skip silently if docker is absent or the daemon is down.
  External commands run with a 3 second timeout, except the Windows PowerShell query, which has 10 seconds
  and is retried once. None runs through a shell with interpolated input. A query that cannot list sockets
  ends with a one-line message on stderr and exit code 2, never with an empty list.

### TUI

Table columns: `PORT  PID  PROCESS  REPO@BRANCH  DOCKER  UPTIME  MEM  COMMAND` (command truncated to width).
Auto-refresh every 2 seconds, keeping the selection on the same port.

| Key           | Action                                                                                                        |
| :------------ | :------------------------------------------------------------------------------------------------------------ |
| Up / Down     | Move selection                                                                                                |
| `k`           | Graceful stop (SIGTERM; `taskkill /PID` on Windows) after a `y/n` confirm line                                |
| `K`           | Force kill (SIGKILL; `taskkill /F /T /PID`) after a `y/n` confirm line                                        |
| `r`           | Copy restart command (`cd <cwd> && <command>`) to clipboard; if no clipboard tool, show it in the status line |
| `Enter`       | Toggle a detail pane with the full untruncated fields                                                         |
| `q`, `Ctrl+C` | Quit and restore the terminal                                                                                 |

Clipboard: `pbcopy` (macOS), `clip.exe` (Windows), `wl-copy` or `xclip` (Linux).
A status line shows the result of the last action. The terminal state (raw mode, cursor, alternate screen) must
be restored on every exit path, including errors and signals.

### JSON output (`--json`)

```json
{
  "version": 1,
  "platform": "linux",
  "listeners": [
    {
      "port": 8000,
      "address": "127.0.0.1",
      "pid": 4312,
      "name": "python",
      "command": "uvicorn app.main:app --reload",
      "cwd": "/home/dev/billing-api",
      "repo": "billing-api",
      "branch": "feat/webhooks",
      "docker": null,
      "uptimeSeconds": 86400,
      "memoryBytes": 73400320
    }
  ]
}
```
Sorted by port. `kill --json` prints one line per process:
`{"port":8000,"pid":4312,"signal":"SIGTERM","ok":true}`.

## 5. Folder structure

```
src/cli.ts              argument parsing, command dispatch (bin entry)
src/platform/linux.ts   parsers and collection for Linux
src/platform/darwin.ts  parsers and collection for macOS
src/platform/win32.ts   parsers and collection for Windows
src/gitinfo.ts          repo and branch resolution from a directory
src/docker.ts           docker ps parsing
src/collect.ts          platform dispatch, range filter, enrichment
src/kill.ts             graceful and forced termination
src/clipboard.ts        clipboard tools
src/format.ts           uptime, memory, truncation helpers (pure)
src/render.ts           table and detail pane rendering to a string (pure)
src/tui.ts              input loop, state, screen lifecycle
test/fixtures/          captured command outputs per platform
test/*.test.ts          parser, format, render, gitinfo, state reducer tests; CLI smoke test for list --json
website/  scripts/demo/  assets/  MARKETING/
```
Keep TUI state in a pure reducer (`state + key -> state + effect`) so key handling is unit tested without a TTY.

## 6. Integration points

- `npx portsleuth` with no install.
- `portsleuth --json | jq` for scripts; `portsleuth kill <port>` in npm `predev` scripts to free a port.

## 7. Release channels

| Channel         | Install                                   | Publish mechanism                                                        |
| :-------------- | :---------------------------------------- | :----------------------------------------------------------------------- |
| npm             | `npx portsleuth` or `npm i -g portsleuth` | `release.yml` on `v*` tag, npm trusted publishing (OIDC) with provenance |
| GitHub Releases | changelog                                 | `release.yml` creates the release with generated notes                   |

Provenance requires the repository to be public. The first publish may need the token fallback described in
`MARKETING/distribution-plan.md`.

Homebrew tap and prebuilt binaries are roadmap items, not part of this release.
`package.json`: name `portsleuth`, version `1.0.0`, `bin`, `files` (`dist`, `README.md`, `LICENSE`), `engines`,
`os` not restricted, `repository`, `homepage` `https://portsleuth.pages.dev`, `bugs`, 12-15 search keywords.

## 8. Website and hosting

- Target: **Cloudflare Pages**, project name `portsleuth`, URL `https://portsleuth.pages.dev`.
- `website/` is plain HTML, CSS and vanilla JS. No framework, no build step, no external fonts or scripts.
- `wrangler.toml` at repo root with `pages_build_output_dir = "website"`; `website/_headers` for cache and security headers.
- Deploy: `npx wrangler pages deploy website --project-name portsleuth`.
- Interactive demo: an in-page replay of frames that the real `render.ts` produced from sample listeners
  (`website/demo-data.json`), and a key simulator where arrow keys, `Enter`, `k`, `K` and `r` work. The
  simulator draws with copies of the compiled `render.js` and `format.js`.

## 9. Demo media

`scripts/demo/` holds a capture script (renders real frames from fixture data through the real renderer and
reducer), a terminal player page and a Playwright recorder. Outputs: `assets/demo.mp4` (1920x1080, H.264,
30-60 s, under 10 MB), `assets/demo.gif` (under 5 MB), `assets/og-preview.png` (1280x640).

## 10. Definition of done

Lint, typecheck, build and tests pass locally and in CI on Linux, macOS and Windows; `node dist/cli.js list --json`
returns valid JSON on all three; on this Windows machine the TUI lists a test server started on a port in range
and `kill <port>` stops it; every item in sections 4-9 exists.
