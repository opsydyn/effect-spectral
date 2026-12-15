#!/usr/bin/env bash
set -euo pipefail
jq -r --arg sha "$TRUST_BASE" --arg repo "$GITHUB_REPOSITORY" '
  [.workflow_runs[] | select(
    .head_branch == "main" and .head_sha == $sha and
    .head_repository.full_name == $repo and .conclusion == "success" and
    (.event == "push" or .event == "workflow_dispatch") and
    (.id | type == "number")
  )][0].id // empty'
