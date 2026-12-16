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
archive="$stage/opsydyn-effect-spectral.tgz"
(cd packages/effect-spectral && bun pm pack --filename "$archive")
cd "$stage"
node --version
bun --version
[[ $(node --version) == v24.15.0 && $(bun --version) == 1.4.4 ]] || {
  echo "Use Node 24.15.0 and Bun 1.4.4 from .prototools" >&2
  exit 2
}
bash "$root/qualification/check-archive.sh" ./*.tgz "$root/packages/effect-spectral"
bash "$root/qualification/check-version.sh" "$archive"
case ${1:-} in
  --stage-rehearsal) output=npm-stage ;;
  --stable-rehearsal) output=stable-rehearsal ;;
  *) output="" ;;
esac
if [[ -n "$output" ]]; then
  # Bind the input to the reviewed private lock. Change only the isolated
  # consumer's tarball integrity before the frozen install below.
  integrity() { openssl dgst -sha512 -binary "$archive" | openssl base64 -A; }
  before=$(integrity)
  version=$(jq -er .version "$root/packages/effect-spectral/package.json")
  if [[ "$1" == --stable-rehearsal ]]; then version=${version%-rc.*}; fi
  bash "$root/qualification/prepare-stage.sh" "$archive" "$root" "$1"
  node --input-type=module - "$before" "$(integrity)" <<'JS'
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const [before, after] = process.argv.slice(2).map(hash => "sha512-" + hash);
const lock = readFileSync("bun.lock", "utf8");
assert.notEqual(before, after);
assert.equal(lock.split(before).length, 2, "Unrecognised private archive");
writeFileSync("bun.lock", lock.replace(before, after));
JS
fi
shasum -a 256 "$archive"
if [[ ${1:-} == --refresh-lock ]]; then
  bun update @opsydyn/effect-spectral --lockfile-only --ignore-scripts --cache-dir "$work/update-cache"
fi
# A local tarball can change without a version change. Never reuse a prior installation.
bun install --ignore-scripts --frozen-lockfile --cache-dir "$work/cache"
diff -qr "$root/packages/effect-spectral/dist" node_modules/@opsydyn/effect-spectral/dist
if [[ -n "$output" ]]; then
  bash "$root/qualification/check-onboarding.sh" "$version"
fi
# Execute the exact examples shipped to consumers, without workspace resolution.
awk '/^```ts$/ { code=1; next } /^```$/ { code=0 } code' node_modules/@opsydyn/effect-spectral/README.md > example.ts
cat >> example.ts <<'EOF'
import assert from "node:assert/strict"
assert.equal(report.findings.length, 3)
assert.equal(checked.passed, true)
assert.equal(checked.findings.length, 0)
assert.equal(publication.findings.length, 1)
assert.equal(publication.findings[0]?.code, "effect-group-description")
assert.equal(publication.passed, true)
assert.ok(qualityRoutes)
assert.equal(observedProblem.status, 404)
assert.equal(observedProblem.mediaType, "application/problem+json")
assert.deepEqual(decodedProblem, { type: "about:blank", title: "Not Found", status: 404 })
import { HttpRouter } from "effect/http"
const dashboard = HttpRouter.toWebHandler(evidenceRoutes, {disableLogger:true})
const snapshot = await dashboard.handler(new Request("http://localhost/docs/quality.json"))
const quality = await snapshot.json()
assert.deepEqual(quality.runtime,{state:"ready",evidence:sampleEvidence})
assert.deepEqual(quality.report,publication)
const page = await dashboard.handler(new Request("http://localhost/docs/quality"))
assert.match(await page.text(), /WebSocket subscription/)
await dashboard.dispose()
assert.equal(observed.status,204)
assert.equal(observed.mediaType,null)
assert.equal(conversation.state,"closed")
assert.deepEqual(conversation.messages,{client:1,server:1})
assert.deepEqual(conversation.closeCodes,{client:1000,server:1000})
assert.ok(localRoutes)
assert.equal(local.passed, false)
assert.deepEqual(local.findings.map(f => [f.code, f.pointer]), [["library.version", "/paths/~1tracks/get"]])
assert.deepEqual(local.policy.custom, [{id:"library.version",severity:"error"}])
const comparison = await Effect.runPromise(HttpApiSpectral.compare(document, structuredClone(document)))
assert.deepEqual(comparison.changes, [])
EOF
bun run tsc --module nodenext --target es2024 --strict --noEmit example.ts
bun example.ts
node example.ts
echo "Packed README passed on Bun and Node"
bash "$root/qualification/check-cli.sh" "$root"
bash "$root/qualification/check-triangle.sh" "$root"
if [[ ${1:-} == --postcodes-evidence ]]; then
  consumer=$(cd "${POSTCODES_ROOT:-$root/../postcodesio-effect-client}" && pwd)
  # Only run against a trusted local checkout. Keep the producer independent of the tarball.
  (cd "$consumer" && unset GITHUB_SHA && bun run trust:check)
  cp "$consumer/reports/triangle.json" postcode.json
  mkdir -p src/server generated
  cp "$consumer/src/server/Api.ts" src/server/
  cp "$consumer/src/Results.ts" src/
  cp "$consumer/generated/PostcodesProduction.ts" generated/
  cp "$root/qualification/cli/postcodes-evidence.test.ts.in" cli/postcodes-evidence.test.ts
  "$root/node_modules/.bin/oxlint" --config "$root/oxlint.config.ts" --deny-warnings cli
  "$root/node_modules/.bin/oxfmt" --config "$root/.oxfmtrc.json" --check cli
  bun run tsc --module preserve --moduleResolution bundler --target es2024 --strict --noEmit --resolveJsonModule --allowImportingTsExtensions cli/postcodes-evidence.test.ts
  for runtime in node bun; do
    "$runtime" node_modules/.bin/effect-spectral evidence postcode.json
    "$runtime" cli/postcodes-evidence.test.ts
  done
  echo 'Postcodes.io evidence and dashboard verified on Bun and Node'
  exit 0
fi
if [[ ${1:-} == --refresh-lock ]]; then
  (cd "$root" && bun install --lockfile-only --ignore-scripts)
  cp bun.lock "$root/qualification/bun.lock"
  echo "Review both lockfile diffs before committing."
  exit 0
fi
if [[ ${1:-} == --package-only ]]; then
  exit 0
fi

cp "$root/qualification/cli/wire.ts.in" cli/wire.ts
cp "$root/qualification/cli/response.test.ts.in" cli/response.test.ts
cp "$root/qualification/cli/transport.test.ts.in" cli/transport.test.ts
cp "$root/qualification/cli/problem.test.ts.in" cli/problem.test.ts
cp "$root/qualification/cli/status.test.ts.in" cli/status.test.ts
cp "$root/apps/compat-api/src/api.ts" http.ts
cp "$root/apps/compat-api/baseline/status-v1.json" baseline.json
shasum -a 256 baseline.json
case ${1:-} in
  --music)
    cp "$root/qualification/cli/music.test.ts.in" cli/music.test.ts
    git -C "${MLEKO_ROOT:-$root/../widmo}" show "6c6278e94126b90d0321e86503416ea3e5b3be2b:packages/opensubsonic-effect/src/generated/httpapi.ts" > httpapi.ts
    ;;
  --postcodes)
    cp "$root/qualification/cli/postcodes-codecs.test.ts.in" cli/postcodes-codecs.test.ts
    cp "$root/qualification/cli/postcodes-closed.test.ts.in" cli/postcodes-closed.test.ts
    cp "$root/qualification/cli/postcodes.test.ts.in" cli/postcodes.test.ts
    bash "$root/qualification/postcodes.sh" "${POSTCODES_ROOT:-$root/../postcodesio-effect-client}" "$work/beta"
    ;;
  --stage-rehearsal|--stable-rehearsal|--parity|"") ;;
  *) exit 2 ;;
esac
"$root/node_modules/.bin/oxlint" --config "$root/oxlint.config.ts" --deny-warnings cli
"$root/node_modules/.bin/oxfmt" --config "$root/.oxfmtrc.json" --check cli
"$root/node_modules/.bin/fallow" dead-code cli --fail-on-issues --fail-on-parse-error
"$root/node_modules/.bin/fallow" dead-code --unused-deps --unlisted-deps --fail-on-issues --fail-on-parse-error
typecheck=(--module preserve --moduleResolution bundler --target es2024 --strict --noEmit --allowImportingTsExtensions)
bun run tsc "${typecheck[@]}" cli/*.ts
bun run status
bun cli/problem.test.ts
bun cli/response.test.ts
bun cli/transport.test.ts
case ${1:-} in
  --parity)
    bash "$root/qualification/parity/run.sh" "${ELYSIA_ROOT:-$root/../elysia-spectral}" "$work/reference"
    ;;
  --music) bun run music; node cli/music.test.ts ;;
  --postcodes)
    # The historical lockfile has no Bun declarations. Share only the harness types.
    bun run tsc "${typecheck[@]}" --typeRoots "$stage/node_modules/@types" --types bun "$work/beta/cli/postcodes-codecs.test.ts"
    replay_postcodes() {
      bun cli/postcodes-codecs.test.ts candidate "$1"
      (cd "$work/beta" && bun cli/postcodes-codecs.test.ts beta "$1")
    }
    replay_postcodes original
    bun cli/postcodes.test.ts
    if [[ ${POSTCODES_REPLAY_CLOSED:-0} == 1 ]]; then
      cp "${POSTCODES_ROOT:-$root/../postcodesio-effect-client}/generated/PostcodesProduction.ts" generated/
      replay_postcodes closed
      bun cli/postcodes-closed.test.ts
    fi
    ;;
esac

if [[ -n "$output" ]]; then
  mkdir -p "$root/reports/$output"
  cp "$archive" "$root/reports/$output/opsydyn-effect-spectral.tgz"
  shasum -a 256 "$root/reports/$output/opsydyn-effect-spectral.tgz"
fi
