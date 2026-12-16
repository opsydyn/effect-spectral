#!/usr/bin/env bash
# Source this from the fixture owner. Never accept a pre-existing cleanup root.
start_fixture() {
  case "$1" in
    consumer|review|pr) ;;
    *) return 2 ;;
  esac
  local base
  base=$(cd -P "${TMPDIR:-/tmp}" && pwd -P) || return 1
  work=$(mktemp -d "$base/effect-spectral-$1.XXXXXXXX") || return 1
  readonly work
  readonly fixture_kind="$1"
  trap 'clean_fixture_dependencies' EXIT
}

clean_fixture_dependencies() {
  local path actual
  local -a paths
  case "$fixture_kind" in
    consumer)
      paths=(cache update-cache consumer/node_modules beta/node_modules
        reference/node_modules reference/apps/dev-app/node_modules
        reference/packages/elysia-spectral/node_modules)
      ;;
    review|pr)
      local tree=source
      if [[ "$fixture_kind" == pr ]]; then
        tree=repo
        paths=(tools/node_modules)
      else
        paths=(cache site/node_modules)
      fi
      paths+=("$tree"/{node_modules,packages/effect-spectral/node_modules,apps/{dev-app,compat-api,triangle-example}/node_modules})
      ;;
  esac
  for path in "${paths[@]}"; do
    path="$work/$path"
    [[ -d "$path" && ! -L "$path" ]] || continue
    # A linked workspace ancestor must not redirect cleanup into another checkout.
    actual=$(cd -P "$path" && pwd -P) || continue
    [[ "$actual" == "$path" ]] || continue
    rm -rf -- "$path"
  done
}
