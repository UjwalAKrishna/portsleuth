# portsleuth

A terminal UI that shows which process owns each local dev port, with its repo, branch, Docker container and uptime, and stops it with one key.

```sh
npx portsleuth
```

| Key           | Action                                     |
| :------------ | :----------------------------------------- |
| Up / Down     | Move the selection                         |
| `k`           | Stop the process, after confirmation       |
| `K`           | Force kill the process, after confirmation |
| `r`           | Copy the command that restarts it          |
| `Enter`       | Show or hide the full details              |
| `q`, `Ctrl+C` | Quit                                       |

Requires Node.js 22 or later. Run `npx portsleuth --help` for the `list` and `kill` commands.
