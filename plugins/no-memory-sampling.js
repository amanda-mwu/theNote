const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * From Android 14 the phone checks the memory of about one start in a hundred (GWP-ASan) and notes who called. Hermes prepares code on a small stack
 * of its own; the walk runs past its end and the app dies at its start. Seen on x86_64 (emulators); for arm64 our Hermes has a fix already.
 * This can go once https://github.com/meta/hermes/issues/2225 is solved for x86_64 too and React Native brings that Hermes.
 */
module.exports = (config) =>
  withAndroidManifest(config, (manifest) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest.modResults).$['android:gwpAsanMode'] = 'never';
    return manifest;
  });
