#!/usr/bin/env bash
# Rehearse a version change without editing the workspace or its reviewed lock.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source_dir="$root/packages/effect-spectral"
work=$(mktemp -d "${TMPDIR:-/tmp}/effect-spectral-version.XXXXXXXX")
echo "Version rehearsal $work"
cd "$work"
tar -xzf "$1"
cp -R "$source_dir/src" package/
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs"
const path = "package/package.json"
const pkg = JSON.parse(readFileSync(path))
pkg.version = pkg.version === "9.8.7-rc.2" ? "9.8.7-rc.3" : "9.8.7-rc.2"
writeFileSync(path,JSON.stringify(pkg))
JS
tar -tzf "$1" | tar -czf rehearsal.tgz -T -
check() {
  bash "$root/qualification/check-archive.sh" rehearsal.tgz "$1"
}
check package
if check "$source_dir" >mismatch.log 2>&1; then
  echo "Archive with mismatched version was accepted" >&2
  exit 1
fi
grep -Fq "Archive version differs from source manifest" mismatch.log
echo "Version rehearsal passed"
