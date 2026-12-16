import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const run = (file: string, out: string, ...args: string[]) =>
  spawnSync("bun", [file, out, ...args], { encoding: "utf8", timeout: 15000 });

export const readArtifact = (directory: string, name: string) =>
  readFile(join(directory, name), "utf8");

export function reviewFile(path: string, data: string) {
  writeFileSync(path, data);
  return path;
}
