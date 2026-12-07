// The setup window (first launch) and the "Chats y cuenta" window.

import SwiftUI

extension Color {
    static let ink = Color(red: 0.110, green: 0.106, blue: 0.227)      // #1C1B3A
    static let inkSoft = Color(red: 0.357, green: 0.353, blue: 0.478)  // #5B5A7A
    static let messageBlue = Color(red: 0.180, green: 0.294, blue: 0.859) // #2E4BDB
    static let marker = Color(red: 1.0, green: 0.847, blue: 0.302)     // #FFD84D
    static let cloud = Color(red: 0.933, green: 0.941, blue: 0.980)    // #EEF0FA
    static let mint = Color(red: 0.082, green: 0.643, blue: 0.478)     // #15A47A
    static let paper = Color(red: 0.984, green: 0.984, blue: 0.996)    // #FBFBFE
}

private struct Title: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 30, weight: .heavy))
            .foregroundColor(.ink)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct Copy: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 14))
            .foregroundColor(.inkSoft)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct PrimaryButton: View {
    let title: String
    var disabled = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 14, weight: .semibold))
                .foregroundColor(.white)
                .padding(.horizontal, 22)
                .padding(.vertical, 11)
                .background(Capsule().fill(Color.messageBlue.opacity(disabled ? 0.5 : 1)))
        }
        .buttonStyle(.plain)
        .disabled(disabled)
        .keyboardShortcut(.defaultAction)
    }
}

private struct Steps: View {
    let current: Int
    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<3) { i in
                Capsule().fill(i <= current ? Color.messageBlue : Color.cloud).frame(width: 28, height: 5)
            }
        }
    }
}

// MARK: Setup

struct SetupView: View {
    @ObservedObject var model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 34, height: 34)
                Text("sí sé").font(.system(size: 22, weight: .heavy)).foregroundColor(.ink)
                Spacer()
                if model.step != .done && model.step != .syncing {
                    Steps(current: model.step == .link ? 0 : model.step == .permission ? 1 : 2)
                }
            }
            .padding(.bottom, 28)

            switch model.step {
            case .link: LinkStep(model: model)
            case .permission: PermissionStep(model: model)
            case .pick: PickStep(model: model)
            case .syncing: SyncingStep(model: model)
            case .done: DoneStep(model: model)
            }
            Spacer(minLength: 0)
        }
        .padding(32)
        .frame(width: 520, height: 600)
        .background(Color.paper)
    }
}

private struct LinkStep: View {
    @ObservedObject var model: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Title(text: "Aprende del español que ya hablas")
            Copy(text: "Sí Sé lee el chat que elijas con tu familia y te da lecciones cortitas hechas con tus propios mensajes. Primero, conecta tu cuenta.")
            if let code = model.linkCode {
                VStack(alignment: .leading, spacing: 10) {
                    Copy(text: "Abrimos tu navegador. Entra o crea tu cuenta y confirma este código:")
                    Text(code)
                        .font(.system(size: 34, weight: .bold, design: .monospaced))
                        .foregroundColor(.ink)
                        .padding(.vertical, 8)
                        .padding(.horizontal, 16)
                        .background(RoundedRectangle(cornerRadius: 14).fill(Color.marker))
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Copy(text: "Esperando que confirmes en el navegador…")
                    }
                    Button("Abrir el navegador otra vez") { model.reopenLinkPage() }
                        .buttonStyle(.link)
                }
                .padding(.top, 8)
            } else {
                PrimaryButton(title: "Conectar mi cuenta") { model.startLinking() }
                    .padding(.top, 8)
            }
            if let error = model.linkError {
                Text(error).font(.system(size: 13, weight: .medium)).foregroundColor(.red)
            }
        }
    }
}

private struct PermissionStep: View {
    @ObservedObject var model: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Title(text: "Un permiso para leer Mensajes")
            Copy(text: "macOS protege tus Mensajes. Sí Sé solo lee el chat que elijas en el siguiente paso, y solo analiza tus propios mensajes.")
            VStack(alignment: .leading, spacing: 8) {
                Label("Haz clic en “Abrir Configuración”", systemImage: "1.circle.fill")
                Label("Activa “Sí Sé” en Acceso total al disco", systemImage: "2.circle.fill")
                Label("Si macOS te pide reabrir Sí Sé, dale “Salir y reabrir”", systemImage: "3.circle.fill")
            }
            .font(.system(size: 14))
            .foregroundColor(.ink)
            .padding(.vertical, 6)
            PrimaryButton(title: "Abrir Configuración") { model.openPermissionSettings() }
            HStack(spacing: 8) {
                ProgressView().controlSize(.small)
                Copy(text: "Seguimos aquí; esto avanza solo cuando lo actives.")
            }
        }
        .onAppear { model.watchPermission() }
    }
}

private struct PickStep: View {
    @ObservedObject var model: AppModel
    @State private var selected: ChatSummary?
    @State private var label = ""
    @State private var months: Int? = 3

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Title(text: "¿Con quién te escribes en español?")
            if model.chats.isEmpty {
                HStack(spacing: 8) { ProgressView().controlSize(.small); Copy(text: "Buscando tus chats…") }
            } else {
                ChatList(chats: model.chats, selected: $selected) { chat in
                    selected = chat
                    label = chat.name ?? ""
                }
            }
            if selected != nil {
                HStack(spacing: 12) {
                    TextField("¿Cómo le dices? (Mamá)", text: $label)
                        .textFieldStyle(.roundedBorder)
                        .frame(width: 200)
                    Picker("", selection: $months) {
                        Text("Último mes").tag(Optional(1))
                        Text("Últimos 3 meses").tag(Optional(3))
                        Text("Últimos 6 meses").tag(Optional(6))
                        Text("Último año").tag(Optional(12))
                        Text("Todo").tag(Optional<Int>.none)
                    }
                    .labelsHidden()
                    .frame(width: 160)
                }
                PrimaryButton(title: "Conectar y analizar", disabled: label.trimmingCharacters(in: .whitespaces).isEmpty) {
                    if let chat = selected { model.connect(chat, label: label, sinceMonths: months) }
                }
            }
        }
        .onAppear { model.loadChats() }
    }
}

struct ChatList: View {
    let chats: [ChatSummary]
    @Binding var selected: ChatSummary?
    let onSelect: (ChatSummary) -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 4) {
                ForEach(chats) { chat in
                    let isSelected = selected?.id == chat.id
                    Button { onSelect(chat) } label: {
                        HStack(spacing: 12) {
                            Text(String(chat.displayName.first.map { $0.isNumber || $0 == "(" || $0 == "+" ? "#" : String($0) } ?? "#").uppercased())
                                .font(.system(size: 16, weight: .bold))
                                .foregroundColor(isSelected ? .messageBlue : .messageBlue)
                                .frame(width: 36, height: 36)
                                .background(Circle().fill(isSelected ? Color.white : Color.cloud))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(chat.displayName).font(.system(size: 14, weight: .semibold))
                                Text(chat.preview.isEmpty ? "…" : chat.preview).font(.system(size: 12)).lineLimit(1)
                                    .opacity(0.8)
                            }
                            .foregroundColor(isSelected ? .white : .ink)
                            Spacer()
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 14).fill(isSelected ? Color.messageBlue : Color.clear))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .frame(maxHeight: 280)
    }
}

private struct SyncingStep: View {
    @ObservedObject var model: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Title(text: "Leyendo tus mensajes…")
            if case let .syncing(sent, total) = model.status, total > 0 {
                ProgressView(value: Double(sent), total: Double(total)).tint(.messageBlue)
                Copy(text: "\(sent) de \(total) mensajes. La primera vez puede tardar unos minutos.")
            } else {
                ProgressView().controlSize(.small)
                Copy(text: "Preparando…")
            }
        }
    }
}

private struct DoneStep: View {
    @ObservedObject var model: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Title(text: "¡Listo!")
            if case let .failed(message) = model.status {
                Text(message).font(.system(size: 13, weight: .medium)).foregroundColor(.red)
            } else {
                Copy(text: "Tus lecciones ya se están escribiendo con tus propios mensajes. Sí Sé se queda en la barra de menú y manda los mensajes nuevos solita.")
            }
            PrimaryButton(title: "Abrir mis lecciones") {
                model.openWebsite("lessons")
                NSApp.keyWindow?.close()
            }
            Toggle("Abrir Sí Sé al iniciar sesión", isOn: Binding(get: { model.openAtLogin }, set: { model.setOpenAtLogin($0) }))
                .toggleStyle(.checkbox)
                .foregroundColor(.ink)
        }
    }
}

// MARK: Chats y cuenta

struct SettingsView: View {
    @ObservedObject var model: AppModel
    @State private var adding = false
    @State private var selected: ChatSummary?
    @State private var label = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Title(text: "Chats y cuenta")
            if let email = model.email { Copy(text: "Conectada a \(email)") }

            VStack(alignment: .leading, spacing: 8) {
                ForEach(model.connected) { chat in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(chat.label).font(.system(size: 14, weight: .semibold)).foregroundColor(.ink)
                            Text(chat.lastSyncedAt.map { "Enviado \(RelativeDateTimeFormatter.es.localizedString(for: $0, relativeTo: Date()))" } ?? "Sin enviar todavía")
                                .font(.system(size: 12)).foregroundColor(.inkSoft)
                        }
                        Spacer()
                        Button("Dejar de enviar") { model.remove(chat) }.buttonStyle(.link)
                    }
                    .padding(.vertical, 6)
                    Divider()
                }
            }

            if adding {
                ChatList(chats: model.chats, selected: $selected) { chat in
                    selected = chat
                    label = chat.name ?? ""
                }
                if selected != nil {
                    HStack {
                        TextField("¿Cómo le dices?", text: $label).textFieldStyle(.roundedBorder).frame(width: 200)
                        PrimaryButton(title: "Agregar", disabled: label.trimmingCharacters(in: .whitespaces).isEmpty) {
                            if let chat = selected {
                                model.connect(chat, label: label, sinceMonths: 3)
                                adding = false
                                selected = nil
                            }
                        }
                    }
                }
            } else {
                Button("Agregar otro chat") {
                    adding = true
                    model.loadChats()
                }
            }

            Spacer()
            HStack {
                Button("Abrir mis lecciones") { model.openWebsite("lessons") }
                Spacer()
                Button("Desconectar esta Mac") { model.signOut() }.foregroundColor(.red)
            }
        }
        .padding(28)
        .frame(width: 480, height: 520)
        .background(Color.paper)
    }
}

extension RelativeDateTimeFormatter {
    static let es: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.unitsStyle = .full
        return f
    }()
}
