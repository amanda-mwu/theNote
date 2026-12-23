const { withMainActivity } = require('expo/config-plugins');

const START = 'super.onCreate(null)';
const LINE = `${START}
    // An open letter does not belong in the picture of the app switcher. Screenshots still work.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) setRecentsScreenshotEnabled(false)`;

/** Android 13 and later: no picture of the app in the app switcher. PrivacyCover does it on iOS, and tries to on older Android. */
module.exports = (config) =>
  withMainActivity(config, (activity) => {
    const file = activity.modResults;
    if (file.contents.includes('setRecentsScreenshotEnabled')) return activity;
    // A new Expo version may write this file differently. Better no app than one that shows letters.
    if (file.language !== 'kt' || file.contents.split(START).length !== 2) throw new Error('private-recents: MainActivity looks different, look at plugins/private-recents.js');
    file.contents = file.contents.replace(START, LINE);
    return activity;
  });
