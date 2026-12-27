package expo.modules.mailboxwidget

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Wakes the app a few times a day, without a screen, to look for new letters once (`Runtime.checkMail`). Only while a mailbox is on the home
 * screen and somebody is signed in for whom that is allowed. When exactly is up to Android: it saves the battery and may wait much longer.
 */
class MailboxCheck(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  override suspend fun doWork(): Result {
    if (!wanted(applicationContext)) {
      plan(applicationContext)
      return Result.success()
    }
    val host = (applicationContext as? ReactApplication)?.reactHost ?: return Result.success()
    // Longer than the app needs with every request at its limit: renewing the session must never be cut off half way.
    withTimeoutOrNull(LIMIT_MS + 30_000) { withContext(Dispatchers.Main) { check(started(host)) } }
    // Also after a failure: the next time is soon enough.
    return Result.success()
  }

  private suspend fun started(host: ReactHost): ReactContext = host.currentReactContext ?: suspendCancellableCoroutine { waiting ->
    val listener = object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) {
        host.removeReactInstanceEventListener(this)
        if (waiting.isActive) waiting.resume(context)
      }
    }
    waiting.invokeOnCancellation { host.removeReactInstanceEventListener(listener) }
    host.addReactInstanceEventListener(listener)
    host.start()
  }

  private suspend fun check(context: ReactContext) = suspendCancellableCoroutine { waiting ->
    val tasks = HeadlessJsTaskContext.getInstance(context)
    var task = -1
    val listener = object : HeadlessJsTaskEventListener {
      override fun onHeadlessJsTaskStart(taskId: Int) = Unit
      override fun onHeadlessJsTaskFinish(taskId: Int) {
        if (taskId != task) return
        tasks.removeTaskEventListener(this)
        if (waiting.isActive) waiting.resume(Unit)
      }
    }
    waiting.invokeOnCancellation { tasks.removeTaskEventListener(listener) }
    tasks.addTaskEventListener(listener)
    // Allowed while the app is in front: then it joins what the app does anyway.
    task = tasks.startTask(HeadlessJsTaskConfig("MailboxCheck", Arguments.createMap(), LIMIT_MS, true))
  }

  companion object {
    private const val NAME = "mailbox-check"
    private const val LIMIT_MS = 180_000L

    /** Each time costs one renewed session on the server (docs/OPERATING_COSTS.md). */
    private const val HOURS = 4L

    private fun wanted(context: Context) = MailboxStore(context).mayCheck && MailboxWidgets.any(context)

    /** Begins or ends it, whichever is right now. One that is planned already keeps its time, and gets the hours of a newer app. */
    fun plan(context: Context) {
      val work = WorkManager.getInstance(context)
      if (!wanted(context)) {
        work.cancelUniqueWork(NAME)
        return
      }
      val request = PeriodicWorkRequestBuilder<MailboxCheck>(HOURS, TimeUnit.HOURS)
        .setInitialDelay(HOURS, TimeUnit.HOURS)
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build())
        .build()
      work.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.UPDATE, request)
    }
  }
}
