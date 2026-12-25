#!/usr/bin/env bash
# What iOS keeps of the app for its app switcher, from the file itself: no swipe has to succeed for that. The app must be open on a page with words.
#   tools/ios/switcher.sh SIMULATOR OUT REPORT
# The Settings app goes the same way for comparison: its picture has to show something, or this check could not notice a letter either.
set -uo pipefail
udid=$1 out=$2 report=$3
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview} other=com.apple.Preferences
devices=${DEVICES:-$HOME/Library/Developer/CoreSimulator/Devices}
begin=$SECONDS
mkdir -p "$out/switcher" "$report"
touch "$out/switcher/start"
sleep 2
# Every picture kept of an app, the newest first. iOS keeps those of its own apps outside their folders.
pictures() {
  local place
  { place=$(xcrun simctl get_app_container "$udid" "$1" data 2> /dev/null) && find "$place/Library/SplashBoard/Snapshots" -type f -print0
    find "$devices/$udid/data/Library/SplashBoard/Snapshots" -type f -path "*$1*" -print0
  } 2> /dev/null | xargs -0 ls -t 2> /dev/null | grep '/SplashBoard/' # without a file, some systems list the folder they are in
}
# Only a picture of a scene, which is what the switcher shows, and only one since the start: a start picture lies in another folder.
kept() {
  pictures "$1" | grep -E '/sceneID' | while read -r file; do [ "$file" -nt "$out/switcher/start" ] && echo "$file"; done \
    | awk '/downscaled/ { small = small $0 "\n"; next } { print } END { printf "%s", small }' | head -1
}
# Opening one app sends the other one away, and then iOS takes the picture; writing it may take a while.
leave() {
  xcrun simctl launch "$udid" "$2" > /dev/null
  for _ in $(seq "${TRIES:-20}"); do sleep 3; [ -n "$(kept "$1")" ] && break; done
  sleep 2
}
look() {
  local file
  file=$(kept "$2")
  [ -n "$file" ] || { echo 'no picture found'; return 2; }
  sips -s format bmp "$file" --out "$out/switcher/$1.bmp" > /dev/null 2>&1 || { echo "sips cannot read ${file##*.}"; return 2; }
  case $file in *downscaled*) printf 'small, ' ;; esac
  node "$root/tools/ios/plain.mjs" "$out/switcher/$1.bmp"
}
# Names and ages only, without the numbers of the simulator: they say where to look if nothing was found.
list() {
  pictures "$1" | head -12 | while read -r file; do
    [ "$file" -nt "$out/switcher/start" ] && age=new || age=old
    echo "  $age $(wc -c < "$file" | tr -d ' ') bytes: $(sed -E 's|.*/Snapshots/||; s/[0-9A-Fa-f]{8}-[0-9A-Fa-f-]{27}/…/g' <<< "$file")"
  done
}
leave "$app" "$other"
leave "$other" "$app"
note=$(look note "$app"); plain=$?
settings=$(look settings "$other"); seen=$?
{
  printf 'The picture kept of the app: %s\nThe picture kept of Settings, for comparison: %s\n' "$note" "$settings"
  echo 'Pictures of the app:'; list "$app"
  echo 'Pictures of Settings:'; list "$other"
} | tee -a "$out/versions.txt"
[ -f "$out/switcher/note.bmp" ] && sips -s format jpeg "$out/switcher/note.bmp" --out "$report/store-8-kept.jpg" > /dev/null
[ "$plain" -eq 0 ] && [ "$seen" -eq 1 ] && result=passed || result=FAILED
printf 'app-switcher\t%s\t%s\n' "$result" "$((SECONDS - begin))" >> "$out/steps.tsv"
[ "$result" = passed ]
