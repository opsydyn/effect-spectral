#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p reports
report=$(mktemp reports/registry.XXXXXXXX)
code=0
node packages/effect-spectral/bin/effect-spectral.js registry-gate services.json >"$report" || code=$?
if [[ $code -le 1 && -s $report ]]; then
  mv "$report" reports/registry.json
  cat reports/registry.json
else
  echo "Registry check unavailable. No new report was produced." >&2
  exit 2
fi
exit "$code"
