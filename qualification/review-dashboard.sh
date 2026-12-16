#!/usr/bin/env bash
# Local reviewer session, pinned to the P15.3 draft and its hosted package digest.
set -euo pipefail
cd "$(dirname "$0")/.."
revision=d73541a3f466aa41ffa5ef1072247d6c38c299a5
sha256=542a8c2bf574dc54dca19ad162830da5f594ecb54ac40e84ca3ab39dfc569263
if ! git cat-file -e "$revision^{commit}" 2>/dev/null; then
  git fetch --no-tags origin "$revision"
fi
work=$(mktemp -d "${TMPDIR:-/tmp}/effect-spectral-review.XXXXXXXX")
echo "Review directory $work"
mkdir -p "$work/source" "$work/site"
git archive "$revision" | tar -xf - -C "$work/source"
cd "$work/source"
bun install --frozen-lockfile --ignore-scripts
(cd packages/effect-spectral && bun pm pack --filename "$work/site/opsydyn-effect-spectral.tgz")
cp qualification/consumer.json "$work/site/package.json"
cp qualification/bun.lock "$work/site/"
cd "$work/site"
echo "$sha256  opsydyn-effect-spectral.tgz" | shasum -a 256 -c -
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
exec bun src/server.ts
