#!/usr/bin/env bash
# Runs in the freshly installed, isolated tarball consumer.
set -euo pipefail
root=$1
kit=node_modules/@opsydyn/effect-spectral/dist/consumer
mkdir -p .moon/tasks
cp -R "$kit/src" "$kit/profile.json" "$kit/services.json" "$kit/registry.ts" .
cp "$kit/triangle.yml" .moon/tasks/
printf 'projects:\n  sources:\n    orders: "."\nvcs:\n  defaultBranch: main\n' >.moon/workspace.yml
printf 'id: orders\ntags: ["triangle-consumer"]\n' >moon.yml
bun run tsc --strict --noEmit --skipLibCheck --module preserve --moduleResolution bundler --target es2024 --types bun registry.ts src/*.ts
# Nested Moon must discover the standalone project without the parent task environment.
unset MOON_WORKSPACE_ROOT MOON_PROJECT_ROOT MOON_PROJECT_ID MOON_TASK_ID MOON_TARGET
moon="$root/node_modules/.bin/moon"
"$moon" run orders:trust-smoke
"$moon" run orders:trust-validate orders:trust-gate
"$moon" run orders:trust-registry
# A fresh reader observes edits, isolates corrupt entries and rejects paths escaping the manifest directory.
mkdir registry
cp profile.json registry/
cp reports/triangle.json registry/
ln -s ../reports/triangle.json registry/outside.json
bun --eval '
import assert from "node:assert/strict"
import { Effect } from "effect"
import { readRegistry } from "./registry.ts"
const path = "registry/services.json"
const read = () => Effect.runPromise(readRegistry(path))
const save = async services => Bun.write(path,JSON.stringify({version:1,services}))
const ping={id:"ping",profile:"profile.json",report:"triangle.json"}
assert.equal((await read()).registry,"missing")
await save([ping])
assert.equal((await read()).services[0].candidate.triangle.subject,"Ping")
await save([ping,{...ping,id:"wrong-id"}])
const partial=await read()
assert.deepEqual(partial.registry.invalidProfiles,["wrong-id"])
assert.equal(partial.services.length,1)
await save([{...ping,report:"outside.json"}])
assert.equal((await read()).services[0].candidate,"invalid")
await save([ping,ping])
assert.equal((await read()).registry,"invalid")
await save([ping])
assert.equal((await read()).services.length,1)'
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
const ping = require("./services.json").services[0]
const old = require("./reports/triangle.json")
old.checks[0].recordedAt = "2000-01-01"
fs.writeFileSync("old.json",JSON.stringify(old))
fs.writeFileSync("stale.json",JSON.stringify({version:1,services:[{...ping,report:"old.json"}]}))
fs.writeFileSync("mixed.json",JSON.stringify({version:1,services:[ping,{...ping,id:"mismatch"}]}))
fs.writeFileSync("empty.json",JSON.stringify({version:1,services:[]}))
// Synthetic revision pins exercise the installed CLI independently of CI metadata.
const pinned = {...old,triangle:{...old.triangle,revision:"a".repeat(40)}}
const row = {id:"ping",profile:"profile.json",report:"pinned.json"}
fs.writeFileSync("pinned.json",JSON.stringify(pinned))
fs.writeFileSync("one.json",JSON.stringify({version:1,services:[row]}))
fs.writeFileSync("second.json",JSON.stringify({...require("./profile.json"),id:"second"}))
fs.writeFileSync("two.json",JSON.stringify({version:1,services:[{...row,id:"second",profile:"second.json"},row]}))
const observed = report.checks[0]
assert.equal(observed.outcome, "failed")
assert.deepEqual(observed.trace.events, ["GET /ping", "200"])
observed.secret = "must-never-appear"
fs.writeFileSync("extra.json", JSON.stringify(report))
JS
printf '%s' '{"version":99,"secret":"must-never-appear"}' >invalid.json
for runtime in node bun; do
  "$runtime" "$bin" registry-snapshot two.json >previous.json
  "$runtime" "$bin" registry-snapshot one.json >approved.json
  "$runtime" "$bin" registry-verify one.json approved.json >verified.json
  code=0
  "$runtime" "$bin" registry-verify one.json approved.json previous.json >history.json || code=$?
  [[ $code == 1 ]]
  node -e '
    const assert=require("node:assert/strict")
    const digest=file=>require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(file)).digest("hex")
    const pins=require("./approved.json")
    assert.equal(pins.manifestSha256,digest("one.json"))
    assert.equal(pins.services[0].profileSha256,digest("profile.json"))
    assert.equal(pins.services[0].evidenceSha256,digest("pinned.json"))
    assert.deepEqual(require("./history.json").changes.map(r=>[r.id,r.status]),[["second","removed"],["ping","unchanged"]])'
  code=0
  "$runtime" "$bin" registry-verify one.json invalid.json >bad.out 2>error.txt || code=$?
  [[ $code == 2 && ! -s bad.out && -s error.txt ]]
  "$runtime" "$bin" registry-gate services.json >registry-pass.json
  for manifest in stale mixed empty; do
    code=0
    "$runtime" "$bin" registry-gate "$manifest.json" >"registry-$manifest.json" || code=$?
    [[ $code == 1 ]]
  done
  node <<'JS'
const assert=require("node:assert/strict")
const good=require("./registry-pass.json")
assert.deepEqual(good.summary,{total:1,passed:1,blocked:0})
assert.equal(good.services[0].freshness,"fresh")
assert.equal(good.services[0].requireFresh,true)
assert.deepEqual(require("./registry-stale.json").services[0].reasons,["Stale evidence"])
assert.deepEqual(require("./registry-mixed.json").summary,{total:2,passed:1,blocked:1})
assert.deepEqual(require("./registry-empty.json").reasons,["No services registered"])
JS
  code=0
  "$runtime" "$bin" registry-gate invalid.json >invalid.out 2>error.txt || code=$?
  [[ $code == 2 && ! -s invalid.out && -s error.txt ]]
  if grep -q must-never-appear error.txt; then exit 1; fi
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
