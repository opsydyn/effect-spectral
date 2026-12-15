#!/usr/bin/env bash
set -euo pipefail
root=$1
bin=./node_modules/.bin/effect-spectral
test -x "$bin"
version=$(node -p 'require("./node_modules/@opsydyn/effect-spectral/package.json").version')
cp "$root"/apps/dev-app/test/fixtures/{library-v1,library-v2,review}.json .
cp "$root/apps/compat-api/baseline/status-v1.json" status-v1.json
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs"
const spec = JSON.parse(readFileSync("status-v1.json", "utf8"))
writeFileSync("server.json", JSON.stringify({ preset: "server", rules: { "info-contact": "error" } }))
const hosted = structuredClone(spec)
hosted.servers = [{url:"/"}]
hosted.info.contact = {name:"Ops"}
writeFileSync("hosted.json", JSON.stringify(hosted))
hosted.paths["/v1/ready"].get.operationId = hosted.paths["/v1/health"].get.operationId
writeFileSync("duplicate.json", JSON.stringify(hosted))
const response = spec.paths["/v1/ready"].get.responses["503"]
response.content = { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } }
spec.components.schemas.Problem = {
  description: "Readiness problem", type: "object",
  properties: { status: { type: "integer", const: 404 } }
}
writeFileSync("wrong-status.json", JSON.stringify(spec))
spec.components.schemas.Problem.properties.status.const = 503
writeFileSync("valid-problem.json", JSON.stringify(spec))
response.content["application/problem+json"].examples = { archived: { externalValue: "https://example.invalid/problem" } }
writeFileSync("partial-problem.json", JSON.stringify(spec))
JS
check_exit() {
  local expected=$1
  shift
  local actual=0
  "$@" >output.json 2>diagnostic.txt || actual=$?
  if [[ $actual != "$expected" ]]; then
    cat diagnostic.txt >&2
    echo "Expected CLI exit $expected, received $actual" >&2
    exit 1
  fi
  if [[ $expected == 2 ]]; then
    test ! -s output.json
    test -s diagnostic.txt
  else
    test ! -s diagnostic.txt
  fi
}
printf '%s' '{"preset":"strict","rules":{"library.version":"error"}}' > custom-policy.json
for runtime in node bun; do
  command=("$bin")
  if [[ $runtime == bun ]]; then command=(bun "$bin"); fi
  check_exit 0 "${command[@]}" --help
  grep -q 'effect-spectral compare' output.json
  check_exit 0 "${command[@]}" --version
  grep -Fq "$version" output.json
  check_exit 0 "${command[@]}" compare --help
  grep -Fq '<review.json>' output.json
  check_exit 0 "${command[@]}" --completions zsh
  grep -Fq '#compdef effect-spectral' output.json
  check_exit 2 "${command[@]}"
  check_exit 2 "${command[@]}" unknown
  check_exit 2 "${command[@]}" compare library-v1.json
  check_exit 0 "${command[@]}" lint hosted.json server.json
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").findings,[])'
  check_exit 1 "${command[@]}" lint duplicate.json server.json
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").findings.map(f=>f.pointer).sort(),["/paths/~1v1~1health/get/operationId","/paths/~1v1~1ready/get/operationId"])'
  check_exit 0 "${command[@]}" lint status-v1.json
  node -e 'const r=require("./output.json"); require("node:assert/strict").deepEqual([r.passed,r.findings.map(f=>[f.code,f.severity])],[true,[["rfc9457-problem-details","warn"]]])'
  check_exit 1 "${command[@]}" lint wrong-status.json
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").findings.map(f=>f.code),["rfc9457-status-consistency"])'
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").findings[0].problem,{category:"malformed",section:"3.1.2"})'
  check_exit 0 "${command[@]}" lint partial-problem.json
  node -e 'const r=require("./output.json");require("node:assert/strict").deepEqual([r.passed,r.findings,r.uninspected.map(n=>n.pointer)],[true,[],["/paths/~1v1~1ready/get/responses/503/content/application~1problem+json/examples/archived"]])'
  check_exit 0 "${command[@]}" lint valid-problem.json
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").findings,[])'
  check_exit 1 "${command[@]}" lint library-v1.json
  node -e 'const r=require("./output.json"); require("node:assert/strict").deepEqual([r.passed,r.findings.length,r.policy.preset],[false,6,"strict"])'
  check_exit 2 "${command[@]}" lint status-v1.json custom-policy.json
  check_exit 2 "${command[@]}" lint package.json
  check_exit 0 "${command[@]}" compare library-v1.json library-v1.json review.json
  check_exit 1 "${command[@]}" compare library-v1.json library-v2.json review.json
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").changes,[{code:"operation-removed",pointer:"/paths/~1albums/get"}])'
  check_exit 2 "${command[@]}" compare library-v2.json library-v1.json review.json
  echo "Installed CLI passed on $runtime"
done
