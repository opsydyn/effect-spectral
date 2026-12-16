import type { TestContext } from "vitest";

export function campaign(task: TestContext["task"], seed: number, numRuns: number) {
  const options = { seed, numRuns };
  Object.assign(task.meta, { campaign: options });
  return options;
}
