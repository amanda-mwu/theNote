# Android build environment. A Linux container avoids Windows' 260-character path limit,
# which React Native's native code exceeds. Building the image accepts Google's Android SDK licences.
FROM node:24.11.1-bookworm-slim AS node

FROM eclipse-temurin:17-jdk-jammy
COPY --from=node /usr/local /usr/local
RUN apt-get update && apt-get install -y --no-install-recommends unzip git rsync && rm -rf /var/lib/apt/lists/*

ENV ANDROID_HOME=/opt/android
ARG TOOLS=commandlinetools-linux-13114758_latest.zip
RUN mkdir -p $ANDROID_HOME/cmdline-tools && cd /tmp \
 && curl -fsSLO https://dl.google.com/android/repository/$TOOLS \
 && unzip -q $TOOLS -d $ANDROID_HOME/cmdline-tools && rm $TOOLS \
 && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest
RUN yes | $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --licenses >/dev/null \
 && $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --install "platform-tools" "platforms;android-37.0" "platforms;android-36" \
    "build-tools;37.0.0" "build-tools;36.0.0" "ndk;27.1.12297006" "cmake;3.22.1" >/dev/null \
 && ls $ANDROID_HOME/ndk $ANDROID_HOME/platforms $ANDROID_HOME/build-tools

COPY build.sh /usr/local/bin/build-app
RUN sed -i 's/\r$//' /usr/local/bin/build-app && chmod +x /usr/local/bin/build-app
ENTRYPOINT ["build-app"]
