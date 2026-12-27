package expo.modules.mailboxwidget

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException
import org.json.JSONException
import org.json.JSONObject

/** What the widgets draw (docs/WIDGET.md). Everything that is not known word for word is drawn as the closed mailbox. */
internal data class MailboxRecord(val mail: String, val color: String, val look: String, val line: String?, val label: String?) {
  companion object {
    val NONE = MailboxRecord("empty", "forest", "system", null, null)

    private val MAIL = setOf(
      "empty", "note", "notes", "question", "questions", "answer", "answers", "note_question", "note_answer", "question_answer", "everything"
    )
    private val COLORS = setOf("forest", "dusty_blue", "burgundy", "cream", "burnt_orange", "espresso")
    private val LOOKS = setOf("system", "light", "dark")
    private val LINES = setOf("A little space for you.", "Something’s waiting for you.")
    private val LABEL = Regex("Mailbox, (nothing )?unopened [a-z, ]{0,40}inside")

    fun read(text: String?): MailboxRecord = try {
      val json = JSONObject(text ?: "")
      val (line, label) = json.getString("line") to json.getString("label")
      val record = MailboxRecord(json.getString("mail"), json.getString("color"), json.getString("look"), line, label)
      val known = json.getInt("v") == 1 && record.mail in MAIL && record.color in COLORS && record.look in LOOKS && line in LINES && LABEL.matches(label)
      if (known) record else NONE
    } catch (_: JSONException) {
      NONE
    }
  }
}

/** Two small files that never leave the phone, neither in a backup nor when somebody moves to a new one. */
internal class MailboxStore(context: Context) {
  private val record = AtomicFile(File(context.noBackupFilesDir, "mailbox.json"))
  private val checks = File(context.noBackupFilesDir, "mailbox.checks")

  /** Whether somebody is signed in for whom the app may look for new letters while it is closed. */
  val mayCheck get() = synchronized(LOCK) { record.baseFile.exists() && checks.exists() }

  fun read(): MailboxRecord = MailboxRecord.read(text())

  private fun text(): String? = synchronized(LOCK) {
    try {
      record.readFully().decodeToString()
    } catch (_: IOException) {
      null
    }
  }

  /** As a whole or not at all, also when the phone goes off meanwhile. */
  fun write(text: String) = synchronized(LOCK) {
    val out = record.startWrite()
    try {
      out.write(text.encodeToByteArray())
      record.finishWrite(out)
    } catch (error: IOException) {
      record.failWrite(out)
      throw error
    }
    // Android only logs it when the new file could not take the place of the old one.
    if (text() != text) throw IOException("The mailbox was not stored")
  }

  fun allowChecks(allowed: Boolean) {
    synchronized(LOCK) { if (allowed) checks.createNewFile() else checks.delete() }
  }

  fun clear() = synchronized(LOCK) {
    checks.delete()
    record.delete()
  }

  private companion object {
    /** The app writes while the home screen is drawn, and reading throws a half-written file away. */
    val LOCK = Any()
  }
}
