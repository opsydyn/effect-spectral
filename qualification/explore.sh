#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
export PATH="$root/apps/dev-app/node_modules/.bin:$PATH"
[[ $(bombadil --version) == 'bombadil 0.8.1' ]]
mkdir -p reports
work=$(mktemp -d "$root/reports/explore.XXXXXXXX")
echo "$work"
revision=$(git rev-parse HEAD)
tree=$(git status --porcelain)
source=local
case "${GITHUB_EVENT_NAME:-}" in
  schedule) source=nightly ;;
  workflow_dispatch) source=manual ;;
esac
url=http://127.0.0.1:43989/docs/quality
control=false
if [[ ${1:-} == --stall ]]; then
  url="$url?stall"
  control=true
fi
args=(--time-limit 8s --exit-on-violation)
if [[ -n ${BOMBADIL_TRACE:-} ]]; then
  [[ -s "$BOMBADIL_TRACE" ]]
  args=(--reproduce "$(realpath "$BOMBADIL_TRACE")")
fi
cd apps/dev-app
if curl -s -o /dev/null http://127.0.0.1:43989/; then echo "Port 43989 is busy" >&2; exit 1; fi
NODE_ENV=development PORT=43989 bun src/server.ts >"$work/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" || true' EXIT
for i in {1..100}; do
  kill -0 "$server"
  if curl -fsS "$url" >/dev/null 2>&1; then break; fi
  sleep 0.1
done
kill -0 "$server"
curl -fsS "$url" >"$work/start.html"
grep -q 'Triangle of Trust' "$work/start.html"
browser=(--headless --allow-url 'http://127.0.0.1:43989/docs/quality*')
spec=test/explore/dashboard.ts
code=0
bombadil browser test "${browser[@]}" "${args[@]}" --output-path "$work/trace.bin" "$url" "$spec" >"$work/run.log" 2>&1 || code=$?
actions=$(grep -cE '^[0-9]+:[0-9]+\.[0-9]+ ' "$work/run.log" || true)
property=$(awk '/^[A-Za-z]+ was violated:/{print $1;exit}' "$work/run.log")
echo "Bombadil exit $code, $actions actions, violation ${property:-none}"
if [[ -n ${BOMBADIL_TRACE:-} ]]; then
  grep -E 'Reproduction|was violated|diverg' "$work/run.log" || true
  exit "$code"
fi
status=incomplete
reduced=null
replayed=false
if [[ $code == 0 ]] && grep -q ' refreshDashboard(' "$work/run.log" &&
   grep -q ' confirmProgress()' "$work/run.log" && grep -q 'Test finished after time limit!' "$work/run.log"; then
  status=passed
elif [[ $code == 2 && -n $property ]]; then
  status=violated
  if bombadil browser shrink "${browser[@]}" --trace "$work/trace.bin" --time-limit 50s \
    --property "$property" --calibration-runs 1 --confirmation-runs-max 1 \
    --output-path "$work/reduced.bin" "$url" "$spec" >"$work/shrink.log" 2>&1; then
    replay=0
    bombadil browser test "${browser[@]}" --reproduce "$work/reduced.bin" \
      --output-path "$work/replayed.bin" "$url" "$spec" >"$work/replay.log" 2>&1 || replay=$?
    if [[ $replay == 2 ]] && grep -q "^$property was violated:" "$work/replay.log"; then
      replayed=true
      reduced=$(grep -cE '^[0-9]+:[0-9]+\.[0-9]+ ' "$work/replay.log" || true)
    fi
  fi
fi
if $control; then
  echo "Stalled submit control, reproduced $replayed, replay actions $reduced"
  [[ $property == refreshProgress && $replayed == true ]]
  exit
fi
[[ $revision == "$(git rev-parse HEAD)" ]]
workspace=clean
if [[ -n $tree || -n $(git status --porcelain) ]]; then workspace=dirty; fi
jq -n --arg revision "$revision" --arg workspace "$workspace" --arg source "$source" \
  --arg status "$status" --arg property "$property" --argjson actions "$actions" \
  --argjson replayActions "$reduced" \
  '{version:1,tool:"0.8.1",recordedAt:(now|todateiso8601),revision:$revision,workspace:$workspace,
    source:$source,status:$status,property:$property,actions:$actions,replayActions:$replayActions}' >"$work/exploration.json"
cp "$work/exploration.json" "$work/publish.json"
mv "$work/publish.json" "$root/reports/exploration.json"
[[ $status == passed ]]
