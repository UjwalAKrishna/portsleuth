import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { findGitInfo } from "../src/gitinfo.ts";

const root = mkdtempSync(join(tmpdir(), "portsleuth-git-"));
after(() => rmSync(root, { recursive: true, force: true }));

function directory(...parts: string[]): string {
  const path = join(root, ...parts);
  mkdirSync(path, { recursive: true });
  return path;
}

test("finds the branch from a nested directory", () => {
  const nested = directory("billing-api", "src", "routes");
  const git = directory("billing-api", ".git");
  writeFileSync(join(git, "HEAD"), "ref: refs/heads/feat/webhooks\n");
  assert.deepEqual(findGitInfo(nested), {
    repo: "billing-api",
    branch: "feat/webhooks",
  });
});

test("shows the short commit for a detached HEAD", () => {
  const git = directory("detached", ".git");
  writeFileSync(
    join(git, "HEAD"),
    "1e8cc39a5b0c4d2e8f7a6b5c4d3e2f1a0b9c8d7e\n",
  );
  assert.equal(findGitInfo(join(root, "detached")).branch, "1e8cc39");
});

test("follows absolute and relative gitdir files", () => {
  const git = directory("main", ".git", "worktrees", "hotfix");
  writeFileSync(join(git, "HEAD"), "ref: refs/heads/hotfix\n");
  const worktree = directory("hotfix-tree");

  writeFileSync(join(worktree, ".git"), `gitdir: ${git}\n`);
  assert.deepEqual(findGitInfo(worktree), {
    repo: "hotfix-tree",
    branch: "hotfix",
  });

  writeFileSync(
    join(worktree, ".git"),
    "gitdir: ../main/.git/worktrees/hotfix\n",
  );
  assert.equal(findGitInfo(worktree).branch, "hotfix");
});

test("leaves the branch null when HEAD is missing or malformed", () => {
  const git = directory("broken", ".git");
  assert.equal(findGitInfo(join(root, "broken")).branch, null);
  writeFileSync(join(git, "HEAD"), "nonsense\n");
  assert.equal(findGitInfo(join(root, "broken")).branch, null);
});
