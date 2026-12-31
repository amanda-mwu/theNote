import Foundation

// How the widget looks for new letters while the app is closed (docs/WIDGET.md). Everything here works without a phone: tools/widget/check.swift
// tries it with a clock, a folder, a key and a server of its own.

/// A file of the folder shared with the app. `id` belongs to one writing: whoever replaces the file makes another one.
enum MailboxFile {
  case none
  /// It is there, or may be, but cannot be read now, as before the first unlocking of the phone.
  case locked
  case found(Data, id: String, date: Date)

  var id: String? {
    if case .found(_, let id, _) = self { return id }
    return nil
  }
}

protocol MailboxFiles {
  func read(_ name: String) -> MailboxFile
  func write(_ name: String, _ data: Data) throws
  func remove(_ name: String)
}

struct MailboxFolder: MailboxFiles {
  let url: URL

  /// ../ios/MailboxStore.swift writes there. nil if the app was built without the shared folder.
  static func shared() -> MailboxFolder? {
    let group = Bundle.main.object(forInfoDictionaryKey: "MailboxAppGroup") as? String
    return group.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
      .map { MailboxFolder(url: $0.appendingPathComponent("Library/Application Support", isDirectory: true)) }
  }

  /// Content, id and time from one opened file, so they belong together also if the app replaces it meanwhile.
  func read(_ name: String) -> MailboxFile {
    let number = open(url.appendingPathComponent(name).path, O_RDONLY | O_CLOEXEC)
    guard number >= 0 else { return errno == ENOENT || errno == ENOTDIR ? .none : .locked }
    let file = FileHandle(fileDescriptor: number, closeOnDealloc: true)
    var about = stat()
    // Nothing here is longer than 2 KB. What is, nobody accepts.
    guard fstat(number, &about) == 0, let data = try? file.read(upToCount: 4096) ?? Data() else { return .locked }
    #if os(Linux)
    let time = about.st_mtim
    #else
    let time = about.st_mtimespec
    #endif
    // MailboxStore.swift makes the same text.
    let id = "\(about.st_ino)-\(time.tv_sec)-\(time.tv_nsec)"
    return .found(data, id: id, date: Date(timeIntervalSince1970: Double(time.tv_sec) + Double(time.tv_nsec) / 1e9))
  }

  func write(_ name: String, _ data: Data) throws {
    var file = url.appendingPathComponent(name, isDirectory: false)
    #if os(iOS)
    try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    #else
    try data.write(to: file, options: .atomic)
    #endif
    do {
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try file.setResourceValues(values)
    } catch {
      remove(name)
      throw error
    }
  }

  func remove(_ name: String) { try? FileManager.default.removeItem(at: url.appendingPathComponent(name)) }
}

/// The key that can only look, and the number of its entry in the Keychain.
struct MailboxKey: Equatable {
  let key: String
  let item: String
}

enum MailboxKeyFound {
  case none
  /// Perhaps there, but not to be had now.
  case locked
  case found(MailboxKey)
}

protocol MailboxKeys {
  func read() -> MailboxKeyFound
  /// Only this entry: the app may have stored a newer key.
  func remove(item: String)
}

/// What the server said. Only its own exact words count: a page of a proxy, a refusal of a gateway or half an answer is no word about the mailbox.
enum MailboxReply: Equatable {
  case mail(MailboxRecord.Mail)
  /// This key may not look any more.
  case refused
  case nothing

  static let longest = 1024

  init(status: Int, body: Data) {
    self = .nothing
    guard status == 200, body.count <= Self.longest, let said = Self.said(body), said.count == 1, let mail = said["mail"] else { return }
    if mail is NSNull { self = .refused } else if let known = (mail as? String).flatMap(MailboxRecord.Mail.init) { self = .mail(known) }
  }

  fileprivate static func said(_ data: Data) -> [String: Any]? { (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] }
}

/// How long things take. Only a build for tests has another `interval` than four hours.
struct MailboxTimes: Equatable {
  static let hour: TimeInterval = 3600
  var interval: TimeInterval = 4 * hour
  /// After a look that brought nothing: an hour.
  var again: TimeInterval { min(Self.hour, max(300, interval / 4)) }
  /// Up to 15 minutes, so that not all phones ask at the same moment.
  var spread: TimeInterval { min(900, interval / 16) }

  /// `MailboxLookMinutes` in Info.plist. A build for people cannot be made with it (app.config.ts).
  init(minutes: Any? = nil) {
    if let minutes = minutes as? Int, minutes >= 5 { interval = Double(minutes) * 60 }
  }
}

/// Decides what the widget shows, when it wants to be drawn again, and whether it asks the server before.
final class MailboxLooker {
  struct Drawing: Equatable {
    let record: MailboxRecord
    /// nil: when the app says so.
    let next: Date?
  }
  /// Gets the key and answers once.
  typealias Call = (_ key: String, _ done: @escaping (MailboxReply) -> Void) -> Void

  private enum Step {
    case draw(Drawing)
    case ask(MailboxKey, of: String, now: MailboxRecord)
  }
  private enum Look { case mail(MailboxRecord.Mail, Date), refused }

  private let files: MailboxFiles?
  private let keys: MailboxKeys
  private let times: MailboxTimes
  private let now: () -> Date
  private let chance: () -> Double
  private let mayAsk: () -> Bool
  private let call: Call?

  private let lock = NSLock()
  /// Both sizes ask for a drawing at the same time and share one look.
  private var waiting: [(Drawing) -> Void] = []
  /// The last look that brought nothing.
  private var tried: (id: String, item: String, at: Date)?

  /// `call` nil: built without a server. `mayAsk`: false while the phone saves power. `chance`: 0 to 1.
  init(
    files: MailboxFiles?, keys: MailboxKeys, times: MailboxTimes = MailboxTimes(), now: @escaping () -> Date = { Date() },
    chance: @escaping () -> Double = { Double.random(in: 0...1) }, mayAsk: @escaping () -> Bool = { true }, call: Call?
  ) {
    self.files = files
    self.keys = keys
    self.times = times
    self.now = now
    self.chance = chance
    self.mayAsk = mayAsk
    self.call = call
  }

  /// What is known, without asking.
  func current() -> MailboxRecord {
    lock.lock()
    defer { lock.unlock() }
    return withoutAsking().record
  }

  /// Asks before if it is time. `done` is called once, with what lies in the folder at that moment.
  func draw(_ done: @escaping (Drawing) -> Void) {
    lock.lock()
    let step = self.step()
    guard case .ask(let key, let id, _) = step, let call = call else {
      lock.unlock()
      return done(withoutAsking(step))
    }
    waiting.append(done)
    let first = waiting.count == 1
    lock.unlock()
    if first { call(key.key) { self.heard($0, key: key, of: id) } }
  }

  private func heard(_ reply: MailboxReply, key: MailboxKey, of id: String) {
    lock.lock()
    if !keep(reply, of: id) { tried = (id, key.item, now()) } else if reply == .refused { keys.remove(item: key.item) }
    let all = waiting
    waiting = []
    lock.unlock()
    for done in all {
      lock.lock()
      let drawing = withoutAsking()
      lock.unlock()
      done(drawing)
    }
  }

  /// Whether the answer lies in the folder and counts. It does not once the app has written or deleted its record: somebody may have signed out.
  private func keep(_ reply: MailboxReply, of id: String) -> Bool {
    var text: [String: Any] = ["v": 1, "of": id]
    switch reply {
    case .nothing: return false
    case .refused: text["mail"] = NSNull()
    case .mail(let mail): text["mail"] = mail.rawValue
    }
    guard let files = files, let data = try? JSONSerialization.data(withJSONObject: text), (try? files.write("look.json", data)) != nil else { return false }
    // Asked after the writing, so nothing can come between.
    if files.read("mailbox.json").id == id { return true }
    files.remove("look.json")
    return false
  }

  private func withoutAsking(_ step: Step? = nil) -> Drawing {
    switch step ?? self.step() {
    case .draw(let drawing): return drawing
    case .ask(_, _, let record): return Drawing(record: record, next: now() + times.again)
    }
  }

  /// If the app writes while this reads, it reads again.
  private func step() -> Step {
    for _ in 0..<4 {
      let found = files?.read("mailbox.json") ?? .none
      let result = step(found)
      if (files?.read("mailbox.json") ?? .none).id == found.id { return result }
    }
    return .draw(Drawing(record: .closed, next: now() + times.again))
  }

  private func step(_ found: MailboxFile) -> Step {
    let now = self.now()
    let later = now + times.again
    guard case .found(let data, let id, let written) = found else {
      // A closed mailbox that may not be true, and looking again costs no request.
      if case .locked = found { return .draw(Drawing(record: .closed, next: now + min(900, times.again))) }
      return .draw(Drawing(record: .closed, next: nil))
    }
    guard var record = MailboxRecord(written: data) else { return .draw(Drawing(record: .closed, next: nil)) }
    var known = written
    switch lookNow(of: id) {
    case .refused?: return .draw(Drawing(record: .closed, next: nil))
    case .mail(let mail, let date)?:
      record = record.with(mail)
      known = date
    case nil: break
    }
    guard call != nil else { return .draw(Drawing(record: record, next: nil)) }
    let key: MailboxKey
    switch keys.read() {
    case .none: return .draw(Drawing(record: record, next: nil))
    case .locked: return .draw(Drawing(record: record, next: later))
    case .found(let one): key = one
    }
    let due = known + times.interval
    // A time in the future comes from a clock that was changed since.
    if known <= now && now < due { return .draw(Drawing(record: record, next: due + times.spread * chance())) }
    if let tried = tried, tried.id == id, tried.item == key.item, tried.at <= now, now < tried.at + times.again {
      return .draw(Drawing(record: record, next: tried.at + times.again))
    }
    guard appAllows(id), mayAsk() else { return .draw(Drawing(record: record, next: later)) }
    return .ask(key, of: id, now: record)
  }

  /// The newest look, if it was made for the record that lies there now.
  private func lookNow(of id: String) -> Look? {
    guard case .found(let data, _, let date)? = files?.read("look.json"), let said = said(data, of: id), let mail = said["mail"] else { return nil }
    if mail is NSNull { return .refused }
    return (mail as? String).flatMap(MailboxRecord.Mail.init).map { .mail($0, date) }
  }

  /// The app closes this gate while something waits that the server does not know yet, such as a letter opened without a connection.
  private func appAllows(_ id: String) -> Bool {
    guard case .found(let data, _, _)? = files?.read("ask.json") else { return false }
    return said(data, of: id) != nil
  }

  private func said(_ data: Data, of id: String) -> [String: Any]? {
    guard let said = MailboxReply.said(data), said["v"] as? Int == 1, said["of"] as? String == id else { return nil }
    return said
  }
}
