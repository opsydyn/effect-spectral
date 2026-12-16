import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

export function compareFile(file: string, input: string) {
  writeFileSync(file, input);
  return spawnSync(
    "bun",
    [
      "node_modules/.bin/effect-spectral",
      "compare",
      "baseline/status-v1.json",
      file,
      "baseline/review.json",
    ],
    { encoding: "utf8", timeout: 15000 },
  );
}
