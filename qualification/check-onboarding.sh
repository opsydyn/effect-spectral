#!/usr/bin/env bash
# Run inside the isolated consumer, against the installed public package.
set -euo pipefail
node --input-type=module - "$1" <<'JS'
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const dir = "node_modules/@opsydyn/effect-spectral/";
const pkg = JSON.parse(readFileSync(dir + "package.json"));
assert.equal(pkg.version, process.argv[2]);
assert.equal(pkg.private, undefined);
const readme = readFileSync(dir + "README.md", "utf8");
assert.doesNotMatch(readme, /opsydyn-effect-spectral\.tgz|@opsydyn\/effect-spectral@next/);
for (const command of ["npm install", "bun add"]) {
  const line = command + " @opsydyn/effect-spectral@" + pkg.version + " effect@4.2.1";
  assert.ok(readme.split("\n").includes(line), "Missing install command: " + line);
}
const first = readme.match(/^```ts\n([\s\S]*?)^```$/m);
assert.ok(first && readme.indexOf(first[0]) < readme.indexOf("## Standalone CLI"));
writeFileSync("check.mts", first[1]);
JS
for runtime in node bun; do
  "$runtime" check.mts > onboarding.out
  diff -u <(printf '3\ntrue\n') onboarding.out
done
echo "First endpoint passed independently on Node and Bun for $1"
