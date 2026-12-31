import Foundation

/// The small files between the app and the widget (docs/WIDGET.md). They lie outside the encrypted database, in the folder both share:
/// `mailbox.json`, the record; `ask.json`, whether the widget may ask the server itself; `look.json`, what it heard. The widget writes only the last.
struct MailboxStore {
  struct NoFolder: Error {}

  // Two calls of the app never overlap.
  private static let queue = DispatchQueue(label: "mailbox-widget")

  /// nil if the app was built without the shared folder.
  let folder: URL?

  init(folder: URL?) { self.folder = folder }

  /// The name of the shared folder is put into Info.plist by plugins/mailbox-widget.js. MailboxLook.swift looks in the same place.
  init() {
    let group = Bundle.main.object(forInfoDictionaryKey: "MailboxAppGroup") as? String
    folder = group.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }?
      .appendingPathComponent("Library/Application Support", isDirectory: true)
  }

  /// Returns once the record is written, whole or not at all. From that moment on what the widget heard before no longer counts, and it may ask
  /// again only with `ask`. True if the widget has to be drawn again.
  @discardableResult
  func show(_ record: String, ask: Bool = false) throws -> Bool {
    guard let folder = folder else { throw NoFolder() }
    let file = folder.appendingPathComponent("mailbox.json"), gate = folder.appendingPathComponent("ask.json")
    let look = folder.appendingPathComponent("look.json")
    return try Self.queue.sync {
      let before = try? Data(contentsOf: file), looked = FileManager.default.fileExists(atPath: look.path)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try Self.write(Data(record.utf8), to: file)
      Self.remove(look)
      Self.remove(gate)
      // Without this file the widget does not ask, so a failure is no harm.
      if ask, let id = Self.id(of: file) { try? Self.write(Data("{\"v\":1,\"of\":\"\(id)\"}".utf8), to: gate) }
      return looked || before != Data(record.utf8)
    }
  }

  /// Returns once everything is gone, the record first. If it cannot be deleted, it is emptied, and an empty one is drawn as the closed mailbox.
  func clear() {
    guard let folder = folder else { return }
    Self.queue.sync {
      for name in ["mailbox.json", "ask.json", "look.json"] { Self.remove(folder.appendingPathComponent(name)) }
    }
  }

  /// The record that lies there, and whether the widget may ask.
  func now() -> (record: String?, ask: Bool) {
    guard let folder = folder else { return (nil, false) }
    let file = folder.appendingPathComponent("mailbox.json")
    return Self.queue.sync {
      guard let data = try? Data(contentsOf: file), !data.isEmpty, let id = Self.id(of: file) else { return (nil, false) }
      let gate = try? Data(contentsOf: folder.appendingPathComponent("ask.json"))
      let said = gate.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
      return (String(decoding: data, as: UTF8.self), said?["of"] as? String == id)
    }
  }

  /// The same text as in MailboxLook.swift: it changes with every writing.
  private static func id(of file: URL) -> String? {
    var about = stat()
    guard stat(file.path, &about) == 0 else { return nil }
    #if os(Linux)
    let time = about.st_mtim
    #else
    let time = about.st_mtimespec
    #endif
    return "\(about.st_ino)-\(time.tv_sec)-\(time.tv_nsec)"
  }

  private static func write(_ data: Data, to file: URL) throws {
    try data.write(to: file, options: whole)
    do {
      // Every writing makes a new file, so this is said every time.
      var kept = file
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try kept.setResourceValues(values)
    } catch {
      remove(file)
      throw error
    }
  }

  private static func remove(_ file: URL) {
    do { try FileManager.default.removeItem(at: file) } catch {
      if FileManager.default.fileExists(atPath: file.path) { try? Data().write(to: file) }
    }
  }

  // The widget is drawn while the phone is locked, too, so the file can be read from the first unlocking after a start on.
  #if os(iOS)
  private static let whole: Data.WritingOptions = [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
  #else
  private static let whole: Data.WritingOptions = [.atomic]
  #endif
}

/// The key with which the widget may look, and the sign-in it belongs to.
struct MailboxHeld: Codable, Equatable { let key: String, session: String }

/// Where the key lies: MailboxKeyring.swift. Everything throws when it did not happen or is not known.
protocol MailboxChest {
  func held() throws -> MailboxHeld?
  func put(_ held: MailboxHeld) throws
  func empty() throws
}

/// The files and the key together, for the calls of the app.
struct MailboxDesk {
  struct NotNow: Error {}

  let store: MailboxStore
  let chest: MailboxChest

  /// The files go first and in any case: without a record the widget asks nothing. Throws if the key is still there.
  func clear() throws {
    store.clear()
    try chest.empty()
  }

  /// Not when nobody is signed in: the answer with the key may have come too late.
  func allow(key: String, session: String) throws {
    guard key.count == 64, key.allSatisfy({ "0123456789abcdef".contains($0) }), !session.isEmpty, store.now().record != nil else { throw NotNow() }
    try chest.put(MailboxHeld(key: key, session: session))
  }
}
