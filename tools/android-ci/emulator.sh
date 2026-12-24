#!/usr/bin/env bash
# Installs, makes and starts a virtual phone on GitHub's Linux machine and waits until it can be used.
#   tools/android-ci/emulator.sh API LOG       needs KVM, ANDROID_HOME and ANDROID_AVD_HOME
set -euo pipefail
api=$1 log=$2
image="system-images;android-$api;default;x86_64"
tools=$ANDROID_HOME/cmdline-tools/latest/bin
export PATH=$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH
[ -r /dev/kvm ] && [ -w /dev/kvm ] || { echo "KVM is not available, the phone would be far too slow."; exit 1; }

# `yes` ends with an error when nobody listens any more; that one is expected.
{ yes 2> /dev/null || true; } | "$tools/sdkmanager" --install emulator platform-tools "$image" > "$log" 2>&1 || { tail -5 "$log"; exit 1; }
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$tools/avdmanager" create avd --force --name ci --package "$image" --device pixel_6 >> "$log" 2>&1 || { tail -5 "$log"; exit 1; }
# The emulator refuses to start when the disk could not hold the whole data partition.
sed -i '/^disk.dataPartition.size/d' "$ANDROID_AVD_HOME/ci.avd/config.ini"
echo "disk.dataPartition.size=3G" >> "$ANDROID_AVD_HOME/ci.avd/config.ini"

adb start-server > /dev/null 2>&1 < /dev/null
nohup emulator -avd ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swiftshader_indirect -memory 3072 -cores 3 \
  >> "$log" 2>&1 < /dev/null &
pid=$!
for _ in $(seq 150); do
  if [ "$(adb -s emulator-5554 shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ]; then
    # A slow machine must not cover the app with "System UI isn't responding". Animations stay on, as on a real phone.
    adb -s emulator-5554 shell settings put global hide_error_dialogs 1
    adb -s emulator-5554 shell input keyevent 82
    echo "Android $(adb -s emulator-5554 shell getprop ro.build.version.release | tr -d '\r') (API $(adb -s emulator-5554 shell getprop ro.build.version.sdk | tr -d '\r')), virtual"
    exit 0
  fi
  kill -0 "$pid" 2> /dev/null || break
  sleep 2
done
echo "The virtual phone did not start:"; tail -15 "$log"; exit 1
