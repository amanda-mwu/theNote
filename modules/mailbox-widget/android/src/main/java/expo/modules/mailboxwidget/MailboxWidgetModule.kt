package expo.modules.mailboxwidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MailboxWidgetModule : Module() {
  private val context: Context
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).applicationContext

  // All of them return when it is done, so whoever signs out knows that nothing of the account is left on the home screen.
  override fun definition() = ModuleDefinition {
    Name("MailboxWidget")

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
