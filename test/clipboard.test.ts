import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clipboardTools,
  encodeForTool,
  restartCommand,
} from "../src/clipboard.ts";
import { listener } from "./helpers.ts";

test("restartCommand changes directory first and quotes it when needed", () => {
  assert.equal(
    restartCommand(listener(), "linux"),
    "cd /home/dev/billing-api && uvicorn app.main:app --reload",
  );
  assert.equal(
    restartCommand(
      listener({ cwd: "/work/web app", command: "vite" }),
      "darwin",
    ),
    "cd '/work/web app' && vite",
  );
  assert.equal(
    restartCommand(listener({ cwd: "C:\\web app", command: "vite" }), "win32"),
    'cd "C:\\web app" && vite',
  );
});

test("restartCommand copes with unknown fields", () => {
  assert.equal(
    restartCommand(listener({ cwd: null, command: "vite" })),
    "vite",
  );
  assert.equal(restartCommand(listener({ command: null })), null);
});

test("each platform has its clipboard tools", () => {
  assert.deepEqual(clipboardTools("darwin"), [["pbcopy"]]);
  assert.match(clipboardTools("win32")[0]?.[0] ?? "", /clip\.exe$/);
  assert.deepEqual(
    clipboardTools("linux").map(([file]) => file),
    ["wl-copy", "xclip"],
  );
});

test("encodeForTool uses UTF-16 only for non-ASCII text on Windows", () => {
  assert.deepEqual(encodeForTool("vite", "win32"), Buffer.from("vite"));
  assert.deepEqual(encodeForTool("é", "win32"), Buffer.from([0xe9, 0x00]));
  assert.deepEqual(encodeForTool("é", "linux"), Buffer.from("é"));
});
