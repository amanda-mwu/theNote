import Foundation
import Security

/// Reads the key that the app stored (../ios/MailboxKeyring.swift). The widget never writes one.
struct MailboxKeychain: MailboxKeys {
  /// The name of the shared folder is also the name of the shared part of the Keychain.
  let group: String?

  private struct Kept: Decodable { let key: String }

  private func entry(_ group: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "mailbox-look", kSecAttrAccessGroup as String: group,
      kSecAttrSynchronizable as String: false,
    ]
  }

  func read() -> MailboxKeyFound {
    guard let group = group else { return .none }
    var query = entry(group)
    query[kSecReturnData as String] = true
    query[kSecReturnAttributes as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    // Every other answer, such as before the first unlocking, says nothing about whether there is one.
    if status == errSecItemNotFound { return .none }
    guard status == errSecSuccess, let found = result as? [String: Any], let item = found[kSecAttrAccount as String] as? String,
      let data = found[kSecValueData as String] as? Data, let kept = try? JSONDecoder().decode(Kept.self, from: data)
    else { return .locked }
    return .found(MailboxKey(key: kept.key, item: item))
  }

  func remove(item: String) {
    guard let group = group else { return }
    var query = entry(group)
    query[kSecAttrAccount as String] = item
    SecItemDelete(query as CFDictionary)
  }
}
