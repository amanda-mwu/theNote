const { withAppDelegate, withMainActivity } = require('expo/config-plugins');

// Android
const CLASS = 'class MainActivity : ReactActivity() {\n';
const HOOKS = `${CLASS}  private val cover = LeavingCover(this)

  override fun onResume() {
    super.onResume()
    cover.resumed = true
  }

  override fun onPause() {
    cover.resumed = false
    super.onPause()
  }

  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    cover.top = isTopResumedActivity
  }

  override fun onMultiWindowModeChanged(isInMultiWindowMode: Boolean, newConfig: android.content.res.Configuration) {
    super.onMultiWindowModeChanged(isInMultiWindowMode, newConfig)
    cover.look()
  }

  override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean = cover.touch(window, event) { super.dispatchTouchEvent(it) }

  override fun onDestroy() {
    cover.end()
    super.onDestroy()
  }

`;
const START = 'super.onCreate(null)';
const BEGIN = `${START}
    cover.begin()`;
const COVER = `
/**
 * Plain paper over every window of the app, dialogs too, from the moment somebody turns to the app switcher until the app is in front again.
 * It is drawn over the views and is none itself: nothing can focus it or read it out. A tap on it only brings the app back, whatever lies below.
 * An ordinary screenshot works as always, except in Android 7, 9 and 10.
 *
 * What tells of the switcher first depends on the version:
 * - Android 7 takes its picture before it tells the app anything. So do 9 and 10 when somebody swipes up from the lower edge, from the bar with
 *   two buttons or from the open keyboard. Only there every screenshot is forbidden, which hides the switcher's picture too. What 9 and 10 show
 *   live while the finger is still down stays readable; nothing tells the app of that. (Seen in 10; for 9 it is assumed, as its swipe could not be tried.)
 * - In 8 the switcher is an app like any other, so this one is paused.
 * - From 11 to 13 a swipe shows the app live and takes its picture before it is paused. Only the focus goes in time. It also goes for the
 *   notifications and for the small picture after a screenshot, so there the page stays paper as long as those are open.
 * - From 14 another app is named the top one as soon as the switcher begins.
 * From 13 the system can be told to keep no picture. That is no help against the live view, which the switcher shows first.
 * In a split screen the other half may be in use while this one is being read, so nothing is covered there before the app is really left.
 */
private class LeavingCover(private val activity: MainActivity) :
  com.facebook.react.ReactInstanceEventListener, com.facebook.react.interfaces.ExtraWindowEventListener {
  private val papers = LinkedHashMap<android.view.Window, android.graphics.drawable.Drawable?>()
  private val clock = android.os.Handler(android.os.Looper.getMainLooper())
  private val byFocus = Build.VERSION.SDK_INT in Build.VERSION_CODES.R..Build.VERSION_CODES.TIRAMISU
  private val noScreenshots = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || Build.VERSION.SDK_INT in Build.VERSION_CODES.P..Build.VERSION_CODES.Q
  private var unfocused = false
  private var deaf = false
  private var began = 0L

  var resumed = false
    set(value) { field = value; look() }
  var top = true
    set(value) { field = value; look() }

  // The focus may only be on its way to a dialog or menu of our own, or back from one.
  private val lost = Runnable { focusLost() }
  private val focus = android.view.ViewTreeObserver.OnWindowFocusChangeListener { has ->
    clock.removeCallbacks(lost)
    if (has) { unfocused = false; look() } else clock.postDelayed(lost, 150)
  }

  private fun focusLost() {
    val ours = papers.keys.map { it.decorView }
    val own = android.view.inspector.WindowInspector.getGlobalWindowViews().find { it.hasWindowFocus() }
    if (own != null && own !in ours) listen(own)
    unfocused = own == null
    look()
  }

  private fun listen(root: android.view.View) {
    if (!byFocus) return
    root.viewTreeObserver.removeOnWindowFocusChangeListener(focus)
    root.viewTreeObserver.addOnWindowFocusChangeListener(focus)
  }

  /** Nobody can mean a button they do not see: a touch that begins on the paper, or that the paper interrupts, goes nowhere until the next one. */
  fun touch(window: android.view.Window, event: android.view.MotionEvent, give: (android.view.MotionEvent) -> Boolean): Boolean {
    val begins = event.actionMasked == android.view.MotionEvent.ACTION_DOWN
    if (begins) {
      deaf = false
      began = event.downTime
    }
    if (papers[window] != null && !deaf) {
      deaf = true
      if (!begins) {
        // React Native lets go of a press only for the time at which that press began.
        val stop = android.view.MotionEvent.obtain(began, event.eventTime, android.view.MotionEvent.ACTION_CANCEL, event.x, event.y, 0)
        give(stop)
        stop.recycle()
      }
    }
    return deaf || give(event)
  }

  fun begin() {
    // From 13 on for good, for the kept picture only. Before, FLAG_SECURE does the same while the app is away. Set for good, it forbids screenshots.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(false)
    watch(activity.window)
    host()?.let {
      it.addReactInstanceEventListener(this)
      it.currentReactContext?.addExtraWindowEventListener(this)
    }
  }

  fun end() {
    clock.removeCallbacks(lost)
    host()?.let {
      it.removeReactInstanceEventListener(this)
      it.currentReactContext?.removeExtraWindowEventListener(this)
    }
    // Android may hand the same view on to the next activity, with all that lies over it. A paper left there would never go away again.
    for ((window, paper) in papers) {
      window.decorView.viewTreeObserver.removeOnWindowFocusChangeListener(focus)
      if (paper != null) window.decorView.overlay.remove(paper)
    }
    papers.clear()  // A dialog may be gone already when the last word about the focus comes.
  }


  private fun host() = (activity.application as com.facebook.react.ReactApplication).reactHost

  override fun onReactContextInitialized(context: com.facebook.react.bridge.ReactContext) = context.addExtraWindowEventListener(this)

  private fun watch(window: android.view.Window) {
    papers[window] = null
    listen(window.decorView)
    look()
  }

  override fun onExtraWindowCreate(window: android.view.Window) {
    window.callback?.let { own ->
      window.callback = object : android.view.Window.Callback by own {
        override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean = touch(window, event) { own.dispatchTouchEvent(it) }
      }
    }
    watch(window)
  }

  override fun onExtraWindowDestroy(window: android.view.Window) {
    papers.remove(window)
  }

  fun look() {
    val split = activity.isInMultiWindowMode
    val away = when {
      !resumed -> !split || Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
      split -> false
      else -> !top || unfocused
    }
    for (window in papers.keys.toList()) {
      val paper = papers[window]
      val overlay = window.decorView.overlay
      if (away && paper == null) papers[window] = paper().also { overlay.add(it) }
      if (!away && paper != null) {
        overlay.remove(paper)
        papers[window] = null
      }
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        val secure = android.view.WindowManager.LayoutParams.FLAG_SECURE
        if (resumed && !noScreenshots) window.clearFlags(secure) else window.addFlags(secure)
      }
    }
  }

  /** In the page colour of the theme chosen in the app (expo-system-ui puts it there), and large enough for any screen, turned or not. */
  private fun paper(): android.graphics.drawable.Drawable {
    val page = (activity.window.decorView.background as? android.graphics.drawable.ColorDrawable)?.color ?: activity.getColor(R.color.splashscreen_background)
    return android.graphics.drawable.ColorDrawable(page or 0xFF000000.toInt()).apply { setBounds(0, 0, 20000, 20000) }
  }
}
`;

// iPhone and iPad
const LAUNCH = `didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
`;
const WATCH = `    LeavingCover.shared.watch()
`;
const WINDOW = `
/// Plain paper in a window of its own above the app and its dialogs while the app is not in front. iOS takes the picture for the app switcher
/// after this, and an ordinary screenshot does not make the app inactive. Nothing can focus it, tap it or read it out.
@MainActor
private final class LeavingCover: NSObject {
  static let shared = LeavingCover()
  private var paper: UIWindow?

  func watch() {
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(leave(_:)), name: UIScene.willDeactivateNotification, object: nil)
    center.addObserver(self, selector: #selector(come), name: UIScene.didActivateNotification, object: nil)
  }

  @objc private func leave(_ note: Notification) {
    guard paper == nil, let scene = note.object as? UIWindowScene else { return }
    let page = UIViewController()
    page.view.backgroundColor = UIColor(named: "SplashScreenBackground") ?? .systemBackground
    page.view.accessibilityElementsHidden = true
    let window = UIWindow(windowScene: scene)
    // The theme chosen in the app, which can differ from the phone's.
    window.overrideUserInterfaceStyle = scene.windows.first?.overrideUserInterfaceStyle ?? .unspecified
    window.windowLevel = .alert + 1
    window.isUserInteractionEnabled = false
    window.rootViewController = page
    window.isHidden = false
    window.layoutIfNeeded()
    paper = window
  }

  @objc private func come() {
    paper?.isHidden = true
    paper = nil
  }
}
`;

const once = (contents, part) => contents.split(part).length === 2;

/** No letter in the picture of the app switcher. A new Expo version may write these files differently. Better no app than one that shows letters. */
module.exports = (config) => {
  const android = withMainActivity(config, (activity) => {
    const file = activity.modResults;
    if (file.contents.includes(COVER)) return activity;
    if (file.language !== 'kt' || file.contents.includes('LeavingCover') || !once(file.contents, CLASS) || !once(file.contents, START)) throw new Error('private-recents: MainActivity looks different, look at plugins/private-recents.js');
    file.contents = file.contents.replace(CLASS, HOOKS).replace(START, BEGIN) + COVER;
    return activity;
  });
  return withAppDelegate(android, (delegate) => {
    const file = delegate.modResults;
    if (file.contents.includes(WINDOW)) return delegate;
    if (file.language !== 'swift' || file.contents.includes('LeavingCover') || !once(file.contents, LAUNCH)) throw new Error('private-recents: AppDelegate looks different, look at plugins/private-recents.js');
    file.contents = file.contents.replace(LAUNCH, LAUNCH + WATCH) + WINDOW;
    return delegate;
  });
};
