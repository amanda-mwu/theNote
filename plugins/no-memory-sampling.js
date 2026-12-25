const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * From Android 14 the phone checks the memory of about one start in a hundred (GWP-ASan) and notes who called. Hermes prepares code on a small stack
 * of its own; the walk runs past its end and the app dies at its start. Seen on x86_64 (emulators), not on arm64; not tried on a real phone.
 * The setting counts for every phone. Lost are Android's hints about memory errors in native code; ordinary crash reports stay.
 * This can go once React Native brings a Hermes with https://github.com/meta/hermes/issues/2225 solved.
 */
module.exports = (config) =>
  withAndroidManifest(config, (manifest) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest.modResults).$['android:gwpAsanMode'] = 'never';
    return manifest;
  });
