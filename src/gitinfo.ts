import { readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export interface GitInfo {
  repo: string | null;
  /** Branch name, or the short commit id when HEAD is detached. */
  branch: string | null;
}

const SHORT_COMMIT_LENGTH = 7;

/** Resolves `.git` to the directory holding HEAD, following worktree files. */
function gitDir(dotGit: string): string | null {
  try {
    if (statSync(dotGit).isDirectory()) return dotGit;
    const target = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, "utf8"));
    return target?.[1] ? resolve(dirname(dotGit), target[1]) : null;
  } catch {
    return null;
  }
}

function readBranch(dir: string): string | null {
  let head: string;
  try {
    head = readFileSync(join(dir, "HEAD"), "utf8").trim();
  } catch {
    return null;
  }
  const ref = /^ref:\s*(?:refs\/heads\/)?(.+)$/.exec(head);
  if (ref?.[1]) return ref[1];
  return /^[0-9a-f]{40,64}$/i.test(head)
    ? head.slice(0, SHORT_COMMIT_LENGTH)
    : null;
}

/** Finds the repository containing `cwd` by walking up; never spawns git. */
export function findGitInfo(cwd: string): GitInfo {
  let dir = resolve(cwd);
  while (true) {
    const git = gitDir(join(dir, ".git"));
    if (git) return { repo: basename(dir) || null, branch: readBranch(git) };
    const parent = dirname(dir);
    if (parent === dir) return { repo: null, branch: null };
    dir = parent;
  }
}
