#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export TRUST_REVISION TRUST_STARTED TRUST_NODE TRUST_WORKSPACE TRUST_SUCCESS
TRUST_REVISION=$(git rev-parse --verify HEAD)
TRUST_STARTED=$(bun -e 'console.log(Date.now())')
TRUST_NODE=$(node --version)
TRUST_WORKSPACE=clean
TRUST_SUCCESS=false
if [[ -n $(git status --porcelain) ]]; then TRUST_WORKSPACE=dirty; fi
if bun run check && bun moon run root:trust-mutation; then TRUST_SUCCESS=true; fi
if [[ -n $(git status --porcelain) ]]; then TRUST_WORKSPACE=dirty; fi
if [[ -n ${GITHUB_SHA:-} && $TRUST_REVISION != "$GITHUB_SHA" ]]; then TRUST_SUCCESS=false; fi
bun moon run root:trust
[[ $TRUST_SUCCESS == true ]]
