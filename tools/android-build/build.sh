#!/bin/bash
# Builds the app from a clean copy of the sources in /src and puts the result in /out.
# TASK: Gradle task (assembleRelease or bundleRelease). ABIS: processor types.
set -euo pipefail
TASK=${TASK:-assembleRelease}
ABIS=${ABIS:-arm64-v8a,x86_64}

mkdir -p /work/app && cd /work/app
# Never the pilot server's secrets or letters; earlier versions of this script copied them.
rm -rf .pilot backups test-results
rsync -a --delete --exclude /.pilot --exclude /backups --exclude /test-results --exclude .git --exclude node_modules --exclude /android --exclude /ios --exclude /dist --exclude .expo --exclude '.env*' /src/ ./
# Install again only when the lockfile changed; the folder is kept between builds.
if ! cmp -s package-lock.json /work/installed-lock.json; then
  npm ci --no-audit --no-fund
  cp package-lock.json /work/installed-lock.json
fi
# The native project is generated again only when something that shapes it changed; compiled code is kept otherwise.
# Release builds for the store should set FRESH=1.
native=$( (cat app.config.ts package-lock.json plugins/*.js; find assets/images -type f -exec sha256sum {} + | sort; echo "$APP_VARIANT ${EXPO_PUBLIC_SUPABASE_URL%%:*}") | sha256sum)
if [ "${FRESH:-0}" = 1 ] || [ ! -d android ] || [ "$native" != "$(cat /work/native.sum 2>/dev/null)" ]; then
  rm -f /work/native.sum
  CI=1 npx expo prebuild --platform android --no-install --clean
  echo "$native" > /work/native.sum
fi
cd android
# Gradle does not see the EXPO_PUBLIC_ values, which are written into the app's JavaScript: with the same sources it would keep the old address.
rm -rf app/build/generated/assets/react
./gradlew ":app:$TASK" "-PreactNativeArchitectures=$ABIS" --console=plain --no-daemon --build-cache --max-workers="${WORKERS:-4}"
find app/build/outputs \( -name '*.apk' -o -name '*.aab' \) -exec cp -v {} /out/ \;
