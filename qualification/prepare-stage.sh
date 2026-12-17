#!/usr/bin/env bash
# Called only after the private archive passes the existing archive checks.
set -euo pipefail
archive=$1
root=$2
work=$(mktemp -d)
cd "$work"
tar -xzf "$archive"
version=$(jq -er 'select(.private == true and .name == "@opsydyn/effect-spectral") | .version' package/package.json)
[[ "$version" =~ ^0\.1\.(0|[1-9][0-9]*)$ || "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-rc\.(0|[1-9][0-9]*)$ ]] || exit 1
if [[ "$version" != *-rc.* ]]; then
  heading=$(awk '/^## / { print; exit }' package/CHANGELOG.md)
  [[ "$heading" == "## $version "* && "${heading#* * }" =~ ^\([0-9]{4}-[0-9]{2}-[0-9]{2}\)$ ]] || exit 1
  if grep -q '^## Unreleased' package/CHANGELOG.md; then exit 1; fi
fi
jq -e --arg version "$version" '. == {"packages/effect-spectral": $version}' "$root/.release-please-manifest.json" >/dev/null

node --input-type=module - "$3" <<'JS'
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const file = "package/package.json";
const pkg = JSON.parse(readFileSync(file));
assert.equal(pkg.publishConfig, undefined);
const mode = process.argv[2];
assert.ok(mode === "--stage-rehearsal" || mode === "--stable-rehearsal");
if (mode === "--stable-rehearsal") pkg.version = pkg.version.split("-")[0];
delete pkg.private;
delete pkg.scripts;
delete pkg.devDependencies;
writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
const readme = readFileSync("package/README.md", "utf8");
const install = /^(npm install|bun add) @opsydyn\/effect-spectral@\d+\.\d+\.\d+ effect@4\.2\.1$/gm;
assert.deepEqual(Array.from(readme.matchAll(install), match => match[1]), ["npm install", "bun add"]);
writeFileSync("package/README.md", readme.replace(install, (_, command) =>
  command + " " + pkg.name + "@" + pkg.version + " effect@4.2.1"));
JS
version=$(jq -er .version package/package.json)
# Pin npm independently of the CLI bundled with Node.
curl --fail --silent --show-error --location https://registry.npmjs.org/npm/-/npm-11.21.3.tgz -o npm.tgz
echo 'ee5fc68e724c4bdba38db9d96d9c661d4e736e4be7001ae44d2fbbaa52159514  npm.tgz' | shasum -a 256 -c -
mkdir cli packed
tar -xzf npm.tgz -C cli --strip-components=1
npm_cli=(node "$work/cli/bin/npm-cli.js")
[[ "$("${npm_cli[@]}" --version)" == 11.21.3 ]] || exit 1
"${npm_cli[@]}" pack ./package --offline --ignore-scripts --silent
candidate="opsydyn-effect-spectral-$version.tgz"
tar -xzf "$candidate" -C packed
diff -qr package packed/package
diff -u <(tar -tzf "$archive" | LC_ALL=C sort) <(tar -tzf "$candidate" | LC_ALL=C sort)
# Keep the offline preview independent of registry metadata cached by npm view.
"${npm_cli[@]}" stage publish "./$candidate" --offline --cache "$work/preview-cache" --ignore-scripts --dry-run --access public --tag next --provenance --json > preview.json
integrity="sha512-$(openssl dgst -sha512 -binary "$candidate" | openssl base64 -A)"
jq -e --arg version "$version" --arg integrity "$integrity" '
  .["@opsydyn/effect-spectral"] |
  .name=="@opsydyn/effect-spectral" and .version==$version and .integrity==$integrity
' preview.json >/dev/null
mv "$candidate" "$archive"
