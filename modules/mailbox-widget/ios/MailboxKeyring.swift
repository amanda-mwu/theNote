import Foundation
import Security

/// Keeps the key with which the widget may look (docs/WIDGET.md), where only the app and the widget can read it: on this phone, from the first
/// unlocking after a start on, in no backup for another phone. One entry, with a new number each time. ../ios-widget/MailboxKeychain.swift reads it.
struct MailboxKeyring: MailboxChest {
  struct Failed: Error { let status: OSStatus }

  private func entry() throws -> [String: Any] {
    // Without the name iOS would use a part of the Keychain that the widget cannot see, and deleting would miss the entry.
    guard let group = Bundle.main.object(forInfoDictionaryKey: "MailboxAppGroup") as? String else { throw MailboxStore.NoFolder() }
    return [
      kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "mailbox-look", kSecAttrAccessGroup as String: group,
      kSecAttrSynchronizable as String: false,
    ]
  }

  func held() throws -> MailboxHeld? {
    var query = try entry()
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess else { throw Failed(status: status) }
    // An entry that cannot be understood belongs to no sign-in, so the app replaces it.
    return (result as? Data).flatMap { try? JSONDecoder().decode(MailboxHeld.self, from: $0) } ?? MailboxHeld(key: "", session: "")
  }

  func put(_ held: MailboxHeld) throws {
    try empty()
    var item = try entry()
    item[kSecAttrAccount as String] = UUID().uuidString
    item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    item[kSecValueData as String] = try JSONEncoder().encode(held)
    let status = SecItemAdd(item as CFDictionary, nil)
    guard status == errSecSuccess else { throw Failed(status: status) }
  }

  func empty() throws {
    let status = SecItemDelete(try entry() as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw Failed(status: status) }
    if try held() != nil { throw Failed(status: errSecDuplicateItem) }
  }
}
