#!/usr/bin/env bash
# Runs in the freshly installed, isolated tarball consumer.
set -euo pipefail
root=$1
kit=node_modules/@opsydyn/effect-spectral/dist/consumer
mkdir -p .moon/tasks
cp -R "$kit/src" "$kit/profile.json" .
cp "$kit/triangle.yml" .moon/tasks/
printf 'projects:\n  sources:\n    orders: "."\nvcs:\n  defaultBranch: main\n' >.moon/workspace.yml
printf 'id: orders\ntags: ["triangle-consumer"]\n' >moon.yml
bun run tsc --strict --noEmit --skipLibCheck --module preserve --moduleResolution bundler --target es2024 --types bun src/*.ts
# Nested Moon must discover the standalone project without the parent task environment.
unset MOON_WORKSPACE_ROOT MOON_PROJECT_ROOT MOON_PROJECT_ID MOON_TASK_ID MOON_TARGET
moon="$root/node_modules/.bin/moon"
"$moon" run orders:trust-smoke
"$moon" run orders:trust-validate orders:trust-gate
bin=node_modules/.bin/effect-spectral
# Probe the error path on a disposable copy, preserving the valid report.
mkdir .fault
cp -R src .fault/
sed 's/expectedStatus: 200/expectedStatus: 201/' src/collect.ts >.fault/src/collect.ts
if bun .fault/src/collect.ts >.fault/run.log 2>&1; then exit 1; fi
node <<'JS'
const assert = require("node:assert/strict")
const fs = require("node:fs")
const report = require("./.fault/reports/triangle.json")
const observed = report.checks[0]
assert.equal(observed.outcome, "failed")
assert.deepEqual(observed.trace.events, ["GET /ping", "200"])
observed.secret = "must-never-appear"
fs.writeFileSync("extra.json", JSON.stringify(report))
JS
printf '%s' '{"version":99,"secret":"must-never-appear"}' >invalid.json
for runtime in node bun; do
  "$runtime" "$bin" evidence-schema >schema.json
  cmp "$kit/triangle-v1.schema.json" schema.json
  "$runtime" "$bin" evidence reports/triangle.json >accepted.json
  node -e 'require("node:assert/strict").deepEqual(require("./accepted.json"),{version:1,valid:true,checks:1,mutation:false})'
  "$runtime" "$bin" evidence .fault/reports/triangle.json >accepted-failure.json
  cmp accepted.json accepted-failure.json
  "$runtime" "$bin" service-gate profile.json reports/triangle.json >gate.json
  node -e 'require("node:assert/strict").deepEqual(require("./gate.json"),{id:"ping",subject:"Ping",passed:true,reasons:[]})'
  code=0
  "$runtime" "$bin" service-gate profile.json .fault/reports/triangle.json >blocked.json || code=$?
  [[ $code == 1 ]]
  node -e 'require("node:assert/strict").deepEqual(require("./blocked.json").reasons,["verify/GET /ping failed"])'
  code=0
  "$runtime" "$bin" service-gate invalid.json reports/triangle.json >invalid.out 2>error.txt || code=$?
  [[ $code == 2 && ! -s invalid.out && -s error.txt ]]
  if grep -q must-never-appear error.txt; then exit 1; fi
  for file in invalid.json extra.json; do
    code=0
    "$runtime" "$bin" evidence "$file" >invalid.out 2>error.txt || code=$?
    [[ $code == 2 && ! -s invalid.out && -s error.txt ]]
    if grep -q must-never-appear error.txt; then exit 1; fi
  done
done
echo "Packed Triangle consumer passed with inherited Moon tasks and Bun and Node validation"
