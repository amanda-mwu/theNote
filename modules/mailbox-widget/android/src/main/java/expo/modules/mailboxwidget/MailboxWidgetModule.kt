package expo.modules.mailboxwidget

import android.appwidget.AppWidgetManager
import android.content.ComponentCallbacks
import android.content.ComponentName
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MailboxWidgetModule : Module() {
  private val context: Context
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).applicationContext

  /** Larger text needs another arrangement. Without the app running that waits until it is used. */
  private val watch = object : ComponentCallbacks {
    private var text = 0f
    override fun onConfigurationChanged(now: Configuration) {
      if (now.fontScale != text) MailboxWidgets.draw(context)
      text = now.fontScale
    }
    @Deprecated("Deprecated in Java")
    override fun onLowMemory() = Unit
  }

  // All of them return when it is done, so whoever signs out knows that nothing of the account is left on the home screen.
  override fun definition() = ModuleDefinition {
    Name("MailboxWidget")
    OnCreate { context.registerComponentCallbacks(watch) }
    OnDestroy { context.unregisterComponentCallbacks(watch) }

    Function("show") { record: String ->
      MailboxStore(context).write(record)
      MailboxWidgets.draw(context)
    }
    Function("clear") {
      MailboxStore(context).clear()
      MailboxWidgets.draw(context)
    }
    Function("allowChecks") { allowed: Boolean -> MailboxStore(context).allowChecks(allowed) }

    Function("canPin") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && AppWidgetManager.getInstance(context)?.isRequestPinAppWidgetSupported == true
    }
    // The home screen asks the person itself.
    Function("pin") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        AppWidgetManager.getInstance(context)?.requestPinAppWidget(ComponentName(context, SmallMailbox::class.java), null, null)
      }
    }
  }
}
