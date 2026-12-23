#!/bin/bash
# Builds the app from a clean copy of the sources in /src and puts the result in /out.
# TASK: Gradle task (assembleRelease or bundleRelease). ABIS: processor types.
set -euo pipefail
TASK=${TASK:-assembleRelease}
ABIS=${ABIS:-arm64-v8a,x86_64}

mkdir -p /work/app && cd /work/app
rsync -a --delete --exclude .git --exclude node_modules --exclude /android --exclude /ios --exclude /dist --exclude .expo --exclude '.env*' /src/ ./
# Install again only when the lockfile changed; the folder is kept between builds.
if ! cmp -s package-lock.json /work/installed-lock.json; then
  npm ci --no-audit --no-fund
  cp package-lock.json /work/installed-lock.json
fi
CI=1 npx expo prebuild --platform android --no-install --clean
cd android
./gradlew ":app:$TASK" "-PreactNativeArchitectures=$ABIS" --console=plain --no-daemon --max-workers="${WORKERS:-4}"
find app/build/outputs \( -name '*.apk' -o -name '*.aab' \) -exec cp -v {} /out/ \;
