#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../packages/effect-spectral"
mkdir -p dist/consumer/src
cp ../../apps/triangle-example/src/{collect,service,server,smoke}.ts dist/consumer/src/
cp ../../apps/dev-app/src/trust/registry.ts ../../apps/triangle-example/{profile,services}.json ../../.moon/tasks/triangle.yml dist/consumer/
node bin/effect-spectral.js evidence-schema >dist/consumer/triangle-v1.schema.json
