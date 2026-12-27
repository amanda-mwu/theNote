package expo.modules.mailboxwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.StaticLayout
import android.text.TextPaint
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews

/** The picture alone. */
class SmallMailbox : Mailbox()

/** The picture, one short sentence and three ways into the app. */
class MediumMailbox : Mailbox()

abstract class Mailbox : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = MailboxWidgets.draw(context)
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = MailboxWidgets.draw(context)
  override fun onDisabled(context: Context) = MailboxCheck.plan(context)
}

internal object MailboxWidgets {
  private fun ids(context: Context, kind: Class<*>): IntArray =
    AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, kind)) ?: IntArray(0)

  fun any(context: Context) = ids(context, SmallMailbox::class.java).isNotEmpty() || ids(context, MediumMailbox::class.java).isNotEmpty()

  /** Reading and drawing are one step, so that an older record never replaces a newer one. */
  @Synchronized
  fun draw(context: Context) {
    val record = MailboxStore(context).read()
    val manager = AppWidgetManager.getInstance(context) ?: return
    for (id in ids(context, SmallMailbox::class.java)) manager.updateAppWidget(id, small(context, record))
    for (id in ids(context, MediumMailbox::class.java)) manager.updateAppWidget(id, medium(context, record, manager.getAppWidgetOptions(id)))
    MailboxCheck.plan(context)
  }

  /** One drawing for each size the home screen says it has: upright and on its side. */
  private fun medium(context: Context, record: MailboxRecord, options: Bundle): RemoteViews {
    val at = { width: Int, height: Int -> if (width < SMALL_BELOW) small(context, record) else medium(context, record, width, height) }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION")
      val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
      if (!sizes.isNullOrEmpty()) return RemoteViews(sizes.distinct().take(16).associateWith { at(it.width.toInt(), it.height.toInt()) })
    }
    val size = { name: String, usual: Int -> options.getInt(name).takeIf { it > 0 } ?: usual }
    val upright = at(size(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 290), size(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 140))
    val onItsSide = at(size(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 290), size(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110))
    return RemoteViews(onItsSide, upright)
  }

  private fun small(context: Context, record: MailboxRecord) = card(
    context,
    record,
    when (record.look) {
      "light" -> R.layout.mailbox_small_light
      "dark" -> R.layout.mailbox_small_dark
      else -> R.layout.mailbox_small
    }
  )

  /** What does not fit goes, in the order of docs/WIDGET.md, "Look". Nothing is cut or made smaller. */
  private fun medium(context: Context, record: MailboxRecord, width: Int, height: Int): RemoteViews {
    val views = card(
      context,
      record,
      when (record.look) {
        "light" -> R.layout.mailbox_medium_light
        "dark" -> R.layout.mailbox_medium_dark
        else -> R.layout.mailbox_medium
      }
    )
    val text = context.resources.configuration.fontScale
    val column = ((width - 28) * 0.58f).toInt()
    val large = text >= 1.3f
    val stacked = text >= 1.6f || (large && column < 160)
    val show = { id: Int, shown: Boolean -> views.setViewVisibility(id, if (shown) View.VISIBLE else View.GONE) }

    val line = record.line ?: context.getString(R.string.mailbox_line)
    views.setTextViewText(R.id.mailbox_line, line)
    show(R.id.mailbox_line, !stacked && fits(context, line, column, height))
    show(R.id.mailbox_row, !stacked)
    show(R.id.mailbox_stack, stacked)
    show(R.id.mailbox_write, column >= 180 && !large)
    for (icon in listOf(R.id.mailbox_notes_icon, R.id.mailbox_questions_icon)) show(icon, !large)
    for (word in listOf(R.id.mailbox_notes_word, R.id.mailbox_questions_word)) show(word, column >= 120 || large)

    for (id in listOf(R.id.mailbox_notes, R.id.mailbox_notes_tall)) views.setOnClickPendingIntent(id, open(context, "notes"))
    for (id in listOf(R.id.mailbox_questions, R.id.mailbox_questions_tall)) views.setOnClickPendingIntent(id, open(context, "questions"))
    views.setOnClickPendingIntent(R.id.mailbox_write, open(context, "write"))
    return views
  }

  /** Whether the sentence stands above the shortcuts whole: on two lines, or on one where the card is low. */
  private fun fits(context: Context, line: String, column: Int, height: Int): Boolean {
    val metrics = context.resources.displayMetrics
    val paint = TextPaint().apply {
      typeface = Typeface.SERIF
      textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 17f, metrics)
    }
    val layout = StaticLayout.Builder.obtain(line, 0, line.length, paint, (column * metrics.density).toInt()).setLineSpacing(0f, 1.1f).build()
    val room = height - SHORTCUTS - 8 - 8
    return layout.lineCount <= (if (height < 140) 1 else 2) && layout.height / metrics.density <= room
  }

  private fun card(context: Context, record: MailboxRecord, layout: Int): RemoteViews {
    val views = RemoteViews(context.packageName, layout)
    // Without an ending the name follows the phone: light by day, dark by night (res/values and res/values-night).
    val look = if (record.look == "system") "" else "_${record.look}"
    val image = { name: String -> context.resources.getIdentifier("mailbox_$name$look", "drawable", context.packageName) }
    val empty = record.mail == "empty"
    views.setImageViewResource(R.id.mailbox_body, image("${record.color}_${if (empty) "closed" else "open"}"))
    views.setImageViewResource(R.id.mailbox_mail, if (empty) 0 else image("mail_${record.mail}"))
    views.setContentDescription(android.R.id.background, record.label ?: context.getString(R.string.mailbox))
    views.setOnClickPendingIntent(android.R.id.background, open(context, null))
    return views
  }

  /** Only to our own app, and nobody can change where it leads. */
  private fun open(context: Context, go: String?): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(if (go == null) "thenote://mailbox" else "thenote://mailbox?go=$go"))
      .setPackage(context.packageName)
      .setComponent(context.packageManager.getLaunchIntentForPackage(context.packageName)?.component)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  /** In dp: narrower than this there is only room for the picture. */
  private const val SMALL_BELOW = 200
  private const val SHORTCUTS = 56
}
