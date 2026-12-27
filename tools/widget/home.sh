#!/usr/bin/env bash
# The widget on the home screen of a simulator: puts it there as a person does, photographs every state, and tries the real app with it.
#   tools/widget/home.sh SIMULATOR APP STAND XCTESTRUN MAESTRO OUT REPORT     tools/ios/backend.sh has to be started
# APP: the finished app. STAND: tools/widget/Stand.swift, built, which gets the widget of the finished app and takes the app's place for a while.
# A failed step does not stop the rest, so that one run shows everything; the script fails in the end if any did.
# shellcheck disable=SC2329 # step calls them by their names
set -uo pipefail
udid=$1 real=$2 stand=$3 tests=$4 maestro=$5 out=$6 report=$7
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview}
failed=0 missed=0
mkdir -p "$out/logs" "$out/home" "$out/screens" "$report"
out=$(cd "$out" && pwd)
home=$out/home

step() {
  local name=$1 begin=$SECONDS result=passed; shift
  "$@" > "$out/logs/$name.log" 2>&1 || { result=FAILED; failed=1; }
  printf '%s\t%s\t%s\n' "$name" "$result" "$((SECONDS - begin))" | tee -a "$out/steps.tsv"
  [ "$result" = passed ]
}
jpeg() { sips -s format jpeg -s formatOptions 55 -Z "${3:-1300}" "$1" --out "$report/$2.jpg" > /dev/null; }

# ui TEST [NAME=VALUE...]: one test of HomeTests.swift. When it stops, what it saw goes into the report.
ui() {
  local name=$1 result=0 one; shift
  local -a given=("TEST_RUNNER_OUT=$home" "TEST_RUNNER_APP_ID=$app")
  for one in "$@"; do given+=("TEST_RUNNER_$one"); done
  rm -f "$home/stopped.txt" "$home/stopped.png"
  env "${given[@]}" xcodebuild test-without-building -xctestrun "$tests" -destination "id=$udid" -only-testing "HomeTests/HomeTests/$name" || result=1
  if [ "$result" -ne 0 ] && [ -f "$home/stopped.txt" ]; then
    grep -oE "^ *→?[A-Z][A-Za-z]+, 0x|(label|identifier|value|placeholderValue|title): '[^']*'" "$home/stopped.txt" | grep -vE '0x$' | uniq | head -150 > "$out/screens/stopped-$name.txt"
    jpeg "$home/stopped.png" "stopped-$name"
  fi
  return "$result"
}

# The folder that the app and the widget share.
shared() { xcrun simctl get_app_container "$udid" "$app" groups | awk -v name="group.$app" 'index($0, name) == 1 { print substr($0, index($0, "/")) }'; }
record() { echo "$(shared)/Library/Application Support/mailbox.json"; }

# order show RECORD | clear | draw: the stand-in does it and says so.
order() {
  local said
  said=$(xcrun simctl get_app_container "$udid" "$app" data)/Documents/said.txt
  rm -f "$said"
  xcrun simctl launch --terminate-running-process "$udid" "$app" "$@" > /dev/null || return 1
  for _ in $(seq 1 120); do [ -s "$said" ] && break; sleep 0.5; done
  cat "$said" || { echo "the stand-in did not answer"; return 1; }
  ! grep -q FAILED "$said"
}

# photograph NAME: waits until the widgets are drawn anew and keep still. Two states that look the same mean that iOS kept the old drawing.
# A picture counts only if it shows the page of the widgets: what lies below them has to be there, too.
photograph() {
  local now="$home/now" last="$home/last.bmp" before="$home/before.bmp" page="$home/page"
  rm -f "$last" "$page.png" "$page.bmp"
  ui testHome > "$out/logs/page-of-$1.txt" 2>&1 && sips -s format bmp "$page.png" --out "$page.bmp" > /dev/null \
    || { echo "$1: the page of the widgets was not reached"; grep STOPPED "$out/logs/page-of-$1.txt"; missed=$((missed + 1)); return 1; }
  for _ in $(seq 1 "${TRIES:-15}"); do
    sleep 1
    xcrun simctl io "$udid" screenshot "$now.png" > /dev/null 2>&1 || continue
    sips -s format bmp "$now.png" --out "$now.bmp" > /dev/null || continue
    node "$root/tools/widget/same.mjs" "$page.bmp" "$now.bmp" "$home/page.json" > /dev/null || { echo 'another page'; continue; }
    if [ -f "$last" ] && node "$root/tools/widget/same.mjs" "$last" "$now.bmp" "$home/frames.json" > /dev/null; then
      if [ ! -f "$before" ]; then cp "$now.bmp" "$before"; jpeg "$now.png" "$1"; return 0; fi
      node "$root/tools/widget/same.mjs" "$before" "$now.bmp" "$home/frames.json"
      if [ $? -eq 1 ]; then cp "$now.bmp" "$before"; jpeg "$now.png" "$1"; return 0; fi
    fi
    mv "$now.bmp" "$last"
  done
  jpeg "$now.png" "$1-not-drawn"
  missed=$((missed + 1))
  echo "$1: the widgets did not change"; return 1
}

put_in_place() {
  local own="$stand/PlugIns/MailboxExtension.appex"
  mkdir -p "$stand/PlugIns" && rm -rf "$own" && cp -R "$real/PlugIns/MailboxExtension.appex" "$own" || return 1
  codesign --force --sign - "$stand" && xcrun simctl install "$udid" "$stand" && order clear && [ -n "$(shared)" ]
}
drawn() {
  order draw || return 1
  local folder file count=0
  folder=$(xcrun simctl get_app_container "$udid" "$app" data)/Documents
  for file in "$folder"/drawn-*.png; do jpeg "$file" "$(basename "$file" .png)" 1600 && count=$((count + 1)); done
  xcrun simctl terminate "$udid" "$app"
  [ "$count" -eq 8 ] || { echo "$count sheets instead of 8"; return 1; }
}
added() {
  ui testAdd || return 1
  jpeg "$home/list-small.png" list-small; jpeg "$home/list-medium.png" list-medium
  order clear | tee "$home/known.txt"
  xcrun simctl terminate "$udid" "$app"
  grep -q 'systemMedium systemSmall' "$home/known.txt"
}
states() {
  local look=$1 name text wrong=0
  xcrun simctl ui "$udid" appearance "$look" || return 1
  rm -f "$home/before.bmp"
  node "$root/tools/widget/records.mjs" "$look" > "$home/$look.tsv" || return 1
  missed=0
  while IFS=$'\t' read -r -u 3 name text; do
    if [ -n "$text" ]; then order show "$text"; else order clear; fi || wrong=1
    xcrun simctl terminate "$udid" "$app"
    photograph "$look-$name" || wrong=1
    [ "$missed" -lt 4 ] || { echo "Not one after the other: the rest is left out."; break; }
  done 3< "$home/$look.tsv"
  xcrun simctl ui "$udid" appearance light
  return "$wrong"
}
# iOS counts a voice as part of the drawing: what a screen reader finds there is what the widget says.
spoken() {
  local text label
  text=$(node "$root/tools/widget/records.mjs" light | awk -F '\t' '$1 == "question-answer" { print $2 }')
  label=$(node -p 'JSON.parse(process.argv[1]).label' "$text") || return 1
  order show "$text" || return 1
  ui testSpoken "LABEL=$label"
}
tinted() {
  ui testTinted || return 1
  jpeg "$home/home-tinted.png" home-tinted; jpeg "$home/home-clear.png" home-clear
}

# From here on the real app, in place of the stand-in.
gone() {
  for _ in $(seq 1 60); do [ -e "$(record)" ] || { echo 'The record is gone.'; return 0; }; sleep 1; done
  echo 'The record is still there.'; return 1
}
signed_out() {
  rm -f "$home/before.bmp"
  order show "$(node "$root/tools/widget/records.mjs" light | awk -F '\t' '$1 == "everything-burgundy" { print $2 }')" || return 1
  xcrun simctl terminate "$udid" "$app"
  photograph app-1-left-by-somebody || return 1
  xcrun simctl install "$udid" "$real" || return 1
  [ -s "$(record)" ] || { echo 'The record of before is not there, so this shows nothing.'; return 1; }
  xcrun simctl launch "$udid" "$app" && gone || return 1
  xcrun simctl terminate "$udid" "$app"
  photograph app-2-nobody-signed-in
}
flow() { "$maestro" --udid "$udid" test -e APP_ID="$app" --format junit --output "$out/$1.xml" --test-output-dir "$out/run-$1" "$root/tools/widget/$1.yaml"; }
signed_in() {
  "$(cat "$NOTE_BACKEND/pgbin")/psql" -X -q -v ON_ERROR_STOP=1 -h "$NOTE_BACKEND" -p 55322 -U postgres -d postgres -f "$root/supabase/seed.sql" > /dev/null || return 1
  flow sign-in || return 1
  for _ in $(seq 1 30); do grep -qs '"mail":"note"' "$(record)" && break; sleep 1; done
  cat "$(record)"; echo
  grep -q '"mail":"note"' "$(record)" || return 1
  # iOS and the Mac mark a file that stays out of the backup in the same way.
  xattr "$(record)" > "$home/marks.txt"
  grep -q com_apple_backup_excludeItem "$home/marks.txt" || { echo 'It would go into the backup.'; return 1; }
  xcrun simctl terminate "$udid" "$app"
  photograph app-3-unopened-note
}
tapped() {
  ui testTap 'EXPECT=A note from Mina.*|Answered.*|A note from Mina.*' || return 1
  local i
  for i in 1 2 3; do jpeg "$home/tap-$i.png" "app-4-tap-$i"; done
}
signed_out_again() { flow sign-out && gone && xcrun simctl terminate "$udid" "$app" && photograph app-5-signed-out-again; }

xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularMode active --cellularBars 4
step stand-in put_in_place || exit 1
step drawn drawn
if step added added; then
  step states-light states light
  step states-dark states dark
  step spoken spoken
  step nobody-signed-in signed_out
  if step simulator-ready bash "$root/tools/ios/ready.sh" "$udid" "$maestro" && step signed-in signed_in; then
    step tapped tapped
    step signed-out-again signed_out_again
  fi
  # The last one: it changes how the whole home screen looks.
  step tinted tinted
fi
grep -hoE '(shown|cleared); on the home screen:.*' "$out"/logs/*.log | sort | uniq -c > "$out/screens/widgets-known-to-ios.txt"
exit "$failed"
