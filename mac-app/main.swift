// Sí Sé menu bar app.
// Lives in the menu bar (no Dock icon), starts the Sí Sé server in the background,
// opens it in the browser, and can start automatically when you log in.
// Built by mac-app/build-app.sh with `swiftc`; no Xcode project needed.

import AppKit
import ServiceManagement

let port = 3000
let appURL = URL(string: "http://localhost:\(port)")!
let fullDiskAccessSettings = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")!

final class AppDelegate: NSObject, NSApplicationDelegate {
    enum State: Equatable {
        case starting
        case ready
        case stopped
        case failed(String)
    }

    lazy var statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    let repoPath: String
    let pathEnv: String
    let logURL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/NoSabo.log")

    var server: Process?
    var pollTimer: Timer?
    var openWhenReady = true
    var startedAt = Date()
    var state: State = .starting {
        didSet { refreshMenu() }
    }

    override init() {
        let info = Bundle.main.infoDictionary ?? [:]
        repoPath = info["NoSaboRepo"] as? String ?? NSHomeDirectory() + "/no-sabo"
        pathEnv = info["NoSaboPath"] as? String ?? "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        super.init()
    }

    // MARK: lifecycle

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let button = statusItem.button {
            let image = NSImage(systemSymbolName: "text.bubble.fill", accessibilityDescription: "Sí Sé")
            image?.isTemplate = true
            button.image = image
            button.toolTip = "Sí Sé"
        }
        refreshMenu()

        if !hasFullDiskAccess() {
            askForFullDiskAccess()
        }

        // If Sí Sé is already running (for example, started from Terminal), just use it
        checkServing { up in
            if up {
                self.state = .ready
                self.openApp()
            } else {
                self.startServer()
            }
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        stopServer()
    }

    // Opening the app again (Spotlight, Applications, Dock) while it's running: open the website,
    // since the menu bar icon can be hidden (for example, behind the notch)
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if state == .ready {
            openApp()
        } else {
            openWhenReady = true // pollUntilReady opens it as soon as it's up
            if server == nil {
                checkServing { up in
                    if up {
                        self.state = .ready
                        self.openApp()
                    } else {
                        self.startServer()
                    }
                }
            }
        }
        return false
    }

    // MARK: server

    func startServer() {
        guard server == nil else { return }

        let fm = FileManager.default
        try? fm.createDirectory(at: logURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        if !fm.fileExists(atPath: logURL.path) {
            fm.createFile(atPath: logURL.path, contents: nil)
        }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/zsh")
        process.arguments = ["-c", "exec ./mac-app/serve.sh"]
        process.currentDirectoryURL = URL(fileURLWithPath: repoPath)
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = pathEnv
        env["NOSABO_PORT"] = String(port)
        process.environment = env

        if let log = try? FileHandle(forWritingTo: logURL) {
            log.seekToEndOfFile()
            process.standardOutput = log
            process.standardError = log
        }

        process.terminationHandler = { [weak self] proc in
            DispatchQueue.main.async {
                guard let self = self, self.server === proc else { return }
                self.server = nil
                self.pollTimer?.invalidate()
                if self.state != .stopped {
                    self.state = .failed("Se detuvo (código \(proc.terminationStatus)). Mira el registro.")
                }
            }
        }

        do {
            try process.run()
            server = process
            startedAt = Date()
            state = .starting
            pollUntilReady()
        } catch {
            state = .failed("No se pudo iniciar: \(error.localizedDescription)")
        }
    }

    func stopServer() {
        pollTimer?.invalidate()
        guard let process = server else { return }
        state = .stopped
        server = nil
        process.terminate() // SIGTERM; the server shuts down cleanly
        let pid = process.processIdentifier
        DispatchQueue.global().asyncAfter(deadline: .now() + 4) {
            if process.isRunning { kill(pid, SIGKILL) }
        }
    }

    // The first start can include building the app, so wait patiently (up to 15 minutes)
    func pollUntilReady() {
        pollTimer?.invalidate()
        pollTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] timer in
            guard let self = self else { timer.invalidate(); return }
            if Date().timeIntervalSince(self.startedAt) > 15 * 60 {
                timer.invalidate()
                self.state = .failed("Tardó demasiado en iniciar. Mira el registro.")
                return
            }
            self.checkServing { up in
                guard up, self.state == .starting else { return }
                timer.invalidate()
                self.state = .ready
                if self.openWhenReady {
                    self.openWhenReady = false
                    self.openApp()
                }
            }
        }
    }

    func checkServing(_ done: @escaping (Bool) -> Void) {
        var request = URLRequest(url: appURL)
        request.timeoutInterval = 1.5
        URLSession.shared.dataTask(with: request) { _, response, error in
            let ok = error == nil && ((response as? HTTPURLResponse)?.statusCode ?? 500) < 500
            DispatchQueue.main.async { done(ok) }
        }.resume()
    }

    // MARK: Full Disk Access (to read the one chat you pick in Messages)

    func hasFullDiskAccess() -> Bool {
        let chatDB = NSHomeDirectory() + "/Library/Messages/chat.db"
        guard FileManager.default.fileExists(atPath: chatDB) else { return true } // nothing to read yet
        if let handle = FileHandle(forReadingAtPath: chatDB) {
            handle.closeFile()
            return true
        }
        return false
    }

    func askForFullDiskAccess() {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = "Sí Sé necesita un permiso"
        alert.informativeText = "Para leer el chat que elijas en Mensajes, activa “Sí Sé” en Acceso total al disco. Después, cierra Sí Sé desde la barra de menú y ábrelo otra vez."
        alert.addButton(withTitle: "Abrir Configuración")
        alert.addButton(withTitle: "Ahora no")
        if alert.runModal() == .alertFirstButtonReturn {
            NSWorkspace.shared.open(fullDiskAccessSettings)
        }
    }

    // MARK: menu

    var statusText: String {
        switch state {
        case .starting: return "Iniciando… (la primera vez tarda un poco)"
        case .ready: return "Sí Sé está corriendo"
        case .stopped: return "Detenido"
        case .failed(let message): return message
        }
    }

    func refreshMenu() {
        let menu = NSMenu()

        let status = NSMenuItem(title: statusText, action: nil, keyEquivalent: "")
        status.isEnabled = false
        menu.addItem(status)
        menu.addItem(.separator())

        let open = NSMenuItem(title: "Abrir Sí Sé", action: #selector(openApp), keyEquivalent: "o")
        open.target = self
        open.isEnabled = state == .ready
        menu.addItem(open)

        let restart = NSMenuItem(title: state == .ready || state == .starting ? "Reiniciar" : "Iniciar", action: #selector(restartServer), keyEquivalent: "r")
        restart.target = self
        menu.addItem(restart)

        menu.addItem(.separator())

        let login = NSMenuItem(title: "Abrir al iniciar sesión", action: #selector(toggleOpenAtLogin), keyEquivalent: "")
        login.target = self
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off
        menu.addItem(login)

        if !hasFullDiskAccess() {
            let fda = NSMenuItem(title: "Dar acceso a Mensajes…", action: #selector(openFullDiskAccess), keyEquivalent: "")
            fda.target = self
            menu.addItem(fda)
        }

        let log = NSMenuItem(title: "Ver registro", action: #selector(showLog), keyEquivalent: "")
        log.target = self
        menu.addItem(log)

        menu.addItem(.separator())

        let quit = NSMenuItem(title: "Salir de Sí Sé", action: #selector(quit), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)

        statusItem.menu = menu
    }

    // MARK: actions

    @objc func openApp() {
        NSWorkspace.shared.open(appURL)
    }

    @objc func restartServer() {
        openWhenReady = false
        stopServer()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            self.checkServing { up in
                if up { self.state = .ready } else { self.startServer() }
            }
        }
    }

    @objc func toggleOpenAtLogin() {
        do {
            if SMAppService.mainApp.status == .enabled {
                try SMAppService.mainApp.unregister()
            } else {
                try SMAppService.mainApp.register()
            }
        } catch {
            let alert = NSAlert()
            alert.messageText = "No se pudo cambiar"
            alert.informativeText = error.localizedDescription
            alert.runModal()
        }
        refreshMenu()
    }

    @objc func openFullDiskAccess() {
        NSWorkspace.shared.open(fullDiskAccessSettings)
    }

    @objc func showLog() {
        NSWorkspace.shared.open(logURL)
    }

    @objc func quit() {
        stopServer()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            NSApp.terminate(nil)
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory) // menu bar only, no Dock icon
app.run()
