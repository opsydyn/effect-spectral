import { expect, it, type TestContext } from "vitest";

import { simulate } from "./trial.js";

const expected = [
  "ready/1/1/ready",
  "failed/2/1/unavailable",
  "failed/2/1/unavailable",
  "failed/2/1/unavailable",
  "ready/3/3/ready",
];

const seeds = Array.from({ length: 24 }, (_, i) => 1201 + i);

const events = [
  "read",
  "refresh",
  "concurrent read + refresh",
  "cancel initiator",
  "inspection fault",
  "evidence timeout",
  "cached read",
  "retry",
  "late read",
];

async function explore(seed: number, task: TestContext["task"]) {
  const run = await simulate(seed);
  Object.assign(task.meta, { simulation: { ...run, events } });
  const replay = await simulate(seed, run.picks);
  expect(replay).toEqual(run);
  expect(run.snapshots).toEqual(expected);
  expect(run).toMatchObject({ starts: 3, loads: 3, cancelled: true, stable: true, retained: true });
  expect(run.picks.length).toBeGreaterThan(0);
}

for (const seed of seeds) {
  it("replays overlapping reads, refreshes, interruption and recovery · seed " + seed, ({ task }) =>
    explore(seed, task),
  );
}
