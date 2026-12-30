#!/usr/bin/env bash
# The deployment fork has no management token. Verify the trusted team's
# linked-schema job for this exact Git tree, including merged PR contents.
set -euo pipefail
team=FermIQDataTeam/Sensory-Platform
tree=$(git rev-parse 'HEAD^{tree}')
branch="codex/verify-$tree"
base="repos/$team/actions"
for attempt in {1..12}; do
  run=$(gh api "$base/runs?branch=$branch&event=push&per_page=20" |
    jq -c --arg branch "$branch" --arg team "$team" '
      [.workflow_runs[] | select(.path==".github/workflows/ci.yml" and .head_branch==$branch
        and .head_repository.full_name==$team and .event=="push")] | first // empty')
  if [[ -n "$run" ]]; then
    sha=$(jq -r .head_sha <<<"$run")
    [[ $(gh api "repos/$team/git/commits/$sha" --jq .tree.sha) == "$tree" ]] || exit 1
    created=$(date -d "$(jq -r .run_started_at <<<"$run")" +%s)
    (( $(date +%s) - created < 86400 )) || { echo 'Schema attestation expired. Rerun validation.'; exit 1; }
    id=$(jq -r .id <<<"$run")
    result=$(gh api "$base/runs/$id/jobs" --jq '.jobs[] | select(.name=="linked-schema") | .conclusion // "pending"')
    case "$result" in
      success) echo "Team schema check passed for $tree in run $id"; exit 0 ;;
      pending|'') ;;
      *) echo "Team schema verification did not pass ($result)."; exit 1 ;;
    esac
  fi
  sleep 10
done
echo "::error::Missing team validation for $tree. See docs/release-security.md."
exit 1
