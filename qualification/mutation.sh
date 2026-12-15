#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
mkdir -p reports/inputs
work=$(mktemp -d "$root/reports/inputs/mutation.XXXXXXXX")
revision=$(git rev-parse --verify HEAD)
tree=$(git status --porcelain)
start=$(date +%s)
cd packages/effect-spectral
bun run mutant-cafe --file src/runtime-review.ts --file src/runtime-history.ts \
  --advisory --jobs 2 --warm --output "$work/results"
cd "$root"
[[ $revision == "$(git rev-parse --verify HEAD)" ]] || exit 1
workspace=clean
if [[ -n $tree || -n $(git status --porcelain) ]]; then workspace=dirty; fi
digest=$(shasum -a 256 "$work/results/outcomes.json" | cut -d ' ' -f 1)
duration=$(( $(date +%s) - start ))
printf '{"version":1,"revision":"%s","workspace":"%s","sha256":"%s","seconds":%s}\n' \
  "$revision" "$workspace" "$digest" "$duration" > "$work/binding.json"
mv "$work/results/outcomes.json" reports/inputs/mutants.json
mv "$work/binding.json" reports/inputs/binding.json
