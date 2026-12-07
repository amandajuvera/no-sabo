// The link between this Mac and a Sí Sé account, and the chats it sends.

import Foundation
import Security

enum Keychain {
    private static let service = "app.sise.mac"
    private static let account = "device-token"

    static func save(_ token: String) {
        delete()
        let item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: Data(token.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        SecItemAdd(item as CFDictionary, nil)
    }

    static func load() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

/// A chat this Mac sends to Sí Sé
struct ConnectedChat: Codable, Identifiable, Hashable {
    var id: String { chatId }
    let chatId: String
    var label: String
    var since: Date?
    var lastRowId: Int64
    var lastSyncedAt: Date?
}

enum Settings {
    private static let defaults = UserDefaults.standard

    /// The Sí Sé website. Developers can point it elsewhere:
    /// `defaults write app.sise.mac ServerURL http://localhost:3000`
    static var serverURL: URL {
        let raw = defaults.string(forKey: "ServerURL")
            ?? (Bundle.main.object(forInfoDictionaryKey: "SiSeServerURL") as? String)
            ?? "https://no-sabo.vercel.app"
        return URL(string: raw) ?? URL(string: "https://no-sabo.vercel.app")!
    }

    static var accountEmail: String? {
        get { defaults.string(forKey: "AccountEmail") }
        set { defaults.set(newValue, forKey: "AccountEmail") }
    }

    static var chats: [ConnectedChat] {
        get {
            guard let data = defaults.data(forKey: "ConnectedChats") else { return [] }
            return (try? JSONDecoder().decode([ConnectedChat].self, from: data)) ?? []
        }
        set { defaults.set(try? JSONEncoder().encode(newValue), forKey: "ConnectedChats") }
    }

    static func update(_ chatId: String, _ change: (inout ConnectedChat) -> Void) {
        var all = chats
        if let i = all.firstIndex(where: { $0.chatId == chatId }) {
            change(&all[i])
            chats = all
        }
    }

    static func signOut() {
        Keychain.delete()
        accountEmail = nil
        chats = []
    }
}
