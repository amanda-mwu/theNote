#!/usr/bin/env bash
# The journeys 01 to 10 of .maestro, one after the other, with the time each takes.
#   tools/android-ci/journeys.sh PHONE MAESTRO OUT      needs the app installed and the local Supabase stack with its made-up people
# A failed journey does not stop the rest; the script fails in the end if any did. The raw logs hold sign-in codes, so nothing of them is
# printed here: tools/ios/report.mjs shows them cleaned.
set -uo pipefail
phone=$1 maestro=$2 out=$3
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview}
failed=0 count=0
crashes() { timeout 30 adb -s "$phone" logcat -b crash "$@" 2> /dev/null; }
mkdir -p "$out/logs"
out=$(cd "$out" && pwd)
for flow in "$root"/.maestro/[01][0-9]-*.yaml; do
  name=$(basename "$flow" .yaml) begin=$SECONDS result=passed
  # An older crash must not be blamed for this journey.
  crashes -c; emptied=$?
  "$maestro" --udid "$phone" test -e APP_ID="$app" --format junit --output "$out/$name.xml" --test-output-dir "$out/run-$name" "$flow" \
    > "$out/logs/$name.log" 2>&1 || { result=FAILED; failed=1; }
  # The log itself is kept nowhere, only what crash.mjs lets through.
  if [ "$result" = FAILED ]; then
    if [ "$emptied" -eq 0 ]; then crashes -d -v threadtime | node "$root/tools/android-ci/crash.mjs" "$app" > "$out/logs/crash-$name.txt"
    else echo 'Not read: the crash log could not be emptied before this journey.' > "$out/logs/crash-$name.txt"; fi
  fi
  printf '%s\t%s\t%s\n' "$name" "$result" "$((SECONDS - begin))" | tee -a "$out/steps.tsv"
  count=$((count + 1))
done
[ "$count" -eq 10 ] || { echo "$count journeys instead of 10"; exit 1; }
exit "$failed"
