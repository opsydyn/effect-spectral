#!/usr/bin/env bash
set -euo pipefail
source_repo=$1
reference=$2
consumer=$PWD
root=$(cd "$(dirname "$0")/../.." && pwd)
revision=116fbf84aca879ced27f35020d56662d002f36cf
mkdir -p "$reference"
git -C "$source_repo" archive "$revision" package.json bun.lock apps/dev-app/package.json \
  packages/elysia-spectral/package.json packages/elysia-spectral/src | tar -xf - -C "$reference"
cd "$reference"
bun install --ignore-scripts --frozen-lockfile
cd packages/elysia-spectral
mkdir -p cli
cp "$consumer/cli/wire.ts" cli/wire.ts
cp "$root/qualification/parity/reference.test.ts.in" cli/reference.test.ts
echo "Elysia reference $revision"
"$root/node_modules/.bin/oxlint" --config "$root/oxlint.config.ts" --deny-warnings cli
"$root/node_modules/.bin/oxfmt" --config "$root/.oxfmtrc.json" --check cli
bun run tsc --module preserve --moduleResolution bundler --target es2024 --strict --noEmit \
  --allowImportingTsExtensions --skipLibCheck cli/*.ts
bun cli/reference.test.ts "$consumer"
