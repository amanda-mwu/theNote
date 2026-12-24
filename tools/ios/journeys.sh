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

step journeys flow journeys "$flows/journeys"
step storage-of-ada storage
for name in home letter write; do step "names-on-$name" screen "$name"; done
step other-person flow other-person "$flows/other-person.yaml"
# One database only: Ada's went when she signed out.
step storage-of-ben storage
exit "$failed"
