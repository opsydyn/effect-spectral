#!/usr/bin/env bash
# Local single-package rehearsal. No GitHub client, remote writes or tags.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
source qualification/fixture.sh
start_fixture pr
echo "Release PR rehearsal $work"
mkdir "$work/repo"
git ls-files --cached --others --exclude-standard -z | tar -cf - --null -T - | tar -xf - -C "$work/repo"
(
  cd "$work/repo"
  git init -q -b main
  git add .
  git -c user.name=Rehearsal -c user.email=local@example.invalid commit -qm 'Local main fixture'
)
npm install --prefix "$work/tools" --ignore-scripts --no-audit --no-fund release-please@17.12.0 ajv@8.18.0 ajv-formats@3.0.1
node - "$work/repo" "$work/tools" <<'JS'
const assert = require("node:assert/strict")
const {readFileSync, writeFileSync, existsSync} = require("node:fs")
const {execFileSync} = require("node:child_process")

const load = require("node:module").createRequire(process.argv[3]+"/package.json")
const {Manifest,VERSION,configSchema,manifestSchema} = load("release-please")
const ajv = load("ajv-formats")(new (load("ajv"))({strict:false}))
const read = file => readFileSync(file,"utf8")
const git = (...args) => execFileSync("git",args,{encoding:"utf8"}).trim()
const dir = "packages/effect-spectral"
const config = JSON.parse(read("release-please-config.json"))
const original = JSON.parse(read(dir+"/package.json"))
assert.equal(VERSION,"17.12.0")
const versions=JSON.parse(read(".release-please-manifest.json"))
assert.ok(ajv.validate(configSchema,config),ajv.errorsText())
assert.ok(ajv.validate(manifestSchema,versions),ajv.errorsText())
assert.deepEqual(Object.keys(config.packages),[dir])
assert.equal(config["include-component-in-tag"],false)
assert.equal(config["skip-github-release"],true)
assert.equal(config["release-as"],undefined)
assert.ok(!config.prerelease)
assert.equal(versions[dir],original.version)

async function* empty() {}

const github = {
  repository:{owner:"opsydyn",repo:"effect-spectral",defaultBranch:"main"},
  getFileJson:async path=>JSON.parse(read(path)),
  getFileContentsOnBranch:async path=>({parsedContent:read(path)}),
  tagIterator:empty,releaseIterator:empty,
  async *mergeCommitIterator(){
    const history=git("rev-list","--first-parent","HEAD").split("\n")
    assert.ok(history.includes(config["bootstrap-sha"]),"Full history through bootstrap required")
    assert.equal(config["bootstrap-sha"],git("log","-1","--first-parent","--format=%H","--",".release-please-manifest.json"),"Stale release boundary")
    for(const sha of history){
      yield {sha,message:git("show","-s","--format=%B",sha),
        files:git("diff-tree","--no-commit-id","--name-only","-r","--first-parent","-m",sha).split("\n")}
    }
  }
}

async function rehearse(){
  const manifest=await Manifest.fromManifest(github,"main")
  const prs=await manifest.buildPullRequests()
  assert.equal(prs.length,1)
  const [pr]=prs
  assert.equal(pr.draft,true)
  assert.equal(pr.headRefName,"release-please--branches--main--components--effect-spectral")
  const workflow=read(".github/workflows/release-please.yml")
  assert.ok(workflow.includes("refs/heads/"+pr.headRefName))
  assert.ok(workflow.includes("skip-github-release: true"))
  const paths=[]
  for(const {path,updater,createIfMissing} of pr.updates){
    if(!existsSync(path)&&!createIfMissing) continue
    const before=existsSync(path)?read(path):undefined
    const after=updater.updateContent(before)
    if(after===before)continue
    assert.ok([dir+"/package.json",dir+"/CHANGELOG.md",".release-please-manifest.json"].includes(path),path)
    paths.push(path)
    writeFileSync(process.argv[2]+"/"+path,after)
  }
  assert.equal(paths.length,3)
  const proposed=file=>read(process.argv[2]+"/"+file)
  const pkg=JSON.parse(proposed(dir+"/package.json"))
  assert.notEqual(pkg.version,original.version)
  assert.equal(pkg.version,"0.1."+(BigInt(original.version.split(".")[2])+1n))
  assert.deepEqual(pkg,{...original,version:pkg.version})
  assert.equal(JSON.parse(proposed(".release-please-manifest.json"))[dir],pkg.version)
  const notes=proposed(dir+"/CHANGELOG.md")
  assert.ok(notes.includes("## ["+pkg.version+"]("))
  assert.ok(notes.includes("align native Effect Problem Details"))
  assert.ok(notes.includes("pin registry artifacts"))
  assert.ok(notes.includes("First private release candidate"))
  console.log(pr.title.toString(),paths)
  const previous = read(dir+"/CHANGELOG.md")
  assert.ok(notes.endsWith(previous.slice(previous.indexOf("## "+original.version+" ("))))
}

rehearse().catch(error=>{console.error(error);process.exitCode=1})
JS

cd "$work/repo"
unset MOON_WORKSPACE_ROOT MOON_PROJECT_ROOT MOON_PROJECT_ID MOON_TASK_ID MOON_TARGET
git add .
proposal=$(git -c user.name=Rehearsal -c user.email=local@example.invalid commit-tree "$(git write-tree)" -p HEAD -m 'Draft fixture')
printf '\n' >>README.md
git add README.md
unexpected=$(git -c user.name=Rehearsal -c user.email=local@example.invalid commit-tree "$(git write-tree)" -p HEAD -m 'Unexpected file fixture')
git restore --source=HEAD --staged --worktree .
if bash qualification/prepare-release.sh "$unexpected" >"$work/negative.log" 2>&1; then
  echo "Unexpected draft file accepted" >&2
  exit 1
fi
grep -q README.md "$work/negative.log"
echo "Rejected unexpected draft file"
# A consistent manifest and package still cannot skip a patch.
git restore --source="$proposal" --worktree --staged -- .
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs"

const file = "packages/effect-spectral/package.json"
const pkg = JSON.parse(readFileSync(file,"utf8"))
const version = "0.1."+(BigInt(pkg.version.split(".")[2])+1n)
writeFileSync(file,JSON.stringify({...pkg,version}))
writeFileSync(".release-please-manifest.json",JSON.stringify({"packages/effect-spectral":version}))
JS
git add .
skipped=$(git -c user.name=Rehearsal -c user.email=local@example.invalid commit-tree "$(git write-tree)" -p HEAD -m 'Skipped patch fixture')
git restore --source=HEAD --staged --worktree .
if bash qualification/prepare-release.sh "$skipped" >"$work/skipped.log" 2>&1; then
  echo "Skipped patch accepted" >&2
  exit 1
fi
grep -q "Expected exactly the next patch" "$work/skipped.log"
echo "Rejected skipped patch"
bash qualification/prepare-release.sh "$proposal"
candidate=$(cat .git/qualified-release)
git diff --stat HEAD "$candidate"
printf '%s\n' .release-please-manifest.json bun.lock packages/effect-spectral/{CHANGELOG.md,package.json} qualification/bun.lock > "$work/expected"
git diff --name-only HEAD "$candidate" > "$work/actual"
diff -u "$work/expected" "$work/actual"
git switch --detach "$candidate"
if grep -q '^## Unreleased' packages/effect-spectral/CHANGELOG.md; then exit 1; fi
version=$(jq -er '."packages/effect-spectral"' .release-please-manifest.json)
grep -Fq "## $version (" packages/effect-spectral/CHANGELOG.md
bun moon run root:package-check
bun moon run root:rehearse-stage
git diff --exit-code HEAD --
file=reports/npm-stage/opsydyn-effect-spectral.tgz
tar -xOf "$file" package/package.json | jq -e --arg version "$version" '
  .version==$version and .peerDependencies.effect=="^4.2.1" and
  .private==null and .scripts==null and .publishConfig==null' >/dev/null
tar -xOf "$file" package/CHANGELOG.md | cmp - packages/effect-spectral/CHANGELOG.md
mkdir -p "$root/reports"
out=$(mktemp -d "$root/reports/stable-proposal.XXXXXXXX")
git diff HEAD~2 HEAD > "$out/proposal.patch"
cp "$file" "$out/opsydyn-effect-spectral-$version.tgz"
cp packages/effect-spectral/CHANGELOG.md "$out/"
shasum -a 256 "$out/opsydyn-effect-spectral-$version.tgz"
