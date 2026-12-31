#!/usr/bin/env bash
# The widget on the home screen of a simulator: puts it there as a person does, photographs every state, and tries the real app with it.
#   tools/widget/home.sh SIMULATOR APP STAND XCTESTRUN MAESTRO OUT REPORT     tools/ios/backend.sh has to be started
# APP: the finished app. STAND: tools/widget/Stand.swift, built, which gets the widget of the finished app and takes the app's place for a while.
# A failed step does not stop the rest, so that one run shows everything; the script fails in the end if any did.
# The app has to be built with MAILBOX_LOOK_MINUTES, and that is set here, too: so often the widget looks by itself. UNTIL, in seconds since 1970:
# when the time of the machine is over. No step begins after it, and no waiting goes beyond it.
# STAGE: pictures, app or ended, each on a machine of its own (see .github/workflows/widget-ios.yml); without it, all of them.
# Names of steps: in "reload-..." an app tells iOS to draw anew (WidgetCenter). Only "scheduled-..." is proof for the closed app: there nothing but
# the plan that the widget itself gave to iOS can have woken it.
# shellcheck disable=SC2329 # step calls them by their names
set -uo pipefail
udid=$1 real=$2 stand=$3 tests=$4 maestro=$5 out=$6 report=$7
root=$(cd "$(dirname "$0")/../.." && pwd)
app=${APP_ID:-dev.thenote.app.preview}
failed=0 missed=0
mkdir -p "$out/logs" "$out/home" "$out/screens" "$report"
out=$(cd "$out" && pwd)
home=$out/home
stage=${STAGE:-all}
case $stage in all | pictures | app | ended) ;; *) echo "No stage $stage"; exit 2 ;; esac
minutes=${MAILBOX_LOOK_MINUTES:-5}
now() { date +%s; }
over=${UNTIL:-$(($(now) + 21600))}
told=$out/screens/scheduled-looks-of-the-closed-app.txt
tell() { echo "$*" | tee -a "$told"; }

step() {
  local name=$1 begin=$SECONDS result=passed; shift
  if [ "$(now)" -ge "$over" ]; then failed=1; left_out "$name"; return 1; fi
  "$@" > "$out/logs/$name.log" 2>&1 || { result=FAILED; failed=1; }
  printf '%s\t%s\t%s\n' "$name" "$result" "$((SECONDS - begin))" | tee -a "$out/steps.tsv"
  [ "$result" = passed ]
}
left_out() { printf '%s\tNOT RUN\t0\n' "$1" | tee -a "$out/steps.tsv"; }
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

# order show RECORD | clear | draw | keychain | look RECORD | left: the stand-in does it and says so.
order() {
  local said
  said=$(xcrun simctl get_app_container "$udid" "$app" data)/Documents/said.txt
  rm -f "$said"
  xcrun simctl launch --terminate-running-process "$udid" "$app" "$@" > /dev/null || return 1
  for _ in $(seq 1 120); do [ -s "$said" ] && break; sleep 0.5; done
  cat "$said" || { echo "the stand-in did not answer"; return 1; }
  ! grep -q FAILED "$said"
}

first_page() {
  local page="$home/page"
  rm -f "$page.png" "$page.bmp"
  ui testHome > "$out/logs/page-of-$1.txt" 2>&1 && sips -s format bmp "$page.png" --out "$page.bmp" > /dev/null && return 0
  echo "$1: the page of the widgets was not reached"; grep STOPPED "$out/logs/page-of-$1.txt"; return 1
}
# unchanged NAME: the widgets look as in the picture before.
unchanged() {
  local now="$home/now" one
  first_page "$1" || return 1
  for one in 1 2 3; do
    sleep 2
    if ! { xcrun simctl io "$udid" screenshot "$now.png" > /dev/null 2>&1 && sips -s format bmp "$now.png" --out "$now.bmp" > /dev/null \
      && node "$root/tools/widget/same.mjs" "$home/page.bmp" "$now.bmp" "$home/page.json" > /dev/null \
      && node "$root/tools/widget/same.mjs" "$home/before.bmp" "$now.bmp" "$home/frames.json"; }; then
      jpeg "$now.png" "$1-is-different"; echo "$1: the widgets look different, or this is another page"; return 1
    fi
  done
  jpeg "$now.png" "$1"
}
# photograph NAME: waits until the widgets are drawn anew and keep still. Two states that look the same mean that iOS kept the old drawing.
# A picture counts only if it shows the page of the widgets: what lies below them has to be there, too.
photograph() {
  local now="$home/now" last="$home/last.bmp" before="$home/before.bmp" page="$home/page"
  rm -f "$last"
  first_page "$1" || { missed=$((missed + 1)); return 1; }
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
# Nothing can be looked up without it, and the long waits would be for nothing. This is the app's side; the widget's is asked_at_once.
keychain() { order keychain; }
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
sql() { "$(cat "$NOTE_BACKEND/pgbin")/psql" -X -q -At -v ON_ERROR_STOP=1 -h "$NOTE_BACKEND" -p 55322 -U postgres -d postgres "$@"; }
# What the sign-in service itself calls an error, never an address or a code. Published, also when a second try went well.
service_errors() {
  node -e '
    for (const line of require("node:fs").readFileSync(process.argv[1], "utf8").split("\n")) {
      let said; try { said = JSON.parse(line); } catch { continue; }
      if (said.level === "error" || said.status >= 500) console.log([said.path, said.status, said.msg, said.error].filter(Boolean).join(" | ").replace(/\S+@\S+/g, "[address]").replace(/\d{6,}/g, "[number]").slice(0, 300));
    }' "$NOTE_BACKEND/logs/auth.log" 2> /dev/null | sort | uniq -c | head -8 | while read -r line; do tell "  sign-in service: $line"; done
}
signed_in() {
  sql -f "$root/supabase/seed.sql" > /dev/null || return 1
  local result=0
  flow sign-in || result=1
  service_errors
  [ "$result" = 0 ] || return 1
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
  ui testTap 'EXPECT=A note from Mina.*|Answered.*|A note from Mina.*|Write' || return 1
  local i
  for i in 1 2 3 4; do jpeg "$home/tap-$i.png" "app-4-tap-$i"; done
}

# The closed app. The widget has to look by itself, so while these steps wait they touch nothing: they read the server's log, the shared folder
# and the list of programs. The server's front door (tools/ios/door.mjs) writes one line for each request.
door=${NOTE_BACKEND:-}/logs/door.log
look='POST /rest/v1/rpc/mailbox_look'
beside() { echo "$(shared)/Library/Application Support/$1.json"; }
control() { curl -fsS --max-time 10 "http://127.0.0.1:55330/$1" > /dev/null; }
theo="(select id from auth.users where email = 'theo@example.com')"
keys() { sql -c "select count(*) from private.mailbox_keys where user_id = $theo"; }
value_of() { node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).mail' "$1"; }
# The app writes the record anew each time, so a new one has another number.
stamp_of() { ls -i "$1" 2> /dev/null; cksum < "$1" 2> /dev/null; }
age_of() { echo $(($(now) - $(node -p 'Math.floor(require("node:fs").statSync(process.argv[1]).mtimeMs / 1000)' "$1"))); }
# The app itself, not the widget's program inside it. Every program of the simulator is one of the Mac's.
app_runs() {
  ps -axww -o command= | awk -v name="/$(basename "$real")/" '
    { at = index($0, name); if (at && index($0, "/Bundle/Application/") && substr($0, at + length(name)) !~ /^(PlugIns|Frameworks)\//) found = 1 }
    END { exit !found }'
}
lines() { wc -l < "$door" | tr -d ' '; }
since() { tail -n +"$(($1 + 1))" "$door"; }

# The finished widget with a made-up key and a word of the app that is long out of date, told to draw anew by the stand-in: it has to read the key,
# reach the server, hear "no" and throw the key away. Minutes before the real thing, and no proof of anything planned.
asked_at_once() {
  local from text
  text=$(node "$root/tools/widget/records.mjs" light | awk -F '\t' '$1 == "note" { print $2 }')
  from=$(lines)
  touch "$home/mark"; sleep 1
  order look "$text" || return 1
  for _ in $(seq 1 60); do answered "$from" && break; sleep 1; done
  echo "Requests:"; since "$from"
  answered "$from" || { echo 'The widget did not ask: it cannot read the key, or cannot reach the server.'; why; return 1; }
  [ "$(value_of "$(beside look)")" = null ] || { echo 'It did not hear the refusal.'; return 1; }
  sleep 2
  order left || return 1
  order clear && xcrun simctl terminate "$udid" "$app"
}

# The app has asked for its key and has nothing more to do; then it ends. That it was seen running shows that the look at the programs can see it.
closed() {
  local tries=0 calm=0 before='' same
  xcrun simctl launch "$udid" "$app" > /dev/null || return 1
  while [ "$calm" -lt 4 ]; do
    tries=$((tries + 1))
    [ "$tries" -le 45 ] || { echo "Not ready: $(keys) keys on the server, may ask: $([ -s "$(beside ask)" ] && echo yes || echo no)"; return 1; }
    sleep 3
    same="$(lines) $(stamp_of "$(record)")"
    if [ "$(keys)" = 1 ] && [ -s "$(beside ask)" ] && [ ! "$(beside ask)" -ot "$(record)" ] && [ "$same" = "$before" ]; then calm=$((calm + 1)); else calm=0; fi
    before=$same
  done
  app_runs || { echo 'The app is not among the programs although it runs, so its absence would show nothing.'; return 1; }
  xcrun simctl terminate "$udid" "$app"
  for _ in $(seq 1 20); do app_runs || return 0; sleep 1; done
  echo 'The app does not end.'; return 1
}

# wait_for SECONDS TEST FROM: looks every two seconds until TEST is true. At once an end if the app runs or anybody asks for anything but a look.
wait_for() {
  local end others seen=0
  end=$(($(now) + $1))
  [ "$end" -lt "$over" ] || end=$over
  while :; do
    if app_runs; then echo 'The app was started meanwhile, so this shows nothing about the widget.'; return 2; fi
    seen=$((seen + 1))
    others=$(since "$3" | grep -vxF -e "$look" -e "cut $look")
    [ -z "$others" ] || { echo "Somebody asked for something else:"; echo "$others" | head -5; return 2; }
    if "$2" "$3"; then tell "  The programs were read $seen times, the app was never among them."; return 0; fi
    [ "$(now)" -lt "$end" ] || return 1
    sleep 2
  done
}
answered() { grep -qxF "$look" < <(since "$1") && [ "$(beside look)" -nt "$home/mark" ]; }
broken_off() { grep -qxF "cut $look" < <(since "$1"); }
never() { return 1; }

# waited NAME FROM RECORD TEST LAST: the next look, and how long it took. RECORD: the app's word, which may not change. LAST: the file with the
# newest word the widget had. A look that comes earlier after it than the build says was not planned by the widget. The first look follows a word of
# the app, so it shows a widget at work while the app is closed; the next one follows a look of the widget and shows its own plan. Both count together.
waited() {
  local begin known
  begin=$(now) known=$(age_of "$5")
  wait_for 1500 "$4" "$2" || { tell "$1: no look of the widget after $(($(now) - begin)) s"; why; return 1; }
  known=$((known + $(now) - begin))
  tell "$1: the widget asked by itself $(($(now) - begin)) s after that, $known s after the last word it had; planned: $((minutes * 60)) or later"
  [ "$known" -ge $((minutes * 60)) ] || { echo 'That is too early.'; return 1; }
  [ "$(stamp_of "$(record)")" = "$3" ] || { echo 'The app wrote a record meanwhile.'; return 1; }
}
# What iOS says about its plan for the widget. Only for a failure.
why() {
  xcrun simctl spawn "$udid" log show --last 30m --style compact --predicate "process == \"chronod\" AND eventMessage CONTAINS \"$app\"" 2> /dev/null \
    | cut -c 1-240 | tail -25 > "$out/screens/plan-of-ios.txt"
}
counted() { since "$1" | sort | uniq -c | while read -r line; do tell "  requests: $line"; done; }

refreshed() {
  local from before written wanted
  closed || return 1
  before=$(value_of "$(record)")
  case $before in note) wanted=note_question ;; empty) wanted=question ;; *) echo "An unexpected start: $before"; return 1 ;; esac
  rm -f "$home/before.bmp"
  photograph look-1-before || return 1
  written=$(stamp_of "$(record)") from=$(lines)
  touch "$home/mark"; sleep 1
  sql -f "$root/tools/ios/letter.sql" > /dev/null || return 1
  tell "A new question lies on the server, the app is closed, its record says: $before"
  waited 'New letter' "$from" "$written" answered "$(record)" || return 1
  photograph look-2-changed-by-itself || return 1
  tell "  look.json: $(cat "$(beside look)")"
  counted "$from"
  [ "$(value_of "$(beside look)")" = "$wanted" ] || { echo "It should say $wanted."; return 1; }
  [ "$(node -p 'Object.keys(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))).sort().join()' "$(beside look)")" = mail,of,v ] || { echo 'More than that is in it.'; return 1; }
  # One for both sizes.
  [ "$(since "$from" | wc -l | tr -d ' ')" = 1 ] || { echo 'More than one request.'; return 1; }
  ! app_runs || { echo 'The app runs.'; return 1; }
}
without_connection() {
  local from written seen result=0
  written=$(stamp_of "$(record)") seen=$(stamp_of "$(beside look)") from=$(lines)
  control cut || return 1
  waited 'No connection' "$from" "$written" broken_off "$(beside look)" && sleep 10 && unchanged look-3-no-connection || result=1
  counted "$from"
  [ "$(stamp_of "$(beside look)")" = "$seen" ] || { echo 'It wrote down something that nobody answered.'; result=1; }
  control open || result=1
  return "$result"
}
signed_out_again() {
  flow sign-out && gone || return 1
  local one
  for one in ask look; do [ ! -e "$(beside "$one")" ] || { echo "$one.json is still there."; return 1; }; done
  [ "$(keys)" = 0 ] || { echo 'The key still lies on the server.'; return 1; }
  xcrun simctl terminate "$udid" "$app"
  photograph app-5-signed-out-again
}
# The session ends elsewhere while the app is closed.
ended() {
  local from written
  closed || return 1
  rm -f "$home/before.bmp"
  photograph look-4-before-the-end || return 1
  written=$(stamp_of "$(record)") from=$(lines)
  touch "$home/mark"; sleep 1
  sql -c "delete from auth.sessions where user_id = $theo" || return 1
  [ "$(keys)" = 0 ] || { echo 'The key outlived the session.'; return 1; }
  tell 'The session was ended on the server, the app is closed.'
  waited 'Ended session' "$from" "$written" answered "$(record)" || return 1
  lines > "$home/last-look"; now > "$home/last-look-at"
  tell "  look.json: $(cat "$(beside look)")"
  counted "$from"
  [ "$(value_of "$(beside look)")" = null ] || { echo 'It should be the closed mailbox.'; return 1; }
  photograph look-5-session-ended
}
silent() {
  local from begin wait
  from=$(cat "$home/last-look") begin=$(cat "$home/last-look-at")
  wait=$((begin + minutes * 120 + 60 - $(now)))
  if [ "$wait" -gt 0 ]; then
    wait_for "$wait" never "$from"
    [ $? -eq 1 ] || return 1
  fi
  ! app_runs || { echo 'The app runs.'; return 1; }
  [ "$(($(now) - begin))" -ge $((minutes * 120)) ] || { echo 'There was no time for two more looks.'; return 1; }
  [ "$(lines)" = "$from" ] || { echo 'It asked again:'; since "$from" | head -5; return 1; }
  tell "After the refusal nobody asked for $(($(now) - begin)) s."
}

xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularMode active --cellularBars 4
is() { [ "$stage" = all ] || [ "$stage" = "$1" ]; }
step stand-in put_in_place || exit 1
step keychain keychain || exit 1
if is pictures; then step drawn drawn; fi
step added added || exit 1
if is app || is ended; then
  # Without this the rest of these stages can only wait in vain.
  if step reload-with-made-up-key asked_at_once; then able=yes; fi
fi
if is pictures; then
  step reload-light states light
  step reload-dark states dark
  step spoken spoken
fi
if is app; then step nobody-signed-in signed_out; elif is ended; then step the-app xcrun simctl install "$udid" "$real"; fi
if is app || is ended; then
  if [ "${able:-}" = yes ] && step simulator-ready bash "$root/tools/ios/ready.sh" "$udid" "$maestro" && step signed-in signed_in; then
    # Whoever signs out needs to sign in again for the other stage, so with all of them the session ends last.
    if is app; then
      step tapped tapped
      if step scheduled-new-letter refreshed; then step scheduled-without-connection without_connection; else left_out scheduled-without-connection; fi
      step signed-out-again signed_out_again
      if is ended; then step signed-in-again flow sign-in; fi
    fi
    if is ended; then
      if step scheduled-session-ended ended; then step scheduled-silence silent; else left_out scheduled-silence; fi
    fi
  else
    left_out the-real-app
  fi
fi
# The last one with pictures: it changes how the whole home screen looks.
if is pictures; then step tinted tinted; fi
grep -hoE '(shown|cleared); on the home screen:.*' "$out"/logs/*.log | sort | uniq -c > "$out/screens/widgets-known-to-ios.txt"
exit "$failed"
