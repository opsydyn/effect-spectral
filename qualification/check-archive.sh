#!/usr/bin/env bash
set -euo pipefail
archive=$1
source_dir=$2
expected() {
  printf 'package/%s\n' package.json README.md LICENSE CHANGELOG.md bin/effect-spectral.js
  printf 'package/dist/consumer/%s\n' triangle.yml registry.ts profile.json services.json triangle-v1.schema.json src/{service,server,collect,smoke}.ts
  for source in "$source_dir"/src/*.ts; do
    name=$(basename "$source" .ts)
    printf 'package/dist/%s\n' "$name.js" "$name.d.ts"
  done
}
export LC_ALL=C
diff -u <(expected | sort) <(tar -tzf "$archive" | sort)
tar -xOf "$archive" package/package.json | node --input-type=module -e '
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const pkg = JSON.parse(readFileSync(0, "utf8"))
assert.equal(pkg.name, "@opsydyn/effect-spectral")
assert.equal(pkg.version, "0.1.0-rc.1")
assert.equal(pkg.private, true)
assert.ok(pkg.description)
assert.equal(pkg.license, "MIT")
assert.equal(pkg.author, "Alan P Currie")
assert.equal(pkg.type, "module")
assert.deepEqual(pkg.bin, { "effect-spectral": "./bin/effect-spectral.js" })
assert.equal(pkg.types, pkg.exports.types)
assert.equal(pkg.main, pkg.exports.import)
assert.equal(pkg.peerDependencies.effect, "^4.2.1")
assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["@effect/platform-node-shared", "@stoplight/spectral-core", "@stoplight/spectral-ref-resolver"])
assert.equal(pkg.dependencies["@effect/platform-node-shared"], "4.2.1")
'
tar -xOf "$archive" package/LICENSE | cmp - "$source_dir/LICENSE"
grep -Fxq 'Copyright (c) 2026 Alan P Currie' "$source_dir/LICENSE"
tar -xOf "$archive" package/bin/effect-spectral.js | cmp - "$source_dir/bin/effect-spectral.js"
