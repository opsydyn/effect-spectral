#!/usr/bin/env bash
set -euo pipefail
postcodes=$(cd "$1" && pwd)
beta="$2"
stage=$PWD
mkdir -p "$beta"
git -C "$postcodes" archive dbaf17e32c19e94acd63d2f1c9f7f5958ada5f7b src/server/Api.ts src/Results.ts generated/PostcodesProduction.ts | tar -xf - -C "$beta"
cp -R "$beta/src" "$beta/generated" .
ln -s "$postcodes/node_modules" "$beta/node_modules"
(
 cd "$beta"
 [[ $(node -p 'require("./node_modules/effect/package.json").version') == 4.0.0-beta.101 ]]
 bun -e 'import {Api} from "./src/server/Api.ts"; import {OpenApi} from "effect/unstable/httpapi"; await Bun.write("beta.json",JSON.stringify(OpenApi.fromApi(Api)))'
 echo '951280b7493911fa7538df0110c322a3c1784ecc959ad9756caa136f65b0aabf  beta.json' | shasum -a 256 -c -
 cp beta.json "$stage/"
)
for file in src/server/Api.ts generated/PostcodesProduction.ts; do
 sed -e 's|effect/unstable/httpapi/|effect/http-api/|g' -e 's|effect/unstable/http/|effect/http/|g' -e 's|Schema.TaggedErrorClass|Schema.TaggedError|g' "$file" > "$file.tmp"
 mv "$file.tmp" "$file"
done
