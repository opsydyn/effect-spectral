#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
consumer=$(cd "${POSTCODES_ROOT:-../postcodesio-effect-client}" && pwd)
resolve() { git -C "$consumer" rev-parse --verify --end-of-options "$1^{commit}"; }
head=$(resolve "${POSTCODES_HEAD:-HEAD}")
base=$(resolve "${POSTCODES_BASE:-$head^}")
[[ $head != "$base" ]] || exit 2
modules="$root/packages/effect-spectral/node_modules"
out="$root/reports/postcodes"
mkdir -p "$out"
run=$(mktemp -d "$out/run.XXXXXXXX")
echo "Evidence $run"
mkdir -p "$run/harness/test/helpers"
cp "$consumer/test/triangle.test.ts" "$run/harness/test/"
cp "$consumer/test/helpers/"{fixtures,triangle,errorProperty}.ts "$run/harness/test/helpers/"
cp qualification/cli/postcodes-property.test.ts.in "$run/harness/property.test.ts"
snapshot() (
  revision=$1
  dir=$run/$2
  work=$(mktemp -d "${TMPDIR:-/tmp}/postcodes.XXXXXXXX")
  mkdir -p "$dir" "$work"/{http,property}
  cd "$work"
  git -C "$consumer" archive "$revision" src generated | tar -xf - -C http
  cp -R "$run/harness/test" http/
  ln -s "$consumer/node_modules" http/node_modules
  code=0
  (cd http && GITHUB_SHA="$revision" bun test test/triangle.test.ts) || code=$?
  cp http/reports/triangle.json "$dir/checks.json"
  if [[ $code != 0 ]]; then exit "$code"; fi
  cd property
  git -C "$consumer" archive "$revision" src generated | tar -xf -
  mkdir -p test/helpers
  cp "$run/harness/test/helpers/errorProperty.ts" test/helpers/
  cp "$run/harness/property.test.ts" .
  ln -s "$modules" node_modules
  echo '{"name":"postcode-property","private":true,"type":"module","devDependencies":{"vitest":"5.1.2"}}' >package.json
  echo '{"compilerOptions":{"target":"ESNext","module":"Preserve","strict":true,"noEmit":true,"allowImportingTsExtensions":true,"skipLibCheck":true},"include":["src/Errors.ts"]}' >tsconfig.json
  start=$(date +%s)
  node_modules/.bin/mutant-cafe --warm --file src/Errors.ts --advisory --output "$dir/results"
  digest=$(shasum -a 256 "$dir/results/outcomes.json" | cut -d ' ' -f 1)
  printf '{"version":1,"revision":"%s","workspace":"clean","sha256":"%s","seconds":%s}\n' \
    "$revision" "$digest" "$(( $(date +%s) - start ))" >"$dir/binding.json"
)
snapshot "$base" base
snapshot "$head" head
export POSTCODE_RUN="$run" POSTCODE_BASE_SHA="$base" POSTCODE_HEAD_SHA="$head"
export POSTCODE_HARNESS_SHA256
POSTCODE_HARNESS_SHA256=$(cd "$run/harness" && shasum -a 256 property.test.ts test/triangle.test.ts test/helpers/*.ts | shasum -a 256 | cut -d ' ' -f 1)
code=0
bun apps/dev-app/src/postcodes/main.ts || code=$?
# Publish only a complete, validated comparison, including a blocked gate.
if [[ -f "$run/consumer.json" ]]; then
  cat "$run/service-gate.json"
  cp "$run/pair.json" "$run/pair.tmp"
  mv "$run/pair.tmp" "$out/pair.json"
  cp "$run/consumer.json" "$run/latest.tmp"
  mv "$run/latest.tmp" "$out/latest.json"
fi
if [[ -f "$run/comparison.json" ]]; then cat "$run/comparison.json"; fi
exit "$code"
