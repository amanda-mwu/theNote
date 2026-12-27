const { withMainActivity } = require('expo/config-plugins');

const CLASS = 'class MainActivity : ReactActivity() {\n';
const START = 'super.onCreate(null)';

/**
 * Android often ends an app in the background and keeps only its place. A tap on the widget, a link or an invitation then brings the page back with
 * the address of its first start, and hands over the new one before the app can listen: Expo drops it, and the app would open where it began.
 * After a restart of the phone the list of recent apps starts the page with its first address too, then without a saved state.
 * So the page itself remembers the newest address, which is the one the app asks for when it is up. And a page that is only brought back, without
 * a new address, does not open the old one again.
 */
module.exports = (config) =>
  withMainActivity(config, (project) => {
    const { contents, language } = project.modResults;
    if (language !== 'kt' || contents.split(CLASS).length !== 2 || contents.split(START).length !== 2 || contents.includes('onNewIntent')) {
      throw new Error('newest-address: the main activity looks different, look at plugins/newest-address.js');
    }
    project.modResults.contents = contents
      .replace(CLASS, `${CLASS}  override fun onNewIntent(intent: android.content.Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }

`)
      .replace(START, `val fromRecents = intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
    if (savedInstanceState != null || fromRecents) setIntent(android.content.Intent(android.content.Intent.ACTION_MAIN))
    ${START}`);
    return project;
  });
