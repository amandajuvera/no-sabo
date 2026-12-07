// What the app knows and does: linking the account, the Messages permission,
// which chats to send, and syncing them.

import AppKit
import Foundation
import ServiceManagement

enum SetupStep: Equatable {
    case link        // connect your account
    case permission  // Full Disk Access, to read Messages
    case pick        // who do you text in Spanish?
    case syncing     // first sync, with progress
    case done
}

enum SyncStatus: Equatable {
    case idle
    case syncing(sent: Int, total: Int)
    case upToDate(Date)
    case failed(String)
}

@MainActor
final class AppModel: ObservableObject {
    @Published var step: SetupStep = .link
    @Published var linkCode: String?
    @Published var linkError: String?
    @Published var hasPermission = MessagesDB.canRead()
    @Published var chats: [ChatSummary] = []
    @Published var connected: [ConnectedChat] = Settings.chats
    @Published var status: SyncStatus = .idle
    @Published var email: String? = Settings.accountEmail
    @Published var openAtLogin = SMAppService.mainApp.status == .enabled

    var onStatusChange: (() -> Void)?
    private var linkTask: Task<Void, Never>?
    private var permissionTimer: Timer?
    private var isSyncing = false

    var isLinked: Bool { Keychain.load() != nil }

    init() {
        step = firstIncompleteStep()
    }

    func firstIncompleteStep() -> SetupStep {
        if !isLinked { return .link }
        if !MessagesDB.canRead() { return .permission }
        if Settings.chats.isEmpty { return .pick }
        return .done
    }

    func advance() {
        step = firstIncompleteStep()
        if step == .permission { watchPermission() }
        if step == .pick { loadChats() }
    }

    // MARK: 1. Link the account

    func startLinking() {
        linkTask?.cancel()
        linkError = nil
        linkTask = Task {
            do {
                let start = try await API.startLink()
                linkCode = start.code
                if let url = URL(string: start.verifyUrl) { NSWorkspace.shared.open(url) }
                let deadline = Date().addingTimeInterval(TimeInterval(start.expiresInSeconds))
                while !Task.isCancelled && Date() < deadline {
                    try await Task.sleep(nanoseconds: 2_000_000_000)
                    let poll = try await API.pollLink(code: start.code, secret: start.pollSecret)
                    if poll.status == "approved", let token = poll.token {
                        Keychain.save(token)
                        Settings.accountEmail = poll.email
                        email = poll.email
                        linkCode = nil
                        advance()
                        return
                    }
                    if poll.status == "expired" { break }
                }
                if !Task.isCancelled {
                    linkCode = nil
                    linkError = "El código venció. Inténtalo otra vez."
                }
            } catch {
                linkCode = nil
                linkError = error.localizedDescription
            }
        }
    }

    func reopenLinkPage() {
        guard let code = linkCode else { return }
        var comps = URLComponents(url: Settings.serverURL.appendingPathComponent("vincular"), resolvingAgainstBaseURL: false)!
        comps.queryItems = [URLQueryItem(name: "code", value: code)]
        if let url = comps.url { NSWorkspace.shared.open(url) }
    }

    // MARK: 2. Messages permission

    func openPermissionSettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles") {
            NSWorkspace.shared.open(url)
        }
        watchPermission()
    }

    /// Notices when Full Disk Access is turned on, without the person doing anything else
    func watchPermission() {
        permissionTimer?.invalidate()
        permissionTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] timer in
            Task { @MainActor in
                guard let self = self else { timer.invalidate(); return }
                self.hasPermission = MessagesDB.canRead()
                if self.hasPermission {
                    timer.invalidate()
                    if self.step == .permission { self.advance() }
                }
            }
        }
    }

    // MARK: 3. Pick a chat

    func loadChats() {
        Task.detached {
            let list = MessagesDB.listChats()
            await MainActor.run {
                let taken = Set(Settings.chats.map(\.chatId))
                self.chats = list.filter { !taken.contains($0.id) }
            }
        }
    }

    func connect(_ chat: ChatSummary, label: String, sinceMonths: Int?) {
        let since = sinceMonths.map { Calendar.current.date(byAdding: .month, value: -$0, to: Date())! }
        var all = Settings.chats
        all.removeAll { $0.chatId == chat.id }
        all.append(ConnectedChat(chatId: chat.id, label: label.trimmingCharacters(in: .whitespaces), since: since, lastRowId: 0, lastSyncedAt: nil))
        Settings.chats = all
        connected = all
        chats.removeAll { $0.id == chat.id }
        step = .syncing
        if !openAtLogin { setOpenAtLogin(true) } // keep syncing in the background from now on
        Task {
            await syncNow()
            step = .done
        }
    }

    func remove(_ chat: ConnectedChat) {
        Settings.chats = Settings.chats.filter { $0.chatId != chat.chatId }
        connected = Settings.chats
    }

    // MARK: Sync

    /// Sends new messages from each connected chat, in batches, remembering where it left off
    func syncNow() async {
        guard !isSyncing, let token = Keychain.load() else { return }
        guard MessagesDB.canRead() else {
            hasPermission = false
            status = .failed("Sí Sé necesita permiso para leer Mensajes.")
            onStatusChange?()
            return
        }
        isSyncing = true
        defer { isSyncing = false; onStatusChange?() }

        do {
            for chat in Settings.chats {
                let read = await Task.detached {
                    MessagesDB.readMessages(chatIds: [chat.chatId], afterRowId: chat.lastRowId, since: chat.lastRowId == 0 ? chat.since : nil)
                }.value
                let batch = 200
                var sent = 0
                status = .syncing(sent: 0, total: read.messages.count)
                onStatusChange?()
                while sent < read.messages.count {
                    let end = min(sent + batch, read.messages.count)
                    _ = try await API.ingest(label: chat.label, messages: Array(read.messages[sent..<end]), token: token)
                    let upTo = read.rowIds[end - 1]
                    Settings.update(chat.chatId) { $0.lastRowId = upTo } // a failure resumes from here
                    sent = end
                    status = .syncing(sent: sent, total: read.messages.count)
                    onStatusChange?()
                }
                Settings.update(chat.chatId) {
                    $0.lastRowId = max($0.lastRowId, read.maxRowId)
                    $0.lastSyncedAt = Date()
                }
            }
            connected = Settings.chats
            status = .upToDate(Date())
        } catch APIError.notLinked {
            Settings.signOut()
            connected = []
            email = nil
            status = .failed("Esta Mac se desconectó de tu cuenta.")
            step = .link
        } catch {
            status = .failed(error.localizedDescription)
        }
    }

    // MARK: Other

    func setOpenAtLogin(_ on: Bool) {
        do {
            if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
        } catch {
            NSLog("Sí Sé: open at login failed: \(error.localizedDescription)")
        }
        openAtLogin = SMAppService.mainApp.status == .enabled
    }

    func signOut() {
        Settings.signOut()
        connected = []
        email = nil
        status = .idle
        step = .link
    }

    func openWebsite(_ path: String = "lessons") {
        NSWorkspace.shared.open(Settings.serverURL.appendingPathComponent(path))
    }
}
