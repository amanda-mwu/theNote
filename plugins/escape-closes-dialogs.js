const { withMainActivity } = require('expo/config-plugins');

const START = 'super.onCreate(null)';
const REGISTER = `${START}
    (application as com.facebook.react.ReactApplication).reactHost?.let { host ->
      host.addReactInstanceEventListener(EscapeIsBack)
      host.currentReactContext?.addExtraWindowEventListener(EscapeIsBack)
    }`;
const LISTENER = `
/**
 * Escape on a keyboard closes a dialog the way Back does. Otherwise Android closes the window by itself without telling the app, which goes on
 * believing that the dialog is open: from then on its buttons seem dead.
 */
private object EscapeIsBack : com.facebook.react.ReactInstanceEventListener, com.facebook.react.interfaces.ExtraWindowEventListener {
  override fun onReactContextInitialized(context: com.facebook.react.bridge.ReactContext) = context.addExtraWindowEventListener(this)

  override fun onExtraWindowCreate(window: android.view.Window) {
    val own = window.callback ?: return
    window.callback = object : android.view.Window.Callback by own {
      override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean = own.dispatchKeyEvent(
        if (event.keyCode == android.view.KeyEvent.KEYCODE_ESCAPE) android.view.KeyEvent(event.action, android.view.KeyEvent.KEYCODE_BACK) else event)
    }
  }

  override fun onExtraWindowDestroy(window: android.view.Window) = Unit
}
`;

/** Android: works around React Native's Modal, which hears Escape only after Android has acted on it. */
module.exports = (config) =>
  withMainActivity(config, (activity) => {
    const file = activity.modResults;
    if (file.contents.includes('EscapeIsBack')) return activity;
    if (file.language !== 'kt' || file.contents.split(START).length !== 2) throw new Error('escape-closes-dialogs: MainActivity looks different, look at plugins/escape-closes-dialogs.js');
    file.contents = file.contents.replace(START, REGISTER) + LISTENER;
    return activity;
  });
