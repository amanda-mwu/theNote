// Tries what the widget makes of a record, and the file between app and widget, without a phone. It is fed with records of the app itself:
//   node tools/widget/records.mjs all | check FOLDER
import Foundation

#if os(Linux)
extension FileManager { func containerURL(forSecurityApplicationGroupIdentifier: String) -> URL? { nil } }
#endif

@main
struct Check {
  static var problems = 0

  static func expect(_ right: Bool, _ what: String) {
    if !right {
      problems += 1
      print("WRONG: \(what)")
    }
  }

  static func main() throws {
    let closed = MailboxRecord.closed
    var seen = 0
    var mails = Set<String>(), colors = Set<String>(), looks = Set<String>(), files = Set<String>()
    while let row = readLine() {
      let data = Data(row.split(separator: "\t", maxSplits: 1)[1].utf8)
      let record = MailboxRecord(data)
      let told = try JSONSerialization.jsonObject(with: data) as! [String: Any]
      expect(record.mail.rawValue == told["mail"] as? String, "mail of \(row)")
      expect(record.color.rawValue == told["color"] as? String, "color of \(row)")
      expect(record.look.rawValue == told["look"] as? String, "look of \(row)")
      expect(record.line == told["line"] as? String, "line of \(row)")
      expect(record.label == told["label"] as? String, "label of \(row)")
      expect(record.hidden.pictures(dark: true) == ["mailbox_\(record.color.rawValue)_closed_dark"], "picture of a locked phone, \(row)")
      expect(record.hidden.line == closed.line && record.hidden.label == closed.label, "words of a locked phone, \(row)")
      mails.insert(record.mail.rawValue)
      colors.insert(record.color.rawValue)
      looks.insert(record.look.rawValue)
      files.formUnion(record.pictures(dark: true) + record.pictures(dark: false))
      seen += 1
    }
    expect(mails.count == MailboxRecord.Mail.allCases.count, "the app and the widget know the same mail")
    expect(colors.count == MailboxRecord.Color.allCases.count && looks.count == MailboxRecord.Look.allCases.count, "the app and the widget know the same colors")
    expect(files.count == 44, "\(files.count) pictures instead of 44")

    func text(
      _ version: String = "1", mail: String = "note", color: String = "cream", look: String = "dark", line: String = MailboxRecord.waitingLine,
      label: String = "Mailbox, unopened note inside"
    ) -> Data {
      Data("{\"v\":\(version),\"mail\":\"\(mail)\",\"color\":\"\(color)\",\"look\":\"\(look)\",\"line\":\"\(line)\",\"label\":\"\(label)\"}".utf8)
    }
    expect(MailboxRecord(text()).mail == .note, "a good record")
    let bad: [(String, Data?)] = [
      ("nothing", nil), ("an empty file", Data()), ("half a record", Data(text().prefix(40))), ("version 2", text("2")), ("version as text", text("\"1\"")),
      ("unknown mail", text(mail: "parcel")), ("unknown color", text(color: "pink")), ("unknown look", text(look: "sepia")),
      ("far too long", text(line: String(repeating: "x", count: 3000))), ("a list", Data("[]".utf8)), ("missing fields", Data("{\"v\":1,\"mail\":\"note\"}".utf8)),
    ]
    for (what, data) in bad { expect(MailboxRecord(data) == closed, what) }
    expect(MailboxRecord(text(line: "Mina wrote")).line == MailboxRecord.quietLine, "a sentence of somebody else")
    expect(MailboxRecord(text(label: "3 notes from Mina")).label == MailboxRecord.quietLabel, "a label of somebody else")
    expect(closed.pictures(dark: false) == ["mailbox_forest_closed_light"], "nobody signed in")

    for icon in [MailboxIcon.note, MailboxIcon.questions, MailboxIcon.write] { expect(MailboxIcon.steps(icon).count > 10, "icon \(icon)") }
    expect(MailboxIcon.steps("M1 2h3").isEmpty, "a letter that the icons do not use")
    expect(MailboxIcon.steps("M1 2.5H3Z") == [.move(CGPoint(x: 1, y: 2.5)), .line(CGPoint(x: 3, y: 2.5)), .close], "a small icon")

    let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true).appendingPathComponent("a/b", isDirectory: true)
    let store = MailboxStore(folder: folder)
    let file = folder.appendingPathComponent("mailbox.json")
    let read = { try? String(contentsOf: file, encoding: .utf8) }
    store.clear() // there is none yet
    try store.show("first, a longer one")
    expect(read() == "first, a longer one", "written")
    try store.show("second")
    expect(read() == "second", "replaced as a whole")
    #if !os(Linux)
    let kept = try file.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup
    expect(kept == true, "kept out of the backup, also after the second writing")
    #endif
    DispatchQueue.concurrentPerform(iterations: 200) { i in
      if i % 3 == 0 { store.clear() } else { try? store.show(String(repeating: "\(i % 10)", count: 500)) }
    }
    try store.show("last")
    expect(read() == "last", "after many at once the last one counts")
    store.clear()
    let left = try FileManager.default.contentsOfDirectory(atPath: folder.path)
    expect(left.isEmpty, "left behind: \(left)")
    var refused = false
    do { try MailboxStore(folder: nil).show("x") } catch { refused = true }
    expect(refused, "without the shared folder the app hears of it")
    MailboxStore(folder: nil).clear()

    print("\(seen) records, \(problems) problems")
    exit(problems == 0 && seen > 100 ? 0 : 1)
  }
}
