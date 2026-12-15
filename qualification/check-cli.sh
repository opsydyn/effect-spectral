#!/usr/bin/env bash
set -euo pipefail
root=$1
bin=./node_modules/.bin/effect-spectral
test -x "$bin"
version=$(node -p 'require("./node_modules/@opsydyn/effect-spectral/package.json").version')
cp "$root"/apps/dev-app/test/fixtures/{library-v1,library-v2,review}.json .
cp "$root/apps/compat-api/baseline/status-v1.json" status-v1.json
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
  check_exit 0 "${command[@]}" lint status-v1.json
  node -e 'const r=require("./output.json"); require("node:assert/strict").deepEqual([r.passed,r.findings],[true,[]])'
  check_exit 1 "${command[@]}" lint library-v1.json
  node -e 'const r=require("./output.json"); require("node:assert/strict").deepEqual([r.passed,r.findings.length,r.policy.preset],[false,6,"strict"])'
  check_exit 2 "${command[@]}" lint package.json
  check_exit 0 "${command[@]}" compare library-v1.json library-v1.json review.json
  check_exit 1 "${command[@]}" compare library-v1.json library-v2.json review.json
  node -e 'require("node:assert/strict").deepEqual(require("./output.json").changes,[{code:"operation-removed",pointer:"/paths/~1albums/get"}])'
  check_exit 2 "${command[@]}" compare library-v2.json library-v1.json review.json
  echo "Installed CLI passed on $runtime"
done
