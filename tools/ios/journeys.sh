#!/usr/bin/env bash
# The iPhone journeys on GitHub's Mac, one step after the other, with the time each takes.
#   tools/ios/journeys.sh SIMULATOR MAESTRO OUT      needs the app installed and tools/ios/backend.sh started
# A failed step does not stop the rest, so that one run shows everything; the script fails in the end if any did. The raw logs hold sign-in
# codes, so nothing of them is printed here: report.mjs shows them cleaned.
set -uo pipefail
udid=$1 maestro=$2 out=$3
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview}
flows=$root/.maestro/ios
failed=0
mkdir -p "$out/logs" "$out/screens"
out=$(cd "$out" && pwd)

step() {
  local name=$1 begin=$SECONDS result=passed; shift
  "$@" > "$out/logs/$name.log" 2>&1 || { result=FAILED; failed=1; }
  printf '%s\t%s\t%s\n' "$name" "$result" "$((SECONDS - begin))" | tee -a "$out/steps.tsv"
}
flow() { "$maestro" --udid "$udid" test -e APP_ID="$app" --format junit --output "$out/$1.xml" --test-output-dir "$out/run-$1" "${@:3}" "$2"; }
folder() { xcrun simctl get_app_container "$udid" "$app" data; }
storage() {
  xcrun simctl terminate "$udid" "$app" 2>/dev/null
  node "$root/tools/ios/storage.mjs" "$(folder)"
}
screen() {
  flow "screen-$1" "$flows/screens/$1.yaml" --no-reinstall-driver \
    && "$maestro" --udid "$udid" hierarchy --no-reinstall-driver > "$out/screens/$1.json" \
    && node "$root/tools/ios/tree.mjs" "$out/screens/$1.json" > "$out/screens/$1.txt" && [ -s "$out/screens/$1.txt" ]
}

# A Mac of GitHub's can be so busy with a new simulator that Maestro does not reach it in time, and then nothing is tested. So the journeys begin
# once it has answered quickly, or at all after a quarter of an hour. No journey is ever repeated: only this question is.
ready() {
  local begin answered=1 asked
  begin=$SECONDS
  while [ $((SECONDS - begin)) -lt 900 ]; do
    asked=$SECONDS
    if "$maestro" --udid "$udid" hierarchy > /dev/null; then
      answered=0
      echo "The simulator answered after $((SECONDS - asked)) s"
      [ $((SECONDS - asked)) -lt 90 ] && return 0
    else
      echo "No answer after $((SECONDS - asked)) s"
      sleep 5
    fi
  done
  return "$answered"
}
step simulator-ready ready
[ "$failed" -eq 0 ] || { echo 'Maestro never reached the simulator: the app was not tested.'; exit 1; }

step journeys flow journeys "$flows/journeys"
step storage-of-ada storage
for name in notes letter write; do step "names-on-$name" screen "$name"; done
step other-person flow other-person "$flows/other-person.yaml"
# One database only: Ada's went when she signed out.
step storage-of-ben storage
# What an older version left in iOS's reply cache is gone after one start of this one.
leftovers() {
  local name replies words='left by an older version'
  replies="$(folder)/Library/Caches/$app"
  mkdir -p "$replies/fsCachedData" || return 1
  for name in Cache.db Cache.db-wal Cache.db-shm fsCachedData/reply; do echo "$words" > "$replies/$name" || return 1; done
  [ "$(grep -rlF "$words" "$replies" | wc -l)" -eq 4 ] || { echo 'the leftovers were not planted'; return 1; }
  xcrun simctl launch "$udid" "$app" || return 1
  sleep 10
  xcrun simctl terminate "$udid" "$app" || { echo 'the app was not running'; return 1; }
  if grep -rlF "$words" "$(folder)"; then echo 'NOT PROTECTED: these files of an older version are still there'; return 1; fi
  echo 'Nothing of the older version is left.'
}
step storage-leftovers leftovers
exit "$failed"
