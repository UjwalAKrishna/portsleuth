<p align="center">
  <img src="assets/logo.svg" alt="portsleuth" width="372">
</p>

<h1 align="center">portsleuth</h1>

<p align="center">See what owns every local port, with its repo, branch and container, before you kill it.</p>

<p align="center">
  <a href="https://github.com/UjwalAKrishna/portsleuth/actions/workflows/ci.yml"><img src="https://github.com/UjwalAKrishna/portsleuth/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://www.npmjs.com/package/portsleuth"><img src="https://img.shields.io/npm/v/portsleuth" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/portsleuth"><img src="https://img.shields.io/npm/dm/portsleuth" alt="npm downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="MIT licence"></a>
  <a href="https://portsleuth.pages.dev"><img src="https://img.shields.io/badge/live%20demo-portsleuth.pages.dev-a78bfa" alt="Live demo"></a>
</p>

```sh
npx portsleuth
```

<p align="center">
  <a href="assets/demo.mp4"><img src="assets/demo.gif" alt="portsleuth listing sample ports, showing the details of one and stopping it"></a>
  <br>
  <em>The demo is rendered by portsleuth from sample data. Select it for the MP4.</em>
</p>

Social preview image: [assets/og-preview.png](assets/og-preview.png)

`lsof -i :8000` followed by `kill -9` is quick. Knowing what you are about to kill is the slow part: an API
server from another repository, a Docker container, or a Vite process left running in the background.
portsleuth puts that context next to each listening port and stops it with one key.

Website and browser demo: <https://portsleuth.pages.dev>

## Quickstart

Requires Node.js 22 or later. There are no runtime dependencies.

```sh
npx portsleuth                  # interactive list of ports 3000-9999
npx portsleuth list --all       # print every listening TCP port once
npx portsleuth kill 8000        # stop whatever listens on port 8000
```

In the interactive list, move with the arrow keys, press `Enter` to read the full details, and press `k`
then `y` to stop the selected process. To install it permanently:

```sh
npm install --global portsleuth
```

## Columns

| Column        | Meaning                                                                             |
| :------------ | :---------------------------------------------------------------------------------- |
| `PORT`        | Listening TCP port                                                                   |
| `PID`         | Process that will receive the signal                                                 |
| `PROCESS`     | Process name                                                                         |
| `REPO@BRANCH` | Git repository of the working directory and its branch (short commit id if detached) |
| `DOCKER`      | Container that publishes the port                                                    |
| `UPTIME`      | How long the process has been running                                                |
| `MEM`         | Resident memory                                                                      |
| `COMMAND`     | Command line, cut to the terminal width                                              |

A value that cannot be resolved is shown as `-`.

## Keys

| Key           | Action                                                                            |
| :------------ | :-------------------------------------------------------------------------------- |
| Up / Down     | Move the selection                                                                |
| `k`           | Graceful stop, after a `y/n` confirmation                                         |
| `K`           | Force kill, after a `y/n` confirmation                                            |
| `r`           | Copy the restart command (`cd <dir> && <command>`), or show it if copying fails   |
| `Enter`       | Show or hide the full details                                                     |
| `q`, `Ctrl+C` | Quit and restore the terminal                                                     |

Any key other than `y` cancels a confirmation. The list refreshes every 2 seconds and keeps the selection on
the same port.

## Commands and flags

| Command                  | Meaning                                                                      |
| :----------------------- | :--------------------------------------------------------------------------- |
| `portsleuth`             | Interactive list. Behaves like `list` when not attached to a terminal        |
| `portsleuth list`        | Print the table once                                                         |
| `portsleuth kill <port>` | Gracefully stop every process listening on the port                          |

| Flag              | Applies to | Meaning                                  |
| :---------------- | :--------- | :--------------------------------------- |
| `--range <a-b>`   | list       | Port range, default `3000-9999`          |
| `--all`           | list       | Every listening TCP port                 |
| `--json`          | list, kill | JSON on stdout                           |
| `--force`         | kill       | Force kill                               |
| `--no-color`      | list       | Disable colour. `NO_COLOR` also works    |
| `-h`, `--help`    |            | Show help                                |
| `-v`, `--version` |            | Show the version                         |

### Exit codes

| Code | Meaning                                                              |
| :--- | :------------------------------------------------------------------- |
| `0`  | Success                                                              |
| `1`  | Nothing is listening on the port, or a stop was refused or failed    |
| `2`  | Usage error, or the ports could not be listed (including a time-out) |

## JSON output

`portsleuth --json` prints one document, sorted by port. Unresolved fields are `null`.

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

`portsleuth kill 8000 --json` prints one line per process. Failure messages go to stderr.

```json
{"port":8000,"pid":4312,"signal":"SIGTERM","ok":true}
```

### In scripts

```sh
npx portsleuth --json | jq '.listeners[] | {port, name, repo, branch}'
```

To free a port before `npm run dev`, run `npm install --save-dev portsleuth` and add:

```json
"predev": "portsleuth kill 3000 || node -e \"\""
```

`kill` exits with code 1 when nothing is listening, which would otherwise stop `npm run dev`. The part after
`||` works in both sh and cmd. It also lets the script continue after a refusal or failure, whose message is
still printed.

## Safety

- Immediately before signalling, portsleuth collects the port again and only signals a process that still
  listens on it.
- It refuses to stop pid 0, pid 4 (the Windows System process) and itself.
- Without `--force` (or `K`), it refuses a port published by a Docker container and suggests `docker stop`.
  Forcing it signals the process that forwards the port, not the container, so prefer `docker stop`.
- When several processes listen on one port, `portsleuth kill` stops all of them. In the interactive list,
  `k` and `K` act on the selected process only.
- Commands are run without a shell, and control characters in process names and command lines are replaced
  before printing.

## Platform support and limits

|                       | Linux                                   | macOS                                                     | Windows                                  |
| :-------------------- | :-------------------------------------- | :-------------------------------------------------------- | :--------------------------------------- |
| Source                | `ss` (or `lsof`) and `/proc`            | `lsof` and `ps`                                           | PowerShell (CIM)                         |
| Working directory     | Yes                                     | Yes                                                       | Inferred from the command line only      |
| Other users' sockets  | Listed, owner `-` without elevation     | `lsof` normally lists only your own without `sudo`        | Listed, some fields may be `-`           |
| Graceful stop         | SIGTERM                                 | SIGTERM                                                   | `taskkill`, forced for console processes |
| Clipboard             | `wl-copy` or `xclip`                    | `pbcopy`                                                  | `clip.exe`                               |

- **Windows stop.** Console processes, which includes most dev servers, ignore a plain `taskkill`.
  portsleuth then forces the stop and reports `SIGKILL`.
- **Windows repo and branch.** Windows does not report another process's working directory. It is inferred
  only when the command line holds an absolute path, so `REPO@BRANCH` is often `-`.
- **Windows restart command.** It is written for cmd. Windows PowerShell 5.1 does not accept `&&`.
- **macOS restart command.** `ps` drops argument quoting, so a copied command can be wrong when an argument
  was quoted.
- **Docker.** Container names appear when `docker` is on `PATH` and the daemon is running.
- **Time limits.** External commands have 3 seconds. The Windows PowerShell query has 10 seconds and is
  retried once.
- **Scope.** Local machine only and TCP listeners only. No scanning, UDP, firewall rules, config file or
  daemon.

CI runs the tests on Linux, macOS and Windows, each with a live list and kill smoke test. The interactive
screen is tested through its state logic and rendered frames, not by driving a real terminal.

## Deploy the site

The site in `website/` is static and deploys to Cloudflare Pages with no build step:

```sh
npx wrangler login
npx wrangler pages project create portsleuth --production-branch main --force
npx wrangler pages deploy website --project-name portsleuth --branch main
```

There is no "Deploy to Cloudflare" button here: Cloudflare's button
[supports Workers applications only, not Pages](https://developers.cloudflare.com/workers/platform/deploy-buttons/).

## Tech stack

TypeScript compiled with `tsc` to ES modules, a hand-written terminal UI using raw mode and ANSI escape
codes, the built-in `node:test` runner and Biome. The website is plain HTML, CSS and JavaScript.

## Roadmap

- Homebrew tap and prebuilt binaries
- UDP listeners
- Filtering the list by name

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues as described in [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE)
