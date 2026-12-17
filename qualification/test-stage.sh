#!/usr/bin/env bash
# Offline checks for the boundary between preparation and the protected job.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
printf 'reviewed bytes' > "$work/package.tgz"
digest=$(shasum -a 256 "$work/package.tgz" | cut -d' ' -f1)
cat > "$work/environment.json" <<'JSON'
{"name":"npm-stage","can_admins_bypass":false,"protection_rules":[{"type":"required_reviewers","reviewers":[{"type":"User","reviewer":{"login":"opsydyn"}}]}],"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
echo '{"total_count":1,"branch_policies":[{"name":"main","type":"branch"}]}' > "$work/branches.json"

check() {
  bash qualification/stage-policy.sh "$work/package.tgz" "$1" "$2" "$3" "$work/environment.json" "$work/branches.json" "$work/manifest.json"
}

reject() {
  if check "$@" >/dev/null 2>&1; then
    echo "Unsafe request accepted: $*" >&2
    exit 1
  fi
}

# A future patch cannot be staged against the current release manifest.
echo '{"packages/effect-spectral":"0.1.0"}' > "$work/manifest.json"
reject "$digest" 0.1.1 refs/heads/main

for invalid in 0.1.01 0.2.0 1.0.0 0.1.0-beta.1 0.1.0-rc.01 0.1.0+build; do
  printf '{"packages/effect-spectral":"%s"}\n' "$invalid" > "$work/manifest.json"
  reject "$digest" "$invalid" refs/heads/main
done

for version in 0.1.0-rc.2 0.1.0 0.1.1; do
  printf 'reviewed bytes' > "$work/package.tgz"
  echo '{"packages/effect-spectral":"0.1.0-rc.3"}' > "$work/manifest.json"
  reject "$digest" "$version" refs/heads/main
  printf '{"packages/effect-spectral":"%s"}\n' "$version" > "$work/manifest.json"
  check "$digest" "$version" refs/heads/main
  reject "$(printf '%064d' 0)" "$version" refs/heads/main
  reject "" "$version" refs/heads/main
  reject "$digest" "$version" refs/tags/main
  reject "$digest" "$version" refs/heads/topic
  cp "$work/environment.json" "$work/original.json"
  jq '.can_admins_bypass=true' "$work/original.json" > "$work/environment.json"
  reject "$digest" "$version" refs/heads/main
  jq '.protection_rules[0].reviewers[0].reviewer.login="other"' "$work/original.json" > "$work/environment.json"
  reject "$digest" "$version" refs/heads/main
  jq '.protection_rules=[]' "$work/original.json" > "$work/environment.json"
  reject "$digest" "$version" refs/heads/main
  cp "$work/original.json" "$work/environment.json"
  mv "$work/branches.json" "$work/original-branches.json"
  jq '.total_count=2' "$work/original-branches.json" > "$work/branches.json"
  reject "$digest" "$version" refs/heads/main
  jq '.branch_policies[0].type="tag"' "$work/original-branches.json" > "$work/branches.json"
  reject "$digest" "$version" refs/heads/main
  cp "$work/original-branches.json" "$work/branches.json"
  printf 'changed' >> "$work/package.tgz"
  reject "$digest" "$version" refs/heads/main
done
echo 'Stage boundary checks passed'
