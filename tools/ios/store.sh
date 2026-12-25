#!/usr/bin/env bash
# The pictures for the App Store, in place of the journeys: the made-up people of supabase/seed.sql on the largest iPhone, whose size Apple asks for.
#   tools/ios/store.sh SIMULATOR MAESTRO OUT REPORT      needs the app installed and tools/ios/backend.sh started
set -euo pipefail
udid=$1 maestro=$2 out=$3 report=$4
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview}
mkdir -p "$out/logs" "$report"
begin=$SECONDS
finish() { printf 'store-pictures\t%s\t%s\n' "$([ "$1" -eq 0 ] && echo passed || echo FAILED)" "$((SECONDS - begin))" >> "$out/steps.tsv"; }
trap 'finish $?' EXIT

"$(cat "$NOTE_BACKEND/pgbin")/psql" -X -q -v ON_ERROR_STOP=1 -h "$NOTE_BACKEND" -p 55322 -U postgres -d postgres -f "$root/supabase/seed.sql" > "$out/logs/seed.log" 2>&1
[ -n "$udid" ] || exit 0
# As Apple shows its own phones.
xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularMode active --cellularBars 4
bash "$root/tools/ios/ready.sh" "$udid" "$maestro" > "$out/logs/simulator-ready.log" 2>&1 \
  || { echo 'Maestro never reached the simulator: the app was not tested.' | tee -a "$out/versions.txt"; exit 1; }
grep -E '^(The simulator|No answer)' "$out/logs/simulator-ready.log" >> "$out/versions.txt"
result=0
"$maestro" --udid "$udid" test -e APP_ID="$app" --format junit --output "$out/store.xml" --test-output-dir "$out/run-store" "$root/.maestro/ios/store.yaml" \
  > "$out/logs/store-pictures.log" 2>&1 || result=1
find "$out/run-store" -name 'store-*.png' | while read -r file; do
  sips -s format jpeg -s formatOptions 80 "$file" --out "$report/$(basename "$file" .png).jpg" > /dev/null
done
# The last picture leaves the app open on a letter being written.
[ "$result" -eq 0 ] && { bash "$root/tools/ios/switcher.sh" "$udid" "$out" "$report" || result=1; }
exit "$result"
