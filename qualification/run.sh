#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
node_bin=$(node -p process.execPath)
bun_bin=$(bun -e 'console.log(process.execPath)')
export PATH="$(dirname "$bun_bin"):$(dirname "$node_bin"):$PATH"
work=$(mktemp -d "${TMPDIR:-/tmp}/effect-spectral-consumer.XXXXXXXX")
stage="$work/consumer"
echo "Isolated consumer $stage"
mkdir -p "$stage/cli"
cp qualification/consumer.json "$stage/package.json"
cp qualification/bun.lock "$stage/"
for name in music status; do
  cp "qualification/cli/$name.test.ts.in" "$stage/cli/$name.test.ts"
done

music=6c6278e94126b90d0321e86503416ea3e5b3be2b
status=3a2c87392796adba94b56753270c2096da656d62
git -C "${MLEKO_ROOT:-../widmo}" show "$music:packages/opensubsonic-effect/src/generated/httpapi.ts" > "$stage/httpapi.ts"
for file in http httpContract; do
  git -C "${ROSTERIUM_ROOT:-../40k-builder}" show "$status:apps/mcp/src/$file.ts" > "$stage/$file.ts"
done
# Expose the service's private contract and enable the built-in OpenAPI route only in this copy.
sed 's/HttpApiBuilder.layer(api)/HttpApiBuilder.layer(api, { openapiPath: "\/openapi.json" })/' "$stage/http.ts" > "$stage/routes.ts"
printf '\nexport { api }\n' >> "$stage/routes.ts"
mv "$stage/routes.ts" "$stage/http.ts"
(cd packages/effect-spectral && bun pm pack --destination "$stage")
cd "$stage"
node --version
bun --version
[[ $(node --version) == v24.15.0 && $(bun --version) == 1.4.4 ]] || {
  echo "Use Node 24.15.0 and Bun 1.4.4 from .prototools" >&2
  exit 2
}
shasum -a 256 *.tgz httpapi.ts http.ts httpContract.ts
# A local tarball can change without a version change. Never reuse a prior installation.
bun install --ignore-scripts --frozen-lockfile --cache-dir "$work/cache"
diff -qr "$root/packages/effect-spectral/dist" node_modules/@opsydyn/effect-spectral/dist
"$root/node_modules/.bin/oxlint" --config "$root/oxlint.config.ts" --deny-warnings cli
"$root/node_modules/.bin/oxfmt" --config "$root/.oxfmtrc.json" --check cli
"$root/node_modules/.bin/fallow" dead-code cli --fail-on-issues --fail-on-parse-error
"$root/node_modules/.bin/fallow" dead-code --unused-deps --unlisted-deps --fail-on-issues --fail-on-parse-error
bun run tsc --module preserve --moduleResolution bundler --target es2024 --strict --noEmit --allowImportingTsExtensions cli/*.ts
bun run status
bun run music
node cli/music.test.ts
