#!/usr/bin/env bash
# Puts the report of a phone run on the branch ci-results: an ordinary commit on top of the last one, never forced, never main.
#   tools/ios/publish.sh ios|android|widget-ios REPORT RESULT       each has its own folder there and leaves the others' alone
set -euo pipefail
folder=$1 report=$(cd "$2" && pwd) result=$3 branch=ci-results
# The widget is shown in every state, in light and dark.
case $folder in
  ios | android) files=11 size=4000 ;;
  widget-ios) files=80 size=15000 ;;
  *) echo "ios, android or widget-ios?"; exit 2 ;;
esac
[ -s "$report/report.txt" ] || { echo "There is no report."; exit 1; }
count=$(find "$report" -type f | wc -l)
[ "$count" -le "$files" ] && [ "$(du -sk "$report" | cut -f1)" -lt "$size" ] || { echo "The report is larger than it should be."; exit 1; }
if grep -rnE 'eyJ[A-Za-z0-9_-]{10}|sb_(secret|publishable)_[A-Za-z0-9]|gh[pousr]_[A-Za-z0-9]{10}|PRIVATE KEY|postgres(ql)?://[^[]' "$report" > /dev/null \
  || grep -nE '(^|[^0-9A-Za-z.])[0-9]{8}([^0-9A-Za-z.]|$)' "$report/report.txt" > /dev/null; then
  echo "The report looks as if it held a key, a token or a code. Nothing was published."; exit 1
fi

# Both runs may finish at the same moment. The later one is refused, looks again and puts its commit on top.
for try in 1 2 3 4 5; do
  tree=$(mktemp -d)
  if git ls-remote --exit-code origin "refs/heads/$branch" > /dev/null; then
    git fetch --quiet --depth 1 origin "refs/heads/$branch"
    git worktree add --quiet --detach "$tree" FETCH_HEAD
  else
    git worktree add --quiet --detach "$tree" HEAD
    git -C "$tree" checkout --quiet --orphan "new-$try"
    git -C "$tree" rm -rfq .
  fi
  rm -rf "${tree:?}/$folder"
  mkdir "$tree/$folder"
  cp "$report"/* "$tree/$folder/"
  git -C "$tree" add "$folder"
  # Under the name of whoever wrote the commit that was tested: this repository has no other authors.
  git -C "$tree" -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" \
    commit -q -m "$folder run ${GITHUB_RUN_ID:-local} on ${GITHUB_SHA:-unknown}: $result"
  git -C "$tree" push --quiet origin "HEAD:refs/heads/$branch" && { echo "Published in $folder/ on $branch."; exit 0; }
  sleep $((try * 2))
done
echo "The branch could not be written."; exit 1
