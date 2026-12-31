import Foundation

/// What the app wrote for the widget (docs/WIDGET.md). Only values this version knows are taken over; anything else is the closed mailbox.
struct MailboxRecord: Equatable {
  enum Mail: String, CaseIterable {
    case empty, note, notes, question, questions, answer, answers
    case noteQuestion = "note_question", noteAnswer = "note_answer", questionAnswer = "question_answer", everything

    /// Said by a screen reader. The same words as in src/domain/mailbox.ts, for what the widget heard from the server itself.
    var label: String {
      switch self {
      case .empty: return "Mailbox, nothing unopened inside"
      case .note: return "Mailbox, unopened note inside"
      case .notes: return "Mailbox, unopened notes inside"
      case .question: return "Mailbox, unopened question inside"
      case .questions: return "Mailbox, unopened questions inside"
      case .answer: return "Mailbox, unopened answer inside"
      case .answers: return "Mailbox, unopened answers inside"
      case .noteQuestion: return "Mailbox, unopened note and question inside"
      case .noteAnswer: return "Mailbox, unopened note and answer inside"
      case .questionAnswer: return "Mailbox, unopened question and answer inside"
      case .everything: return "Mailbox, unopened note, question and answer inside"
      }
    }
  }
  enum Color: String, CaseIterable {
    case forest, dustyBlue = "dusty_blue", burgundy, cream, burntOrange = "burnt_orange", espresso
  }
  enum Look: String, CaseIterable { case system, light, dark }

  static let quietLine = "A little space for you."
  static let waitingLine = "Something’s waiting for you."
  static let quietLabel = "Mailbox"

  let mail: Mail
  let color: Color
  let look: Look
  let line: String
  let label: String

  init(mail: Mail = .empty, color: Color = .forest, look: Look = .system, line: String = quietLine, label: String = quietLabel) {
    self.mail = mail
    self.color = color
    self.look = look
    self.line = line
    self.label = label
  }

  /// Nobody is signed in, or it cannot be read.
  static let closed = MailboxRecord()

  /// For a locked phone, and wherever a widget tells nothing: the same mailbox, closed.
  var hidden: MailboxRecord { MailboxRecord(color: color, look: look) }

  /// The same mailbox with other mail in it.
  func with(_ mail: Mail) -> MailboxRecord {
    MailboxRecord(mail: mail, color: color, look: look, line: mail == .empty ? Self.quietLine : Self.waitingLine, label: mail.label)
  }

  init(_ data: Data?) { self = data.flatMap { MailboxRecord(written: $0) } ?? .closed }

  /// nil: not a record of this version.
  init?(written data: Data) {
    guard data.count <= 2048, let text = try? JSONDecoder().decode(Text.self, from: data), text.v == 1,
      let mail = Mail(rawValue: text.mail), let color = Color(rawValue: text.color), let look = Look(rawValue: text.look)
    else { return nil }
    self.init(
      mail: mail, color: color, look: look,
      line: text.line == Self.waitingLine ? Self.waitingLine : Self.quietLine,
      label: text.label.hasPrefix(Self.quietLabel) && text.label.count <= 80 ? text.label : Self.quietLabel)
  }

  /// The pictures that lie on top of each other, the lowest first. Files of ../art.
  func pictures(dark: Bool) -> [String] {
    let look = dark ? "dark" : "light"
    if mail == .empty { return ["mailbox_\(color.rawValue)_closed_\(look)"] }
    return ["mailbox_\(color.rawValue)_open_\(look)", "mailbox_mail_\(mail.rawValue)_\(look)"]
  }

  private struct Text: Decodable {
    let v: Int
    let mail: String
    let color: String
    let look: String
    let line: String
    let label: String
  }
}
