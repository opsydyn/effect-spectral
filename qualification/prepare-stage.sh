#!/usr/bin/env bash
# Called only after the private archive passes the existing archive checks.
set -euo pipefail
archive=$1
root=$2
work=$(mktemp -d)
cd "$work"
tar -xzf "$archive"
version=$(jq -er 'select(.private == true and .name == "@opsydyn/effect-spectral") | .version' package/package.json)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-rc\.[0-9]+$ ]] || exit 1
[[ "$version" == "$(jq -er '."packages/effect-spectral"' "$root/.release-please-manifest.json")" ]] || exit 1
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const file = "package/package.json";
const pkg = JSON.parse(readFileSync(file));
assert.equal(pkg.publishConfig, undefined);
delete pkg.private;
delete pkg.scripts;
delete pkg.devDependencies;
writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
const readme = readFileSync("package/README.md", "utf8");
const install = [
  "## Install",
  "",
  "This is a release candidate for Effect 4. The package exports ESM and TypeScript declarations.",
  "",
  "```sh",
  "bun add effect@4.2.1 " + pkg.name + "@" + pkg.version,
  "```",
  "",
  ""
].join("\n");
const next = readme.replace(/## Install the private candidate[\s\S]*?(?=## Standalone CLI)/, install);
assert.notEqual(next, readme);
assert.ok(!next.includes("opsydyn-effect-spectral.tgz"));
writeFileSync("package/README.md", next);
JS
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
"${npm_cli[@]}" stage publish "./$candidate" --offline --ignore-scripts --dry-run --access public --tag next --provenance --json > preview.json
integrity="sha512-$(openssl dgst -sha512 -binary "$candidate" | openssl base64 -A)"
jq -e --arg version "$version" --arg integrity "$integrity" '
  .["@opsydyn/effect-spectral"] |
  .name=="@opsydyn/effect-spectral" and .version==$version and .integrity==$integrity
' preview.json >/dev/null
mv "$candidate" "$archive"
