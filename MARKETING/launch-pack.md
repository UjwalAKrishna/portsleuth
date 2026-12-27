# Launch pack

Post only after the repository is public, the site is deployed and the package is on npm. Replace every
bracketed placeholder with something true, or delete the sentence.

## Product Hunt

**Tagline** (45 characters): See what owns a local port before you kill it

**Description:**
portsleuth is a terminal UI that lists your listening ports with the command, git repo and branch, Docker
container, uptime and memory behind each one, then stops it with a key. Runs with `npx portsleuth` on Linux,
macOS and Windows. No runtime dependencies. MIT licensed.

**First comment (maker story):**

Hi, I built portsleuth because freeing a port is easy and knowing what you are freeing is not. `lsof` gives you
a process name and a pid. "node, 48210" does not tell you whether it is the server you need or one you forgot
in another repository. [your own experience here]

So portsleuth puts the context in one table: full command, repo and branch, container, uptime and memory. `k`
asks before it stops anything, and it refuses Docker-published ports unless you force it.

Limits worth knowing: Windows does not report another process's working directory, so repo and branch are often
blank there, and console processes there can only be stopped by force.

I would like to hear which column is missing for your setup.

**Gallery captions:**

1. Every listening port with its repo, branch and container.
2. Press Enter for the full command and directory.
3. Press k, confirm, and the port is free.
4. `--json` for scripts and `predev` hooks.

The demo media shows sample data; say so in the gallery.

## Hacker News

**Title:** Show HN: portsleuth - see what owns a local port before you kill it

**First comment:**

portsleuth is a zero-dependency Node CLI that lists listening TCP ports and resolves each pid to a command line,
working directory, git repo and branch, container, uptime and RSS.

How it gets the data: `ss` and `/proc` on Linux, `lsof` and `ps` on macOS, one PowerShell CIM query on Windows.
Branches are read from `.git/HEAD` directly, including worktrees, without spawning git. Containers come from one
`docker ps` call. The TUI is hand-written with raw mode and ANSI codes over a pure state reducer, which is how
the key handling is tested.

Before signalling, it collects the port again and checks the pid still listens on it. Known gaps: no cwd on
Windows unless the command line contains an absolute path, `ps` on macOS loses argument quoting, and UDP is not
listed.

## Reddit

Read each subreddit's current self-promotion rules before posting, and reply to comments yourself.

### r/node

Check the subreddit's self-promotion rules first.

**Title:** Free a dev port without guessing what is on it

A `predev` script that kills whatever is on port 3000 is convenient until it is the wrong thing. I wrote
portsleuth to show the command, repo, branch and uptime behind each port first. In scripts:
`"predev": "portsleuth kill 3000 || node -e \"\""`. It refuses Docker-published ports without `--force`. MIT, no
runtime dependencies: https://github.com/UjwalAKrishna/portsleuth

### r/webdev

Check the subreddit's self-promotion rules first; project posts may be limited to a particular day or thread.

**Title:** Which of your repos is still holding port 3000?

When several projects run on one machine, `EADDRINUSE` does not tell you which one is in the way. portsleuth
lists each local port with its repo, branch and uptime, and stops the one you pick. On Windows the repo column
is often blank because the OS does not report working directories. `npx portsleuth`, or try the simulated keys
at https://portsleuth.pages.dev

### r/commandline

Check the subreddit's self-promotion rules first.

**Title:** portsleuth: a small TUI over ss, lsof and Get-NetTCPConnection data

Arrow keys to move, Enter for details, `k` to stop, `K` to force, `r` to copy a restart command. There is also
`--json` for piping into `jq`. It sits alongside `lsof`, `fkill` and `kill-port`; the focus is showing context
before the kill. https://github.com/UjwalAKrishna/portsleuth

## X thread

1. Port already in use. You can kill it, but do you know what it is? portsleuth shows you first.
   `npx portsleuth` #devtools #cli
2. Each listening port comes with its command, git repo and branch, Docker container, uptime and memory.
   [attach assets/demo.gif, rendered from sample data]
3. Enter for details, k to stop after a y/n, r to copy the restart command. #terminal
4. For scripts: `--json`, meaningful exit codes, and `portsleuth kill 3000` in predev. #nodejs
5. Honest limits: on Windows, repo and branch are often blank and console processes are stopped by force.
6. MIT, no runtime dependencies. Code: https://github.com/UjwalAKrishna/portsleuth Demo:
   https://portsleuth.pages.dev #opensource

## LinkedIn

Killing a process on a busy port takes one command. Knowing whose process it is takes several.

portsleuth is a small open source terminal tool that puts the answer in one table: the command, the git repo and
branch, the Docker container, how long it has been running and how much memory it uses. Then one key stops it,
after a confirmation.

The design choices: no runtime dependencies, no daemon, no config file, and `-` instead of a guess when the
operating system does not say. [your own experience here]

https://github.com/UjwalAKrishna/portsleuth

#opensource #developertools #nodejs #cli

## Positioning

Other tools do this job well in their own way: `lsof` is the general inspector of open files and sockets, `fkill`
is an interactive process killer that can also target ports, and `kill-port` frees a port from a command or
script. Describe portsleuth by what it adds for this task, context before the kill, and do not claim the others
lack something without checking.

## Directories

Verify before submitting: that each is still active, accepts this kind of project and what its rules are.

| Directory      | Status                   |
| :------------- | :----------------------- |
| AlternativeTo  | verify before submitting |
| SaaSHub        | verify before submitting |
| LibHunt        | verify before submitting |
| Terminal Trove | verify before submitting |
| Console.dev    | verify before submitting |
| Changelog News | verify before submitting |
| DevHunt        | verify before submitting |
| Uneed          | verify before submitting |
| Peerlist       | verify before submitting |
| Microlaunch    | verify before submitting |

## Awesome lists

Read each list's contribution guide first; some require a minimum age or number of stars. Section names are the
expected fit and may differ.

| List                          | Likely section               | Status                   |
| :---------------------------- | :--------------------------- | :----------------------- |
| sindresorhus/awesome-nodejs   | Command-line apps            | verify before submitting |
| agarrharr/awesome-cli-apps    | Development                  | verify before submitting |
| rothgar/awesome-tuis          | Development                  | verify before submitting |
| alebcay/awesome-shell         | For Developers               | verify before submitting |
| toolleeo/awesome-cli-apps-in-a-csv | a developer tools category | verify before submitting |
| k4m4/terminals-are-sexy       | Tools and Plugins            | verify before submitting |
