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
import { readFileSync, writeFileSync } from "node:fs"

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
assert.match(source.version,/^0\.1\.(0|[1-9]\d*)$/)
const patch = BigInt(source.version.split(".")[2])
assert.equal(candidate.version,"0.1."+(patch+1n),"Expected exactly the next patch")
assert.equal(read("release-please-config.json")["release-as"],undefined)
assert.deepEqual(JSON.parse(draft(manifest)),{"packages/effect-spectral":candidate.version})

// The npm-only releases have no Git tags. Drop the generated comparison link.
const previous = readFileSync(notes,"utf8")
const proposed = draft(notes)
const start = previous.indexOf("## "+source.version+" (")
assert.ok(start > 0 && previous[start-1] === "\n","Missing previous release")
const history = previous.slice(start)
assert.ok(proposed.endsWith(history),"Previous changelog changed")
const prefix = previous.slice(0,start)
assert.ok(proposed.startsWith(prefix),"Changed release highlights")

const entry = proposed.slice(prefix.length,-history.length)
const heading = /^## \[([^\]]+)\]\([^)]+\) (\(\d{4}-\d{2}-\d{2}\))$/m.exec(entry)
assert.equal(heading?.index,0,"Expected generated release heading")
assert.equal(heading[1],candidate.version,"Changelog version mismatch")
const body = entry.slice(heading[0].length).trim()
assert.ok(body && !/^## /m.test(body),"Expected one new changelog entry")

const highlights = prefix.replace(/^# Changelog\s*/,"").replace(/^## Unreleased\s*/,"").trim()
const sections = ["# Changelog","## "+candidate.version+" "+heading[2]]
if (highlights) sections.push("### Highlights",highlights)
sections.push(body,history)

writeFileSync(notes,sections.join("\n\n"))
JS
git restore --source="$proposal" -- packages/effect-spectral/package.json .release-please-manifest.json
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
