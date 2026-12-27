import Foundation

/// The one small file that the app writes and the widget reads (docs/WIDGET.md). It lies outside the encrypted database, in the folder both share.
struct MailboxStore {
  struct NoFolder: Error {}

  // Two calls of the app never overlap; the widget only reads.
  private static let queue = DispatchQueue(label: "mailbox-widget")

  /// nil if the app was built without the shared folder.
  let folder: URL?

  init(folder: URL?) { self.folder = folder }

  /// The name of the shared folder is put into Info.plist by plugins/mailbox-widget.js. MailboxRecord.swift looks in the same place.
  init() {
    let group = Bundle.main.object(forInfoDictionaryKey: "MailboxAppGroup") as? String
    folder = group.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }?
      .appendingPathComponent("Library/Application Support", isDirectory: true)
  }

  var file: URL? { folder?.appendingPathComponent("mailbox.json", isDirectory: false) }

  /// Returns once the record is written, whole or not at all.
  func show(_ record: String) throws {
    guard let folder = folder, let file = file else { throw NoFolder() }
    try Self.queue.sync {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try Data(record.utf8).write(to: file, options: Self.whole)
      do {
        // Every writing makes a new file, so this is said every time.
        var kept = file
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try kept.setResourceValues(values)
      } catch {
        Self.remove(file)
        throw error
      }
    }
  }

  /// Returns once the record is gone. If it cannot be deleted, it is emptied, and an empty one is drawn as the closed mailbox.
  func clear() {
    guard let file = file else { return }
    Self.queue.sync { Self.remove(file) }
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
