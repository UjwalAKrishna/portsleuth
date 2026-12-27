import assert from "node:assert/strict";
import { test } from "node:test";
import { collectDocker, parseDockerPs } from "../src/docker.ts";
import { fakeRunner, fixture, missing, result } from "./helpers.ts";

test("parseDockerPs maps published TCP ports and expands ranges", () => {
  assert.deepEqual(
    [...parseDockerPs(fixture("docker-ps.txt"))],
    [
      [5432, "billing-db"],
      [8080, "web"],
      [7000, "cluster"],
      [7001, "cluster"],
      [7002, "cluster"],
    ],
  );
});

test("collectDocker is empty when docker is absent or the daemon is down", async () => {
  assert.equal((await collectDocker(fakeRunner(() => missing).run)).size, 0);
  const down = fakeRunner(() => ({
    ...result("", 1),
    stderr: "Cannot connect to the Docker daemon",
  }));
  assert.equal((await collectDocker(down.run)).size, 0);
});
