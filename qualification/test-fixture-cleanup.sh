#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
helper=$PWD/qualification/fixture.sh
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
export TMPDIR="$scratch"
mkdir -p "$scratch/outside/elysia-spectral/node_modules"
touch "$scratch/outside/elysia-spectral/node_modules/keep"
touch "$scratch/outside/keep"

for kind in consumer review pr; do
  for expected in 0 7; do
    result=0
    bash -eu -c '
      source "$1"
      start_fixture "$2"
      echo "$work" > "$TMPDIR/path"
      cd "$work"
      mkdir -p cache update-cache consumer/node_modules reference/apps/dev-app/node_modules \
        site/node_modules source/packages/effect-spectral/node_modules repo/node_modules tools/node_modules
      mkdir beta
      ln -s "$TMPDIR/outside" beta/node_modules
      ln -s "$TMPDIR/outside" reference/packages
      touch consumer/bun.lock consumer/archive.tgz consumer/result.json
      exit "$3"
    ' bash "$helper" "$kind" "$expected" || result=$?
    test "$result" -eq "$expected"
    work=$(cat "$scratch/path")
    test -f "$work/consumer/bun.lock"
    test -f "$work/consumer/archive.tgz"
    test -f "$work/consumer/result.json"
    test -L "$work/beta/node_modules"
    test -f "$scratch/outside/keep"
    test -f "$scratch/outside/elysia-spectral/node_modules/keep"
    case "$kind" in
      consumer) paths=(cache update-cache consumer/node_modules reference/apps/dev-app/node_modules) ;;
      review) paths=(cache site/node_modules source/packages/effect-spectral/node_modules) ;;
      pr) paths=(repo/node_modules tools/node_modules) ;;
    esac
    for path in "${paths[@]}"; do test ! -e "$work/$path"; done
  done
done
echo "Fixture cleanup passed"
