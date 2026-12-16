#!/usr/bin/env bash
# Run on a clean, trusted main checkout. Only import data from the draft.
set -euo pipefail
cd "$(dirname "$0")/.."
proposal=$(git rev-parse --verify "$1^{commit}")
git diff --quiet HEAD --
git merge-base --is-ancestor HEAD "$proposal"
node --input-type=module - "$proposal" <<'JS'
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
const sha = process.argv[2]
const git = (...args) => execFileSync("git", args, {encoding:"utf8"})
const pkg = "packages/effect-spectral/package.json"
const manifest = ".release-please-manifest.json"
const notes = "packages/effect-spectral/CHANGELOG.md"
const expected = [pkg,manifest,notes].sort()
assert.deepEqual(git("diff","--name-only","HEAD",sha).trim().split("\n").sort(),expected)
for (const file of expected) assert.match(git("ls-tree",sha,"--",file),/^100644 blob /)
const read = file => JSON.parse(readFileSync(file,"utf8"))
const draft = file => git("show",sha+":"+file)
const source = read(pkg)
assert.equal(source.private,true)
assert.deepEqual(read(manifest),{"packages/effect-spectral":source.version})
const candidate = JSON.parse(draft(pkg))
assert.deepEqual(candidate,{...source,version:candidate.version})
assert.equal(source.version,"0.1.0-rc.3")
assert.equal(candidate.version,"0.1.0")
assert.equal(read("release-please-config.json")["release-as"],candidate.version)
assert.notEqual(candidate.version,source.version)
assert.deepEqual(JSON.parse(draft(manifest)),{"packages/effect-spectral":candidate.version})
assert.match(draft(notes),/^## \[0\.1\.0\]\(/m)
JS
git restore --source="$proposal" -- packages/effect-spectral/{package.json,CHANGELOG.md} .release-please-manifest.json
# Keep the hand-written highlights under the new generated release heading.
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs"
const path = "packages/effect-spectral/CHANGELOG.md"
const notes = readFileSync(path,"utf8")
// The npm-only RC has no Git tag. Avoid linking to a nonexistent comparison.
const grouped = notes.replace(/^## Unreleased\n([\s\S]*?)^## \[0\.1\.0\]\([^)]+\) (\(\d{4}-\d{2}-\d{2}\))$/m,
  (_,highlights,date) => "## 0.1.0 "+date+"\n\n### Highlights\n\n"+highlights.trim())
if (grouped === notes) throw new Error("Missing 0.1.0 heading or release highlights")
writeFileSync(path,grouped)
JS
bun install --lockfile-only --ignore-scripts
bun install --frozen-lockfile
bun run oxfmt --write packages/effect-spectral/{package.json,CHANGELOG.md} .release-please-manifest.json
# The convenience refresh task is local-only. Pass the explicit flag to the CI target.
bun moon run root:qualify -- --refresh-lock
git diff --quiet HEAD -- qualification/bun.lock && { echo "Candidate integrity did not change" >&2; exit 1; }
bun install --frozen-lockfile
bun run format:check
git add -- packages/effect-spectral/{package.json,CHANGELOG.md} .release-please-manifest.json bun.lock qualification/bun.lock
git diff --cached --check
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree \
  "$(git write-tree)" -p "$proposal" -m 'chore: qualify private release candidate and refresh Bun locks' >.git/qualified-release
