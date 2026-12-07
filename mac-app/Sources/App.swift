// Sí Sé for Mac.
// First launch: a setup window (connect account → Messages permission → pick a chat).
// After that: lives in the menu bar and sends new messages every 15 minutes.

import AppKit
import SwiftUI

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    let model = AppModel()
    lazy var statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    var setupWindow: NSWindow?
    var settingsWindow: NSWindow?
    var syncTimer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let button = statusItem.button {
            let image = NSImage(systemSymbolName: "text.bubble.fill", accessibilityDescription: "Sí Sé")
            image?.isTemplate = true
            button.image = image
            button.toolTip = "Sí Sé"
        }
        let menu = NSMenu()
        menu.delegate = self // rebuilt each time it opens, so it's always current
        statusItem.menu = menu

        model.onStatusChange = { [weak self] in self?.updateIcon() }

        if model.firstIncompleteStep() != .done {
            showSetup()
        } else {
            Task { await model.syncNow() }
        }

        // Every 15 minutes, and whenever the Mac wakes up
        syncTimer = Timer.scheduledTimer(withTimeInterval: 15 * 60, repeats: true) { [weak self] _ in
            Task { @MainActor in await self?.syncIfReady() }
        }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in await self?.syncIfReady() }
        }
    }

    func syncIfReady() async {
        guard model.firstIncompleteStep() == .done else { return }
        await model.syncNow()
    }

    // Opening the app again (Spotlight, Applications) while it's running
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if model.firstIncompleteStep() != .done { showSetup() } else { showSettings() }
        return false
    }

    // MARK: windows

    private func makeWindow<V: View>(_ title: String, _ view: V) -> NSWindow {
        let window = NSWindow(contentViewController: NSHostingController(rootView: view))
        window.title = title
        window.styleMask = [.titled, .closable, .miniaturizable]
        window.isReleasedWhenClosed = false
        window.center()
        return window
    }

    func showSetup() {
        model.advance()
        if setupWindow == nil { setupWindow = makeWindow("Sí Sé", SetupView(model: model)) }
        NSApp.activate(ignoringOtherApps: true)
        setupWindow?.makeKeyAndOrderFront(nil)
    }

    @objc func showSettings() {
        if model.firstIncompleteStep() != .done { showSetup(); return }
        if settingsWindow == nil { settingsWindow = makeWindow("Chats y cuenta", SettingsView(model: model)) }
        NSApp.activate(ignoringOtherApps: true)
        settingsWindow?.makeKeyAndOrderFront(nil)
    }

    // MARK: menu bar

    func updateIcon() {
        let name: String
        switch model.status {
        case .syncing: name = "ellipsis.bubble.fill"
        case .failed: name = "exclamationmark.bubble.fill"
        default: name = "text.bubble.fill"
        }
        let image = NSImage(systemSymbolName: name, accessibilityDescription: "Sí Sé")
        image?.isTemplate = true
        statusItem.button?.image = image
    }

    var statusText: String {
        if model.firstIncompleteStep() != .done { return "Falta terminar de configurar" }
        switch model.status {
        case .idle: return "Lista"
        case let .syncing(sent, total): return total > 0 ? "Enviando \(sent) de \(total)…" : "Revisando mensajes nuevos…"
        case let .upToDate(date): return "Al día, \(RelativeDateTimeFormatter.es.localizedString(for: date, relativeTo: Date()))"
        case let .failed(message): return message
        }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let status = NSMenuItem(title: statusText, action: nil, keyEquivalent: "")
        status.isEnabled = false
        menu.addItem(status)
        menu.addItem(.separator())

        if model.firstIncompleteStep() != .done {
            menu.addItem(item("Terminar de configurar…", #selector(openSetup)))
        } else {
            menu.addItem(item("Abrir mis lecciones", #selector(openLessons), key: "o"))
            menu.addItem(item("Enviar mensajes nuevos ahora", #selector(syncNowClicked), key: "r"))
            menu.addItem(item("Chats y cuenta…", #selector(showSettings), key: ","))
        }
        menu.addItem(.separator())
        let login = item("Abrir al iniciar sesión", #selector(toggleLogin))
        login.state = model.openAtLogin ? .on : .off
        menu.addItem(login)
        menu.addItem(.separator())
        menu.addItem(item("Salir de Sí Sé", #selector(quit), key: "q"))
    }

    private func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.target = self
        return i
    }

    @objc func openSetup() { showSetup() }
    @objc func openLessons() { model.openWebsite("lessons") }
    @objc func syncNowClicked() { Task { await model.syncNow() } }
    @objc func toggleLogin() { model.setOpenAtLogin(!model.openAtLogin) }
    @objc func quit() { NSApp.terminate(nil) }
}

@main
struct SiSeMain {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.accessory) // menu bar app: no Dock icon
        withExtendedLifetime(delegate) { app.run() }
    }
}
