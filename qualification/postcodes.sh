#!/usr/bin/env bash
set -euo pipefail
postcodes=$(cd "$1" && pwd)
beta="$2"
stage=$PWD
before=3679d93388e91d082115cd146656a62c01eb320f
after=d862545ef52620ffb56154842e66060c06140b3f
sources=(src/server/Api.ts src/Results.ts generated/PostcodesProduction.ts)
mkdir -p "$beta/cli" control

# Resolve each side against its own runtime, independently of the checkout's node_modules.
git -C "$postcodes" archive "$before" package.json bun.lock test/helpers/fixtures.ts "${sources[@]}" | tar -xf - -C "$beta"
git -C "$postcodes" archive "$after" "${sources[@]}" | tar -xf - -C "$stage"
cp cli/postcodes-codecs.test.ts "$beta/cli/"
(
 cd "$beta"
 bun install --frozen-lockfile --ignore-scripts
 node -e 'require("node:assert/strict").equal(require("./node_modules/effect/package.json").version,"4.0.0-beta.101")'
 bun -e 'import {Api} from "./src/server/Api.ts"; import {OpenApi} from "effect/unstable/httpapi"; await Bun.write("beta.json",JSON.stringify(OpenApi.fromApi(Api)))'
 echo '951280b7493911fa7538df0110c322a3c1784ecc959ad9756caa136f65b0aabf  beta.json' | shasum -a 256 -c -
 bun -e 'import {productionPostcodeResult as postcode, outcodeResponse, placeResponse} from "./test/helpers/fixtures.ts"; await Bun.write("examples.json",JSON.stringify({postcode,outcode:outcodeResponse.result,place:placeResponse.result}))'
 cp beta.json examples.json "$stage/"
)
# Preserve the P7 control using the old generator output with only the API spelling adapted.
cp -R "$beta/src" "$beta/generated" control/
for file in control/src/server/Api.ts control/generated/PostcodesProduction.ts; do
  sed -e 's|effect/unstable/httpapi/|effect/http-api/|g' -e 's|effect/unstable/http/|effect/http/|g' -e 's|Schema.TaggedErrorClass|Schema.TaggedError|g' "$file" > "$file.tmp"
  mv "$file.tmp" "$file"
done
node -e 'require("node:assert/strict").equal(require("./node_modules/effect/package.json").version,"4.2.1")'
bun -e 'import {Api} from "./src/server/Api.ts"; import {OpenApi} from "effect/http-api"; await Bun.write("candidate.json",JSON.stringify(OpenApi.fromApi(Api)))'
echo '853babff4ff1cbad3e77159e222adc189c42960f06278d6e2c337cadb106282a  candidate.json' | shasum -a 256 -c -
