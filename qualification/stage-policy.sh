#!/usr/bin/env bash
set -euo pipefail
archive=$1
digest=$2
version=$3
ref=$4
[[ "$ref" == refs/heads/main ]] || exit 1
[[ "$version" =~ ^0\.1\.(0|[1-9][0-9]*)$ || "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-rc\.(0|[1-9][0-9]*)$ ]] || exit 1
jq -e --arg version "$version" '. == {"packages/effect-spectral": $version}' "$7" >/dev/null
[[ "$digest" =~ ^[0-9a-f]{64}$ ]] || exit 1
[[ "$(shasum -a 256 "$archive" | cut -d' ' -f1)" == "$digest" ]] || exit 1
jq -e '
  .name == "npm-stage" and .can_admins_bypass == false and
  .deployment_branch_policy.custom_branch_policies == true and
  .deployment_branch_policy.protected_branches == false and
  [.protection_rules[] | select(.type=="required_reviewers") |
    .reviewers[] | [.type, .reviewer.login]] == [["User","opsydyn"]]
' "$5" >/dev/null
jq -e '
  .total_count == 1 and
  [.branch_policies[] | [.type,.name]] == [["branch","main"]]
' "$6" >/dev/null
