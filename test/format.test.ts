import assert from "node:assert/strict";
import { test } from "node:test";
import {
  displayWidth,
  fit,
  formatMemory,
  formatUptime,
  quotePosix,
  sanitize,
  truncate,
  wrap,
} from "../src/format.ts";

test("formatUptime shows the two most significant units", () => {
  assert.deepEqual(
    [null, 0, 59, 60, 3600, 11100, 86400, 187200].map(formatUptime),
    ["-", "0s", "59s", "1m", "1h 0m", "3h 5m", "1d 0h", "2d 4h"],
  );
});

test("formatMemory picks a readable unit", () => {
  assert.deepEqual([null, 155648, 73400320, 1610612736].map(formatMemory), [
    "-",
    "152 KB",
    "70 MB",
    "1.5 GB",
  ]);
});

test("truncate and fit count terminal cells, not code units", () => {
  assert.equal(truncate("uvicorn", 7), "uvicorn");
  assert.equal(truncate("uvicorn", 4), "uvi…");
  assert.equal(truncate("uvicorn", 0), "");
  assert.equal(displayWidth("日本e\u0301"), 5);
  assert.equal(truncate("日本語", 4), "日…");
  assert.equal(fit("日本語", 4), "日… ");
});

test("wrap keeps every character", () => {
  assert.deepEqual(wrap("abcdefg", 3), ["abc", "def", "g"]);
  assert.deepEqual(wrap("", 3), [""]);
});

test("sanitize neutralises escape sequences", () => {
  assert.equal(sanitize("a\x1b[2Jb\nc\u202e"), "a?[2Jb c?");
});

test("quotePosix leaves simple arguments alone", () => {
  assert.equal(quotePosix("app.main:app"), "app.main:app");
  assert.equal(quotePosix(""), "''");
});
