#!/usr/bin/env bash
# What iOS keeps of the app for its app switcher, from the file itself: no swipe has to succeed for that. The app must be open on a page with words.
#   tools/ios/switcher.sh SIMULATOR OUT REPORT
# The Settings app goes the same way for comparison: its picture has to show something, or this check could not notice a letter either.
set -uo pipefail
udid=$1 out=$2 report=$3
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview} other=com.apple.Preferences
begin=$SECONDS
mkdir -p "$out/switcher" "$report"
touch "$out/switcher/start"
sleep 2
# Opening one app sends the other one away, and then iOS takes the picture.
xcrun simctl launch "$udid" "$other" > /dev/null; sleep 6
xcrun simctl launch "$udid" "$app" > /dev/null; sleep 6
# The newest full picture of an app since then. A start picture made anew would show the envelope, and so never pass for paper.
kept() {
  local data
  data=$(xcrun simctl get_app_container "$udid" "$1" data) || return
  find "$data/Library/SplashBoard/Snapshots" -type f ! -path '*downscaled*' -newer "$out/switcher/start" -print0 2> /dev/null | xargs -0 ls -t 2> /dev/null | head -1
}
look() {
  local file folder
  file=$(kept "$2")
  [ -n "$file" ] || { echo 'no picture found'; return 2; }
  sips -s format bmp "$file" --out "$out/switcher/$1.bmp" > /dev/null 2>&1 || { echo "sips cannot read ${file##*.}"; return 2; }
  folder=$(basename "$(dirname "$file")")
  printf '%s: ' "${folder%%[: ]*}"
  node "$root/tools/ios/plain.mjs" "$out/switcher/$1.bmp"
}
note=$(look note "$app"); plain=$?
settings=$(look settings "$other"); seen=$?
printf 'The picture kept of the app: %s\nThe picture kept of Settings, for comparison: %s\n' "$note" "$settings" | tee -a "$out/versions.txt"
[ -f "$out/switcher/note.bmp" ] && sips -s format jpeg "$out/switcher/note.bmp" --out "$report/store-8-kept.jpg" > /dev/null
[ "$plain" -eq 0 ] && [ "$seen" -eq 1 ] && result=passed || result=FAILED
printf 'app-switcher\t%s\t%s\n' "$result" "$((SECONDS - begin))" >> "$out/steps.tsv"
[ "$result" = passed ]
