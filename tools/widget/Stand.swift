// Only for the run at GitHub, never part of the app. It takes the app's place on the simulator, with the app's name and with the finished widget of
// the app inside, and does what the app does: writes a record with the app's own code and asks for a new drawing. So every state can be
// photographed on the home screen without a way in for tests in the app itself.
//   show RECORD | clear | draw | keychain | look RECORD | left       says in Documents/said.txt what it did
import Security
import SwiftUI
import UIKit
import WidgetKit

@main
struct Stand: App {
  var body: some Scene {
    WindowGroup { Text("Stand-in").task { await Self.work() } }
  }

  static let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

  static func say(_ text: String) {
    try? Data("\(text)\n".utf8).write(to: documents.appendingPathComponent("said.txt"), options: .atomic)
  }

  @MainActor static func work() async {
    let orders = CommandLine.arguments
    // How many widgets iOS knows on the home screen, and which.
    let widgets: String = await withCheckedContinuation { (next: CheckedContinuation<String, Never>) in
      WidgetCenter.shared.getCurrentConfigurations { result in
        let all = (try? result.get()) ?? []
        next.resume(returning: all.map { "\($0.family)" }.sorted().joined(separator: " "))
      }
    }
    if orders.contains("draw") {
      draw()
      say("drawn")
    } else if orders.contains("keychain") {
      say(keychain())
    } else if let at = orders.firstIndex(of: "look"), at + 1 < orders.count {
      do {
        try makeDue(orders[at + 1])
        WidgetCenter.shared.reloadAllTimelines()
        say("due; on the home screen: \(widgets)")
      } catch { say("FAILED: \(error)") }
    } else if orders.contains("left") {
      let status = SecItemCopyMatching(kept as CFDictionary, nil)
      say(status == errSecItemNotFound ? "The key is gone." : "FAILED: the key is still there, or the Keychain does not say: \(status)")
    } else if let at = orders.firstIndex(of: "show"), at + 1 < orders.count {
      do {
        try MailboxStore().show(orders[at + 1])
        WidgetCenter.shared.reloadAllTimelines()
        say("shown; on the home screen: \(widgets)")
      } catch { say("FAILED: \(error)") }
    } else if orders.contains("clear") {
      MailboxStore().clear()
      WidgetCenter.shared.reloadAllTimelines()
      say("cleared; on the home screen: \(widgets)")
    }
  }

  /// Whether a program signed like the app may keep something in the Keychain under the name of the shared folder. An item of its own, made up.
  static func keychain() -> String {
    let item: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "stand-in", kSecAttrAccount as String: "stand-in",
      kSecAttrAccessGroup as String: group,
    ]
    let words = Data("made up".utf8)
    SecItemDelete(item as CFDictionary)
    let new: [String: Any] = [kSecValueData as String: words, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
    let added = SecItemAdd(item.merging(new) { $1 } as CFDictionary, nil)
    var found: CFTypeRef?
    let read = SecItemCopyMatching(item.merging([kSecReturnData as String: true]) { $1 } as CFDictionary, &found)
    let deleted = SecItemDelete(item as CFDictionary)
    // -34018: the program has no entitlement for this group.
    guard added == errSecSuccess, read == errSecSuccess, found as? Data == words, deleted == errSecSuccess else {
      return "FAILED: the Keychain with the group \(group): added \(added), read \(read), deleted \(deleted)"
    }
    return "The Keychain works with the group."
  }

  static let group = Bundle.main.object(forInfoDictionaryKey: "MailboxAppGroup") as? String ?? "?"
  /// Where the app keeps the key of the widget (modules/mailbox-widget/ios/MailboxKeyring.swift).
  static var kept: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "mailbox-look", kSecAttrAccessGroup as String: group,
      kSecAttrSynchronizable as String: false,
    ]
  }

  struct Refused: Error { let status: OSStatus }

  /// As if the app had written its record an hour ago and allowed the widget to ask, with a key that no server knows.
  static func makeDue(_ record: String) throws {
    try MailboxStore().show(record)
    guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("Library/Application Support")
    else { throw MailboxStore.NoFolder() }
    let file = folder.appendingPathComponent("mailbox.json")
    try FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSinceNow: -3600)], ofItemAtPath: file.path)
    try? FileManager.default.removeItem(at: folder.appendingPathComponent("look.json"))
    SecItemDelete(kept as CFDictionary)
    let secret = try JSONSerialization.data(withJSONObject: ["key": String(repeating: "0", count: 64), "session": "made up"])
    let new: [String: Any] = [
      kSecAttrAccount as String: UUID().uuidString, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly, kSecValueData as String: secret,
    ]
    let status = SecItemAdd(kept.merging(new) { $1 } as CFDictionary, nil)
    guard status == errSecSuccess else { throw Refused(status: status) }
    // The same name of the record as in MailboxLook.swift. The last step, because it is the permission.
    var about = stat()
    guard stat(file.path, &about) == 0 else { throw MailboxStore.NoFolder() }
    let id = "\(about.st_ino)-\(about.st_mtimespec.tv_sec)-\(about.st_mtimespec.tv_nsec)"
    try Data("{\"v\":1,\"of\":\"\(id)\"}".utf8).write(to: folder.appendingPathComponent("ask.json"), options: .atomic)
  }

  /// Sheets with everything side by side. Drawn by the widget's own code, but not by the home screen: they are named so.
  @MainActor static func draw() {
    let small = CGSize(width: 158, height: 158), medium = CGSize(width: 338, height: 158)
    let line = MailboxRecord.waitingLine
    let mails = MailboxRecord.Mail.allCases.map { MailboxRecord(mail: $0, line: $0 == .empty ? MailboxRecord.quietLine : line) }
    let colors = MailboxRecord.Color.allCases.flatMap { [MailboxRecord(color: $0), MailboxRecord(mail: .everything, color: $0, line: line)] }
    let one = MailboxRecord(mail: .note, line: line)

    for scheme in [ColorScheme.light, .dark] {
      let name = scheme == .dark ? "dark" : "light"
      save("small-states-\(name)", sheet(mails, small, 4), scheme)
      save("medium-states-\(name)", sheet(mails, medium, 3), scheme)
      save("small-colors-\(name)", sheet(colors, small, 4), scheme)
    }
    // Letters from the smallest to the largest, on the narrowest and on the widest iPhone, and on an iPad.
    let sizes: [DynamicTypeSize] = [.xSmall, .large, .xxLarge, .xxxLarge, .accessibility1, .accessibility3, .accessibility5]
    let cards = [CGSize(width: 321, height: 148), CGSize(width: 364, height: 170), CGSize(width: 379, height: 180)]
    save("medium-letters", AnyView(VStack(spacing: 12) {
      ForEach(sizes, id: \.self) { size in
        HStack(spacing: 12) { ForEach(cards, id: \.width) { card(one, $0).environment(\.dynamicTypeSize, size) } }
      }
    }), .light)
    save("locked", AnyView(HStack(spacing: 12) {
      card(one, small)
      card(one, medium)
    }.environment(\.redactionReasons, .privacy)), .light)
  }

  static func card(_ record: MailboxRecord, _ size: CGSize) -> some View {
    PaperCard(record: record, wide: size.width > size.height).frame(width: size.width, height: size.height)
  }

  static func sheet(_ records: [MailboxRecord], _ size: CGSize, _ columns: Int) -> AnyView {
    let rows = stride(from: 0, to: records.count, by: columns).map { Array(records[$0..<min($0 + columns, records.count)]) }
    return AnyView(VStack(alignment: .leading, spacing: 12) {
      ForEach(rows.indices, id: \.self) { row in
        HStack(spacing: 12) { ForEach(rows[row].indices, id: \.self) { card(rows[row][$0], size) } }
      }
    })
  }

  @MainActor static func save(_ name: String, _ sheet: AnyView, _ scheme: ColorScheme) {
    let picture = ImageRenderer(content: sheet.padding(16).background(scheme == .dark ? Color(white: 0.2) : Color(white: 0.75)).environment(\.colorScheme, scheme).environment(\.displayScale, 2))
    picture.scale = 2
    try? picture.uiImage?.pngData()?.write(to: documents.appendingPathComponent("drawn-\(name).png"))
  }
}

/// On the home screen iOS puts the paper behind the widget and rounds the corners.
struct PaperCard: View {
  @Environment(\.colorScheme) private var scheme
  let record: MailboxRecord
  let wide: Bool

  var body: some View {
    let dark = record.look == .dark || (record.look == .system && scheme == .dark)
    MailboxView(record: record, wide: wide)
      .background(dark ? MailboxInk.dark.card : MailboxInk.light.card)
      .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
  }
}
