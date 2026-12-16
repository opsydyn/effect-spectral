#!/usr/bin/env bash
# The original P15.3 review remains reproducible with no arguments.
set -euo pipefail
cd "$(dirname "$0")/.."
revision=d73541a3f466aa41ffa5ef1072247d6c38c299a5
sha256=542a8c2bf574dc54dca19ad162830da5f594ecb54ac40e84ca3ab39dfc569263
if [[ $# == 2 && ${1:-} == --rc3 ]]; then
  revision=cca93a7b55089b76998d7e87ff1537c5a70d2e17
  sha256=85d0700f74b4519d8840ffa3ce6edd56eefed46827d358490ad42757b3d51c7f
  archive=$(realpath "$2")
elif [[ $# != 0 ]]; then
  echo "Usage: bash qualification/review-dashboard.sh [--rc3 path-to-tarball]" >&2
  exit 2
fi
if ! git cat-file -e "$revision^{commit}" 2>/dev/null; then
  git fetch --no-tags origin "$revision"
fi
source qualification/fixture.sh
start_fixture review
echo "Review directory $work"
mkdir -p "$work/source" "$work/site"
git archive "$revision" | tar -xf - -C "$work/source"
cd "$work/source"
if [[ ${1:-} == --rc3 ]]; then
  cp "$archive" "$work/site/opsydyn-effect-spectral.tgz"
else
  bun install --frozen-lockfile --ignore-scripts
  (cd packages/effect-spectral && bun pm pack --filename "$work/site/opsydyn-effect-spectral.tgz")
fi
cp qualification/consumer.json "$work/site/package.json"
cp qualification/bun.lock "$work/site/"
cd "$work/site"
echo "$sha256  opsydyn-effect-spectral.tgz" | shasum -a 256 -c -
if [[ ${1:-} == --rc3 ]]; then
  # Only replace the reviewed private integrity in the temporary consumer lock.
  node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const before = "sha512-joxBF8hIOX08ij/ChKIhX2Vk+DlkrUTQ7suDdah1CXl/RHkLGr6OBcwZB3MX6vUN91KQeYpxAXUBYV/SRi9nmQ==";
const after = "sha512-" + createHash("sha512").update(readFileSync("opsydyn-effect-spectral.tgz")).digest("base64");
const lock = readFileSync("bun.lock", "utf8");
assert.equal(lock.split(before).length, 2);
writeFileSync("bun.lock", lock.replace(before, after));
JS
fi
bun install --ignore-scripts --frozen-lockfile --cache-dir "$work/cache"
mkdir -p apps/dev-app apps/triangle-example docs/evidence
cp -R ../source/apps/dev-app/{src,test} apps/dev-app/
cp ../source/apps/triangle-example/profile.json apps/triangle-example/
cp ../source/docs/evidence/p10-conversation.json docs/evidence/
cp ../source/services.json .
cd apps/dev-app
export NODE_ENV=development PORT="${PORT:-43980}"
export PING_REPORT=test/fixtures/ping.json POSTCODES_PAIR=test/fixtures/invalid-service.json
export POSTCODES_REPORT=test/fixtures/consumer.json TRUST_REPORT=test/fixtures/blocked.json
export EXPLORATION_REPORT=test/fixtures/exploration.json
echo "Review http://127.0.0.1:$PORT/docs/quality with synthetic blocked evidence"
bun src/server.ts &
server=$!
stop_dashboard() {
  kill -TERM "$server" 2>/dev/null || true
  wait "$server" 2>/dev/null || true
  exit "$1"
}
trap 'stop_dashboard 130' INT
trap 'stop_dashboard 143' TERM
trap 'stop_dashboard 129' HUP
wait "$server"
