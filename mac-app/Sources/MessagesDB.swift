// Reads the one chat the person picks from Messages on this Mac (read-only),
// plus names from Contacts so the picker shows "Mamá" instead of a phone number.
// Needs Full Disk Access. Mirrors src/lib/imessage.ts in the web app.

import Foundation
import SQLite3

private let SQLITE_TRANSIENT = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
private let appleEpoch: Double = 978_307_200 // 2001-01-01 in Unix seconds

// Messages stores nanoseconds since 2001 on newer macOS and seconds on older ones
private func dateSeconds(_ col: String) -> String {
    "(CASE WHEN \(col) > 1000000000000 THEN \(col) / 1000000000 ELSE \(col) END)"
}

struct ChatSummary: Identifiable, Hashable {
    let id: String          // chat_identifier: phone number or email
    let name: String?       // from Contacts
    let messageCount: Int
    let lastAt: Date
    let preview: String     // shown only in the picker; never sent anywhere
    var displayName: String { name ?? MessagesDB.formatHandle(id) }
}

struct OutgoingMessage: Encodable {
    let sender: String      // "self" or "partner"
    let sentAt: String      // local time, "yyyy-MM-dd'T'HH:mm:ss"
    let body: String
}

enum MessagesDB {
    static var chatDBPath: String { NSHomeDirectory() + "/Library/Messages/chat.db" }

    /// Full Disk Access check: can we actually open the Messages database?
    static func canRead() -> Bool {
        guard FileManager.default.fileExists(atPath: chatDBPath) else { return false }
        guard let handle = FileHandle(forReadingAtPath: chatDBPath) else { return false }
        handle.closeFile()
        return true
    }

    // MARK: SQLite helpers

    private static func open(_ path: String) -> OpaquePointer? {
        var db: OpaquePointer?
        if sqlite3_open_v2(path, &db, SQLITE_OPEN_READONLY, nil) != SQLITE_OK {
            sqlite3_close(db)
            return nil
        }
        return db
    }

    private static func text(_ stmt: OpaquePointer?, _ i: Int32) -> String? {
        guard let c = sqlite3_column_text(stmt, i) else { return nil }
        return String(cString: c)
    }

    private static func blob(_ stmt: OpaquePointer?, _ i: Int32) -> Data? {
        guard let p = sqlite3_column_blob(stmt, i) else { return nil }
        return Data(bytes: p, count: Int(sqlite3_column_bytes(stmt, i)))
    }

    // MARK: Message text

    /// Since macOS Ventura, `text` is often empty and the words live in `attributedBody`
    /// (a serialized NSAttributedString): "NSString" … 0x2B, a length, then UTF-8 bytes.
    static func decodeAttributedBody(_ data: Data?) -> String? {
        guard let data = data, let marker = data.range(of: Data("NSString".utf8)) else { return nil }
        let bytes = [UInt8](data)
        var i = marker.upperBound
        let limit = min(bytes.count, i + 12)
        while i < limit && bytes[i] != 0x2B { i += 1 }
        guard i < limit else { return nil }
        i += 1
        guard i < bytes.count else { return nil }
        var length = Int(bytes[i])
        if length == 0x81, i + 2 < bytes.count {
            length = Int(bytes[i + 1]) | (Int(bytes[i + 2]) << 8)
            i += 3
        } else if length == 0x82, i + 4 < bytes.count {
            length = Int(bytes[i + 1]) | (Int(bytes[i + 2]) << 8) | (Int(bytes[i + 3]) << 16) | (Int(bytes[i + 4]) << 24)
            i += 5
        } else {
            i += 1
        }
        guard length > 0, i + length <= bytes.count else { return nil }
        return String(bytes: bytes[i..<(i + length)], encoding: .utf8)
    }

    private static let tapbackPrefixes = ["Loved “", "Liked “", "Disliked “", "Laughed at “", "Emphasized “", "Questioned “", "Le encantó “", "Le gustó “", "Le hizo reír “"]

    static func cleanBody(_ s: String?) -> String {
        (s ?? "").replacingOccurrences(of: "\u{FFFC}", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static let localISO: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        return f
    }()

    static func formatHandle(_ id: String) -> String {
        let digits = id.filter(\.isNumber)
        if !id.contains("@"), digits.count == 11, digits.hasPrefix("1") {
            let d = Array(digits)
            return "(\(String(d[1...3]))) \(String(d[4...6]))-\(String(d[7...10]))"
        }
        return id
    }

    // MARK: Contacts names (best effort, stays on this Mac)

    private static func contactDBPaths() -> [String] {
        let root = NSHomeDirectory() + "/Library/Application Support/AddressBook"
        var paths: [String] = []
        let main = root + "/AddressBook-v22.abcddb"
        if FileManager.default.fileExists(atPath: main) { paths.append(main) }
        if let sources = try? FileManager.default.contentsOfDirectory(atPath: root + "/Sources") {
            for s in sources {
                let p = "\(root)/Sources/\(s)/AddressBook-v22.abcddb"
                if FileManager.default.fileExists(atPath: p) { paths.append(p) }
            }
        }
        return paths
    }

    private static func phoneKey(_ s: String) -> String { String(s.filter(\.isNumber).suffix(10)) }

    static func contactNames() -> [String: String] {
        var names: [String: String] = [:]
        for path in contactDBPaths() {
            guard let db = open(path) else { continue }
            defer { sqlite3_close(db) }
            let queries = [
                ("tel", "SELECT p.ZFULLNUMBER, r.ZFIRSTNAME, r.ZLASTNAME, r.ZNICKNAME, r.ZORGANIZATION FROM ZABCDPHONENUMBER p JOIN ZABCDRECORD r ON r.Z_PK = p.ZOWNER"),
                ("mail", "SELECT e.ZADDRESS, r.ZFIRSTNAME, r.ZLASTNAME, r.ZNICKNAME, r.ZORGANIZATION FROM ZABCDEMAILADDRESS e JOIN ZABCDRECORD r ON r.Z_PK = e.ZOWNER"),
            ]
            for (kind, sql) in queries {
                var stmt: OpaquePointer?
                guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { continue }
                defer { sqlite3_finalize(stmt) }
                while sqlite3_step(stmt) == SQLITE_ROW {
                    guard let value = text(stmt, 0) else { continue }
                    let first = text(stmt, 1), last = text(stmt, 2), nick = text(stmt, 3), org = text(stmt, 4)
                    let full = [first, last].compactMap { $0 }.joined(separator: " ")
                    let person = nick ?? (full.isEmpty ? org : full)
                    guard let name = person, !name.isEmpty else { continue }
                    let key = kind == "tel" ? "tel:\(phoneKey(value))" : "mail:\(value.lowercased())"
                    names[key] = name
                }
            }
        }
        return names
    }

    private static func name(for id: String, in names: [String: String]) -> String? {
        id.contains("@") ? names["mail:\(id.lowercased())"] : names["tel:\(phoneKey(id))"]
    }

    // MARK: Chats

    /// Most recent one-on-one chats, for the picker
    static func listChats(limit: Int = 30) -> [ChatSummary] {
        guard let db = open(chatDBPath) else { return [] }
        defer { sqlite3_close(db) }
        let names = contactNames()

        let sql = """
        SELECT c.chat_identifier, COUNT(*), MAX(\(dateSeconds("m.date")))
        FROM chat c
        JOIN chat_message_join cmj ON cmj.chat_id = c.ROWID
        JOIN message m ON m.ROWID = cmj.message_id
        WHERE c.chat_identifier NOT LIKE 'chat%'
        GROUP BY c.ROWID ORDER BY 3 DESC LIMIT ?
        """
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return [] }
        defer { sqlite3_finalize(stmt) }
        sqlite3_bind_int(stmt, 1, Int32(limit))

        var chats: [ChatSummary] = []
        while sqlite3_step(stmt) == SQLITE_ROW {
            guard let id = text(stmt, 0) else { continue }
            let count = Int(sqlite3_column_int64(stmt, 1))
            let last = Date(timeIntervalSince1970: Double(sqlite3_column_int64(stmt, 2)) + appleEpoch)
            chats.append(ChatSummary(id: id, name: name(for: id, in: names), messageCount: count, lastAt: last, preview: lastMessage(db, id)))
        }
        return chats
    }

    private static func lastMessage(_ db: OpaquePointer, _ chatId: String) -> String {
        let sql = """
        SELECT m.text, m.attributedBody FROM message m
        JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
        JOIN chat c ON c.ROWID = cmj.chat_id
        WHERE c.chat_identifier = ? AND m.associated_message_type = 0 AND m.item_type = 0
        ORDER BY m.ROWID DESC LIMIT 5
        """
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return "" }
        defer { sqlite3_finalize(stmt) }
        sqlite3_bind_text(stmt, 1, chatId, -1, SQLITE_TRANSIENT)
        while sqlite3_step(stmt) == SQLITE_ROW {
            let body = cleanBody(text(stmt, 0) ?? decodeAttributedBody(blob(stmt, 1)))
            if !body.isEmpty { return body }
        }
        return ""
    }

    /// Messages after `afterRowId` (and on/after `since`), oldest first
    static func readMessages(chatIds: [String], afterRowId: Int64, since: Date?) -> (messages: [OutgoingMessage], rowIds: [Int64], maxRowId: Int64) {
        guard !chatIds.isEmpty, let db = open(chatDBPath) else { return ([], [], afterRowId) }
        defer { sqlite3_close(db) }

        let placeholders = Array(repeating: "?", count: chatIds.count).joined(separator: ",")
        let sql = """
        SELECT m.ROWID, \(dateSeconds("m.date")), m.is_from_me, m.text, m.attributedBody,
               m.associated_message_type, m.item_type
        FROM message m
        JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
        JOIN chat c ON c.ROWID = cmj.chat_id
        WHERE c.chat_identifier IN (\(placeholders)) AND m.ROWID > ? AND \(dateSeconds("m.date")) >= ?
        ORDER BY m.ROWID
        """
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return ([], [], afterRowId) }
        defer { sqlite3_finalize(stmt) }
        var idx: Int32 = 1
        for id in chatIds {
            sqlite3_bind_text(stmt, idx, id, -1, SQLITE_TRANSIENT)
            idx += 1
        }
        sqlite3_bind_int64(stmt, idx, afterRowId)
        let sinceSeconds = since.map { Int64($0.timeIntervalSince1970 - appleEpoch) } ?? Int64(-1_000_000_000_000)
        sqlite3_bind_int64(stmt, idx + 1, sinceSeconds)

        var messages: [OutgoingMessage] = []
        var rowIds: [Int64] = []
        var maxRow = afterRowId
        while sqlite3_step(stmt) == SQLITE_ROW {
            let rowId = sqlite3_column_int64(stmt, 0)
            maxRow = max(maxRow, rowId)
            // Skip reactions, renames and other non-messages
            guard sqlite3_column_int64(stmt, 5) == 0, sqlite3_column_int64(stmt, 6) == 0 else { continue }
            let body = cleanBody(text(stmt, 3) ?? decodeAttributedBody(blob(stmt, 4)))
            guard !body.isEmpty, !tapbackPrefixes.contains(where: body.hasPrefix) else { continue }
            let date = Date(timeIntervalSince1970: Double(sqlite3_column_int64(stmt, 1)) + appleEpoch)
            messages.append(OutgoingMessage(
                sender: sqlite3_column_int64(stmt, 2) == 1 ? "self" : "partner",
                sentAt: localISO.string(from: date),
                body: String(body.prefix(10_000))
            ))
            rowIds.append(rowId)
        }
        return (messages, rowIds, maxRow)
    }
}
