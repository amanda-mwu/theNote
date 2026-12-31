// Tries without a phone what the widget makes of a record, the files between app and widget, and how the widget looks for new letters by itself.
// Built from MailboxRecord, MailboxIcon, MailboxLook, MailboxCall (ios-widget) and MailboxStore (ios). It is fed with records of the app itself:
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
      // What the widget makes of an answer of the server is what the app would have written.
      for other in MailboxRecord.Mail.allCases { expect(record.with(other).with(record.mail) == record, "made from \(other): \(row)") }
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
      if i % 3 == 0 { store.clear() } else { _ = try? store.show(String(repeating: "\(i % 10)", count: 500)) }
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

    try Self.looks(folder)
    question()

    print("\(seen) records, \(problems) problems")
    exit(problems == 0 && seen > 100 ? 0 : 1)
  }
}

// ---- Looking while the app is closed ----

/// The Keychain of a phone, for the app and for the widget.
final class Chest: MailboxChest, MailboxKeys {
  struct Stuck: Error {}
  var kept: (held: MailboxHeld, item: String)?
  var stuck = false, locked = false
  var before: () -> Void = {}
  private var number = 0

  func held() throws -> MailboxHeld? { kept?.held }
  func put(_ held: MailboxHeld) throws {
    try empty()
    number += 1
    kept = (held, "item \(number)")
  }
  func empty() throws {
    if stuck { throw Stuck() }
    kept = nil
  }
  func read() -> MailboxKeyFound {
    before()
    if locked { return .locked }
    return kept.map { .found(MailboxKey(key: $0.held.key, item: $0.item)) } ?? .none
  }
  func remove(item: String) {
    before()
    if kept?.item == item { kept = nil }
  }
}

/// One phone: the app's half and the widget's half of the code over the same folder, with a clock that can be moved.
final class Phone: MailboxFiles {
  static let keyA = String(repeating: "a", count: 64), keyB = String(repeating: "b", count: 64)
  static func record(_ mail: MailboxRecord.Mail, _ color: String = "cream") -> String {
    "{\"v\":1,\"mail\":\"\(mail.rawValue)\",\"color\":\"\(color)\",\"look\":\"dark\",\"line\":\"\(MailboxRecord.waitingLine)\",\"label\":\"\(mail.label)\"}"
  }

  let desk: MailboxDesk
  let chest = Chest()
  let folder: MailboxFolder
  var clock = Date()
  var full = false, saving = false
  /// The keys the server was asked with, and what it says.
  var asked: [String] = []
  var reply = MailboxReply.mail(.everything)
  /// Runs before the step with this number: every reading, writing and deleting of the widget, and the answer of the server.
  var interrupt: (step: Int, task: () -> Void)?
  private(set) var steps = 0
  private var dates: [String: Date] = [:]
  private(set) var looker: MailboxLooker!

  init(_ url: URL, times: MailboxTimes = MailboxTimes(), chance: Double = 0.5, server: Bool = true) {
    folder = MailboxFolder(url: url.appendingPathComponent(UUID().uuidString))
    desk = MailboxDesk(store: MailboxStore(folder: folder.url), chest: chest)
    chest.before = { [unowned self] in self.step() }
    looker = MailboxLooker(
      files: self, keys: chest, times: times, now: { [unowned self] in self.clock }, chance: { chance }, mayAsk: { [unowned self] in !self.saving },
      call: !server ? nil : { [unowned self] key, done in
        self.asked.append(key)
        self.step()
        done(self.reply)
      })
  }

  private func step() {
    let now = steps
    steps += 1
    if let due = interrupt, due.step == now { due.task() }
  }

  // Files are as old as the clock of the test says.
  func read(_ name: String) -> MailboxFile {
    step()
    return dated(folder.read(name))
  }
  private func dated(_ file: MailboxFile) -> MailboxFile {
    guard case .found(let data, let id, _) = file else { return file }
    if dates[id] == nil { dates[id] = clock }
    return .found(data, id: id, date: dates[id]!)
  }
  func write(_ name: String, _ data: Data) throws {
    step()
    if full { throw Chest.Stuck() }
    try folder.write(name, data)
    _ = dated(folder.read(name))
  }
  func remove(_ name: String) {
    step()
    folder.remove(name)
  }

  /// The app writes.
  @discardableResult
  func show(_ mail: MailboxRecord.Mail, _ color: String = "cream", ask: Bool = true) -> Bool {
    let changed = try! desk.store.show(Self.record(mail, color), ask: ask)
    _ = dated(folder.read("mailbox.json"))
    return changed
  }
  /// Somebody signs in, and the mailbox was last told of it four hours ago.
  @discardableResult
  func ready(_ mail: MailboxRecord.Mail = .note, key: String = keyA) -> Phone {
    show(mail)
    try! desk.allow(key: key, session: "session \(key.prefix(1))")
    clock += 4 * 3600
    return self
  }
  /// The widget is drawn.
  func draw() -> MailboxLooker.Drawing {
    var drawn: [MailboxLooker.Drawing] = []
    looker.draw { drawn.append($0) }
    Check.expect(drawn.count == 1, "drawn \(drawn.count) times")
    return drawn[0]
  }
}

extension Check {
  static func looks(_ url: URL) throws {
    let hour: TimeInterval = 3600
    func phone(_ times: MailboxTimes = MailboxTimes(), chance: Double = 0.5) -> Phone { Phone(url, times: times, chance: chance) }

    // ---- When ----
    expect(MailboxTimes().interval == 4 * hour && MailboxTimes().again == hour && MailboxTimes().spread == 900, "four hours, one hour, 15 minutes")
    for wrong in [nil, 4, 0, -5, "5", 7.5] as [Any?] { expect(MailboxTimes(minutes: wrong) == MailboxTimes(), "\(String(describing: wrong)) minutes") }
    expect(MailboxTimes(minutes: 5).interval == 300 && MailboxTimes(minutes: 5).again == 300, "a build for tests")
    for chance in [0, 1] as [Double] {
      let p = phone(chance: chance).ready()
      let told = p.clock - 4 * hour
      for early in [0, 1, 4 * hour - 1] {
        p.clock = told + early
        let drawn = p.draw()
        expect(p.asked.isEmpty && drawn.record.mail == .note, "asked after \(early) seconds")
        expect(drawn.next == told + 4 * hour + 900 * chance, "the next time, \(early) seconds after the record")
      }
      p.clock = told + 4 * hour
      let drawn = p.draw()
      expect(p.asked == [Phone.keyA] && drawn.record == MailboxRecord(Data(Phone.record(.everything).utf8)), "a new letter with the app closed")
      expect(drawn.next == p.clock + 4 * hour + 900 * chance, "four hours after the look")
      p.clock += 4 * hour - 1
      expect(p.draw().record.mail == .everything && p.asked.count == 1, "the look counts for four hours")
      p.clock += 1
      p.reply = .mail(.empty)
      let empty = p.draw()
      expect(p.asked.count == 2 && empty.record.mail == .empty && empty.record.line == MailboxRecord.quietLine, "opened on another phone")
      expect(p.looker.current() == empty.record && p.asked.count == 2, "the picture for the list")
    }
    let p5 = phone(MailboxTimes(minutes: 5)).ready()
    expect(p5.draw().next == p5.clock + 300 + 300 / 16 * 0.5, "a build for tests looks more often")
    let back = phone().ready()
    back.clock -= 10 * 24 * hour
    _ = back.draw()
    expect(back.asked.count == 1, "a clock that was set back")
    _ = back.draw()
    expect(back.asked.count == 1, "after that every four hours again")
    let real = phone()
    real.show(.note)
    if case .found(_, _, let date) = real.folder.read("mailbox.json") { expect(abs(date.timeIntervalSinceNow) < 60, "the time of a file") } else { expect(false, "a file") }

    // ---- What the server says ----
    for mail in MailboxRecord.Mail.allCases {
      expect(MailboxReply(status: 200, body: Data("{\"mail\":\"\(mail.rawValue)\"}".utf8)) == .mail(mail), "\(mail)")
    }
    expect(MailboxReply(status: 200, body: Data("{\"mail\": null}".utf8)) == .refused, "a refusal")
    let html = "<html>Sign in to this network</html>", null = "{\"mail\":null}"
    let nothing: [(Int, String)] = [
      (200, "null"), (200, ""), (200, "{}"), (200, "[]"), (200, "[{\"mail\":null}]"), (200, html), (200, "{\"mail\":nul"), (200, "{\"mail\":\"parcel\"}"),
      (200, "{\"mail\":\"\"}"), (200, "{\"mail\":false}"), (200, "{\"mail\":0}"), (200, "{\"mail\":null,\"code\":\"x\"}"), (200, "{\"code\":null}"),
      (200, null + String(repeating: " ", count: 1024)), (204, null), (0, null), (301, null), (302, html), (400, null), (401, null), (401, "{\"message\":\"no key\"}"),
      (403, html), (404, "{\"code\":\"PGRST202\"}"), (404, null), (408, null), (429, null), (500, null), (502, html), (503, null), (504, ""),
    ]
    for (status, body) in nothing {
      let p = phone().ready()
      p.reply = MailboxReply(status: status, body: Data(body.utf8))
      let drawn = p.draw()
      expect(p.asked.count == 1 && drawn.record.mail == .note, "the picture after \(status) \(body.prefix(40))")
      expect(p.chest.kept != nil && drawn.next == p.clock + hour, "key and next time after \(status) \(body.prefix(40))")
      p.clock += hour - 1
      expect(p.draw().next == p.clock + 1 && p.asked.count == 1, "not again within the hour")
      p.clock += 1
      p.reply = .mail(.question)
      expect(p.draw().record.mail == .question && p.asked.count == 2, "again after an hour")
    }
    let ended = phone().ready()
    ended.reply = .refused
    expect(ended.draw() == .init(record: .closed, next: nil) && ended.chest.kept == nil, "a key that may not look any more")
    ended.clock += 100 * hour
    expect(ended.draw() == .init(record: .closed, next: nil) && ended.asked.count == 1, "it is not used again")
    expect(ended.show(.note) && ended.draw().record.mail == .note, "the app knows better")

    // ---- Two sizes ----
    let two = phone().ready()
    var held: ((MailboxReply) -> Void)?, calls = 0
    let shared = MailboxLooker(files: two, keys: two.chest, now: { two.clock }, call: { _, done in calls += 1; held = done })
    var drawn: [MailboxLooker.Drawing] = []
    shared.draw { drawn.append($0) }
    shared.draw { drawn.append($0) }
    expect(calls == 1 && drawn.isEmpty, "two sizes, one question")
    expect(shared.current().mail == .note, "the picture for the list does not wait")
    held?(.mail(.notes))
    expect(drawn.map(\.record.mail) == [.notes, .notes], "both are drawn")
    shared.draw { drawn.append($0) }
    expect(calls == 1 && drawn.count == 3, "a third one afterwards")
    let crowd = phone().ready()
    crowd.clock += 60 // Here the files have their real times.
    var many = 0, answers = 0
    let guarded = NSLock()
    let busy = MailboxLooker(files: MailboxFolder(url: crowd.folder.url), keys: crowd.chest, now: { crowd.clock }, call: { _, done in
      guarded.lock(); many += 1; guarded.unlock()
      DispatchQueue.global().asyncAfter(deadline: .now() + 0.3) { done(.nothing) }
    })
    let all = DispatchGroup()
    for _ in 0..<20 { all.enter() }
    DispatchQueue.concurrentPerform(iterations: 20) { _ in busy.draw { _ in guarded.lock(); answers += 1; guarded.unlock(); all.leave() } }
    expect(all.wait(timeout: .now() + 10) == .success && many == 1 && answers == 20, "20 from everywhere: \(many) questions, \(answers) drawings")

    // ---- When it may not ask ----
    func still(_ what: String, _ next: TimeInterval?, mail: MailboxRecord.Mail = .note, _ change: (Phone) -> Void) {
      let p = phone().ready()
      change(p)
      let drawn = p.draw()
      expect(p.asked.isEmpty, "asked: \(what)")
      expect(drawn.record.mail == mail && drawn.next == next.map { p.clock + $0 }, "\(what): \(drawn)")
    }
    let gate = { (p: Phone) in p.folder.url.appendingPathComponent("ask.json") }
    still("no key", nil) { $0.chest.kept = nil }
    still("a Keychain that says nothing", hour) { $0.chest.locked = true }
    still("the phone saves power", hour) { $0.saving = true }
    still("something waits in the outbox", hour) { $0.show(.note, ask: false); $0.clock += 4 * hour }
    still("half a gate", hour) { try! Data("{\"v\":1".utf8).write(to: gate($0)) }
    still("the gate of an older record", hour) { p in
      let old = try! Data(contentsOf: gate(p))
      p.show(.note, ask: false)
      try! old.write(to: gate(p))
      p.clock += 4 * hour
    }
    still("nobody", nil, mail: .empty) { $0.desk.store.clear() }
    still("an emptied record", nil, mail: .empty) { try! Data().write(to: $0.folder.url.appendingPathComponent("mailbox.json")) }
    still("a record that cannot be read now", 900, mail: .empty) { p in
      let file = p.folder.url.appendingPathComponent("mailbox.json")
      try! FileManager.default.removeItem(at: file)
      try! FileManager.default.createDirectory(at: file, withIntermediateDirectories: false)
    }
    still("a record that cannot even be opened", 900, mail: .empty) { p in
      let file = p.folder.url.appendingPathComponent("mailbox.json").path
      try! FileManager.default.removeItem(atPath: file)
      try! FileManager.default.createSymbolicLink(atPath: file, withDestinationPath: file)
    }
    let serverless = Phone(url, server: false).ready()
    expect(serverless.draw() == .init(record: MailboxRecord(Data(Phone.record(.note).utf8)), next: nil), "a build without a server")

    // ---- Somebody leaves in the middle of it, before every single step ----
    for answer in [MailboxReply.mail(.everything), .refused, .nothing] {
      for next in [nil, Phone.keyB] {
        var step = 0
        while true {
          let p = phone().ready()
          p.reply = answer
          let first = p.steps
          p.interrupt = (first + step, {
            try! p.desk.clear()
            guard let key = next else { return }
            p.show(.question, "burgundy")
            try! p.desk.allow(key: key, session: "session b")
          })
          let drawn = p.draw()
          if p.steps <= first + step { break }
          let who = "\(answer), before step \(step), then \(next == nil ? "nobody" : "B")"
          let theirs = next == nil ? MailboxRecord.closed : MailboxRecord(Data(Phone.record(.question, "burgundy").utf8))
          expect(drawn.record == theirs, "of somebody who left: \(who): \(drawn)")
          expect(p.chest.kept?.held.key == next, "the key of the next one: \(who)")
          p.interrupt = nil
          expect(p.looker.current() == theirs, "afterwards: \(who)")
          let left = try FileManager.default.contentsOfDirectory(atPath: p.folder.url.path)
          expect(!left.contains("look.json") && (next != nil || left.isEmpty), "left behind, \(who): \(left)")
          step += 1
        }
        expect(step >= (answer == .nothing ? 10 : 12), "only \(step) steps")
      }
    }

    // ---- What fails ----
    let stuck = phone().ready()
    stuck.chest.stuck = true
    var heard = false
    do { try stuck.desk.clear() } catch { heard = true }
    expect(heard && stuck.chest.kept != nil, "the app hears of a key that stays")
    expect(stuck.draw() == .init(record: .closed, next: nil) && stuck.asked.isEmpty, "a key that stays is of no use")
    for answer in [MailboxReply.mail(.everything), .refused] {
      let p = phone().ready()
      p.reply = answer
      p.full = true
      let drawn = p.draw()
      expect(drawn.record.mail == .note && drawn.next == p.clock + hour && p.chest.kept != nil, "a full phone, \(answer)")
    }
    let newer = phone().ready()
    newer.reply = .refused
    let begin = newer.steps
    for step in 0..<30 {
      try! newer.desk.allow(key: Phone.keyA, session: "a")
      newer.show(.note)
      newer.clock += 4 * hour
      var stored = false
      newer.interrupt = (newer.steps + step, {
        // Only once the old key was used.
        guard newer.asked.last == Phone.keyA else { return }
        stored = true
        try! newer.desk.allow(key: Phone.keyB, session: "b")
      })
      newer.asked = []
      _ = newer.draw()
      if stored && newer.steps > begin { expect(newer.chest.kept?.held.key == Phone.keyB, "an old refusal took a newer key, step \(step)") }
    }

    // ---- The app's half ----
    let app = phone()
    var late = false
    do { try app.desk.allow(key: Phone.keyA, session: "a") } catch { late = true }
    expect(late && app.chest.kept == nil, "a key that comes after signing out")
    expect(app.show(.note), "the first record is drawn")
    expect(!app.show(.note), "the same again is not")
    expect(app.show(.note, "burgundy"), "another color is")
    for wrong in ["", "abc", String(repeating: "A", count: 64), String(repeating: "a", count: 65), String(repeating: "\"", count: 64)] {
      try? app.desk.allow(key: wrong, session: "a")
      expect(app.chest.kept == nil, "the key \(wrong.prefix(5))")
    }
    expect(app.desk.store.now().ask && app.desk.store.now().record == Phone.record(.note, "burgundy"), "what lies there")
    app.show(.note, ask: false)
    expect(!app.desk.store.now().ask, "the gate is closed")
    app.ready()
    _ = app.draw()
    expect(app.desk.store.now().record == Phone.record(.note) && app.desk.store.now().ask, "a look changes nothing of the app")
    expect(app.show(.note) && app.looker.current().mail == .note, "after a look the same record is drawn, and the look is gone")
    let files = try FileManager.default.contentsOfDirectory(atPath: app.folder.url.path).sorted()
    expect(files == ["ask.json", "mailbox.json"], "the files: \(files)")
  }

  // ---- The question itself, to a small server in this program ----

  static func question() {
    let local: [String: Any] = ["NSAllowsLocalNetworking": true]
    func server(_ address: String?, _ key: String? = "sb_publishable_x", _ exception: Bool = false) -> MailboxServer? {
      var info: [String: Any] = [:]
      info["MailboxServer"] = address
      info["MailboxPublicKey"] = key
      if exception { info["NSAppTransportSecurity"] = local }
      return MailboxServer(info: info)
    }
    expect(server("https://a.example.co/")?.address.absoluteString == "https://a.example.co/rest/v1/rpc/mailbox_look", "the address")
    for bad in [server(nil), server(""), server("https://a.example.co", nil), server("https://a.example.co", ""), server("http://a.example.co"), server("ftp://a", "k", true), server("a.example.co")] {
      expect(bad == nil, "a server that is none")
    }

    let small = SmallServer()
    let its = server("http://127.0.0.1:\(small.port)", "sb_publishable_x", true)!
    func ask(_ answer: String, patience: TimeInterval = 5) -> MailboxReply? {
      small.answer = answer
      var reply: MailboxReply?, count = 0
      let done = DispatchSemaphore(value: 0)
      MailboxCall.ask(its.request(Phone.keyA), patience: patience) { reply = $0; count += 1; done.signal() }
      _ = done.wait(timeout: .now() + 12)
      Thread.sleep(forTimeInterval: 0.05)
      expect(count == 1, "answered \(count) times")
      return reply
    }
    func http(_ status: String, _ body: String, _ more: String = "") -> String { "HTTP/1.1 \(status)\r\nContent-Length: \(body.utf8.count)\r\n\(more)Connection: close\r\n\r\n\(body)" }
    let note = "{\"mail\":\"note\"}"
    expect(ask(http("200 OK", note, "Set-Cookie: a=b\r\nCache-Control: max-age=9999\r\n")) == .mail(.note), "an answer")
    let sent = small.requests.last ?? ""
    expect(sent.hasPrefix("POST /rest/v1/rpc/mailbox_look HTTP/1.1\r\n") && sent.hasSuffix("\r\n\r\n{\"p_key\":\"\(Phone.keyA)\"}"), "the question: \(sent)")
    expect(sent.lowercased().contains("\r\napikey: sb_publishable_x\r\n") && !sent.lowercased().contains("authorization"), "its header: \(sent)")
    expect(ask(http("200 OK", "{\"mail\":null}")) == .refused && small.requests.count == 2, "a refusal, asked and not remembered")
    expect(!(small.requests.last ?? "cookie").lowercased().contains("cookie"), "no cookie")
    expect(ask(http("503 No", note)) == .nothing, "a server with a problem")
    let before = small.requests.count
    expect(ask(http("307 Go", "", "Location: http://127.0.0.1:\(small.port)/other\r\n")) == .nothing && small.requests.count == before + 1, "it goes nowhere else")
    expect(ask(http("200 OK", note + String(repeating: " ", count: 2000))) == .nothing, "a long answer")
    expect(ask("HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n" + note + String(repeating: " ", count: 200_000)) == .nothing, "a long answer that does not say so")
    expect(ask("HTTP/1.1 200 OK\r\nContent-Length: 500\r\nConnection: close\r\n\r\n" + note) == .nothing, "half an answer")
    let start = Date()
    expect(ask("", patience: 1) == .nothing && Date().timeIntervalSince(start) < 6, "a server that says nothing")
    small.stop()
    expect(ask(http("200 OK", note)) == .nothing, "no server")
  }
}

/// Answers every request with `answer`; with an empty one it keeps the line open and says nothing.
final class SmallServer {
  var answer = ""
  private(set) var requests: [String] = []
  private(set) var port: UInt16 = 0
  private let door: Int32

  init() {
    #if os(Linux)
    let stream = Int32(SOCK_STREAM.rawValue)
    #else
    let stream = SOCK_STREAM
    #endif
    signal(SIGPIPE, SIG_IGN)
    door = socket(AF_INET, stream, 0)
    var place = sockaddr_in()
    place.sin_family = sa_family_t(AF_INET)
    place.sin_addr.s_addr = inet_addr("127.0.0.1")
    var size = socklen_t(MemoryLayout<sockaddr_in>.size)
    withUnsafeMutablePointer(to: &place) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        guard bind(door, $0, size) == 0, listen(door, 8) == 0, getsockname(door, $0, &size) == 0 else { fatalError("no port") }
      }
    }
    port = UInt16(bigEndian: place.sin_port)
    Thread.detachNewThread { [self] in
      while true {
        let line = accept(door, nil, nil)
        if line < 0 { return }
        var got = Data(), part = [UInt8](repeating: 0, count: 4096)
        while !String(decoding: got, as: UTF8.self).hasSuffix("}") {
          let count = recv(line, &part, part.count, 0)
          if count <= 0 { break }
          got.append(contentsOf: part[0..<count])
        }
        requests.append(String(decoding: got, as: UTF8.self))
        if answer.isEmpty { Thread.sleep(forTimeInterval: 8) }
        let bytes = Array(answer.utf8)
        var from = 0
        while from < bytes.count {
          let count = bytes[from...].withUnsafeBytes { send(line, $0.baseAddress, $0.count, 0) }
          if count <= 0 { break }
          from += count
        }
        close(line)
      }
    }
  }

  func stop() {
    shutdown(door, Int32(SHUT_RDWR))
    close(door)
  }
}
