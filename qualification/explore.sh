#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(bombadil --version) == 'bombadil 0.8.1' ]] || { echo 'Expected Bombadil 0.8.1 on PATH' >&2; exit 1; }
mkdir -p reports
args=(--time-limit 8s)
if [[ -n ${BOMBADIL_TRACE:-} ]]; then
  [[ -s "$BOMBADIL_TRACE" ]]
  args=(--reproduce "$(realpath "$BOMBADIL_TRACE")")
fi
root=$PWD
work=$(mktemp -d "$root/reports/explore.XXXXXXXX")
echo "$work"
cd apps/dev-app
if curl -s -o /dev/null http://127.0.0.1:43989/; then echo "Port 43989 is busy" >&2; exit 1; fi
NODE_ENV=development PORT=43989 bun src/server.ts >"$work/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" || true' EXIT
url=http://127.0.0.1:43989/docs/quality
for i in {1..100}; do
  kill -0 "$server"
  if curl -fsS "$url" >/dev/null 2>&1; then break; fi
  sleep 0.1
done
kill -0 "$server"
curl -fsS "$url" >"$work/start.html"
grep -q 'Triangle of Trust' "$work/start.html"
bombadil browser test --headless --allow-url 'http://127.0.0.1:43989/docs/quality*' "${args[@]}" --output-path "$work/trace.bin" "$url" 2>&1 | tee "$work/run.log"
