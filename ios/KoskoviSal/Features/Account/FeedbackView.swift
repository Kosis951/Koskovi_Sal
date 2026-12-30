import SwiftUI

// The "?" in Účet: report a problem or send an idea. Whoever manages the
// accounts gets it on their phone and in Správa → Problémy a nápady; signed-in
// people then have a chat about it.
struct FeedbackView: View {
    let isSignedIn: Bool
    // What to say, and the chat's id for signed-in people.
    let onSent: (String, String?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var kind = "problem"
    @State private var message = ""
    @State private var contact = ""
    @State private var isSending = false
    @State private var error: String?

    var body: some View {
        BrandSheet(
            title: "Problém nebo nápad",
            subtitle: "Přečteme každou zprávu",
            primaryTitle: "Odeslat",
            primaryDisabled: message.trimmingCharacters(in: .whitespacesAndNewlines).count < 3,
            isWorking: isSending,
            onPrimary: { Task { await send() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Text("Něco nefunguje, jak má, nebo ti v aplikaci něco chybí? Napiš nám to. " + (isSignedIn ? "Odpovíme ti v chatu, najdeš ho v Účtu." : "Když se přihlásíš, odpovíme ti přímo v aplikaci."))
                    .font(.subheadline)
                    .foregroundStyle(Theme.inkMuted)
                Picker("Druh", selection: $kind) {
                    Text("Problém").tag("problem")
                    Text("Nápad na zlepšení").tag("idea")
                }
                .pickerStyle(.segmented)
                FieldBox(label: kind == "problem" ? "Co se stalo?" : "Co bys chtěl/a přidat nebo změnit?") {
                    TextField(
                        kind == "problem" ? "Např. Po klepnutí na Objednat se nic nestane…" : "Např. Bylo by fajn vidět v kalendáři i…",
                        text: $message,
                        axis: .vertical
                    )
                    .lineLimit(5...12)
                    .padding(.vertical, 12)
                }
                if kind == "problem" {
                    Text("Pomůže, když napíšeš, kde v aplikaci to bylo a co jsi zrovna dělal/a.")
                        .font(.caption)
                        .foregroundStyle(Theme.inkSoft)
                }
                if !isSignedIn {
                    FieldBox(label: "Kontakt (nepovinné)") {
                        TextField("E-mail nebo telefon, ať ti můžeme odpovědět", text: $contact)
                            .textInputAutocapitalization(.never)
                    }
                }
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
        .presentationDetents([.large])
    }

    private var platform: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? ""
        let build = info?["CFBundleVersion"] as? String ?? ""
        return "ios \(version) (\(build))"
    }

    private func send() async {
        isSending = true
        defer { isSending = false }

        do {
            let response = try await API.send(
                "POST",
                "/api/feedback",
                body: ["contact": isSignedIn ? "" : contact, "kind": kind, "message": message, "platform": platform],
                as: FeedbackSent.self
            )
            onSent(response.message ?? "Odesláno, díky.", response.id)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct FeedbackSent: Decodable {
    let message: String?
    let id: String?
}

// --- Správa ---

struct FeedbackItem: Decodable, Identifiable, Hashable {
    let id: String
    let kind: String
    let message: String
    let status: String
    let createdAt: String
    var authorName: String?
    var username: String?
    var contact: String?
    var platform: String?
    // "high", "normal" or "low"; an older web leaves these out.
    var priority: String?
    var messageCount: Int?
    var unread: Bool?
    var awaitsReply: Bool?
}

private struct FeedbackResponse: Decodable {
    let feedback: [FeedbackItem]
}

// Each one is a ticket: the urgent ones first, with a chat with its sender.
struct AdminFeedbackView: View {
    @State private var items: [FeedbackItem] = []
    @State private var isLoading = false
    @State private var error: String?
    @State private var showsDone = false
    @State private var deleting: FeedbackItem?

    private var shown: [FeedbackItem] {
        items.filter { showsDone || $0.status == "new" }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Picker("Zobrazit", selection: $showsDone) {
                    Text("Otevřené").tag(false)
                    Text("Všechny").tag(true)
                }
                .pickerStyle(.segmented)

                AdminState(isLoading: isLoading, error: error, isEmpty: shown.isEmpty, emptyText: showsDone ? "Zatím nikdo nic neposlal." : "Nic otevřeného.")

                ForEach(shown) { item in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Badge(text: item.kind == "problem" ? "Problém" : "Nápad", style: item.kind == "problem" ? Theme.busy : Theme.training)
                            if item.status == "done" {
                                Badge(text: "Vyřízeno", style: Theme.free)
                            }
                            if item.unread == true {
                                Badge(text: "Nepřečtené", style: Theme.event)
                            } else if item.awaitsReply == true, item.username != nil {
                                Badge(text: "Čeká na odpověď", style: Theme.cleanup)
                            }
                            Spacer()
                            if let priority = item.priority {
                                priorityMenu(item, priority)
                            }
                        }
                        Text(item.message)
                            .font(.body)
                            .foregroundStyle(Theme.ink)
                            .textSelection(.enabled)
                        Text(details(item))
                            .font(.footnote)
                            .foregroundStyle(Theme.inkMuted)
                        HStack(spacing: 10) {
                            if item.priority != nil {
                                Button(chatTitle(item)) {
                                    AppNavigation.shared.openedTicket = TicketLink(id: item.id)
                                }
                                .buttonStyle(SecondaryButtonStyle())
                            }
                            Button(item.status == "done" ? "Znovu otevřít" : "Vyřízeno") {
                                Task { await change(item, ["status": item.status == "done" ? "new" : "done"]) }
                            }
                            .buttonStyle(SecondaryButtonStyle())
                            Button(role: .destructive) {
                                deleting = item
                            } label: {
                                Image(systemName: "trash")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Theme.busy.ink)
                                    .frame(width: 40, height: 40)
                            }
                            .accessibilityLabel("Smazat")
                        }
                    }
                    .card()
                }
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle("Problémy a nápady")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        // The chat marks a ticket read and moves it up.
        .onChange(of: AppNavigation.shared.openedTicket) { _, opened in
            if opened == nil { Task { await load() } }
        }
        .alert("Smazat zprávu?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) {
            Button("Zpět", role: .cancel) {}
            Button("Smazat", role: .destructive) {
                if let item = deleting {
                    Task { await remove(item) }
                }
            }
        } message: {
            Text("Zmizí natrvalo i s chatem, také odesílateli. Když je jen vyřízená, stačí Vyřízeno.")
        }
    }

    private func chatTitle(_ item: FeedbackItem) -> String {
        if item.username == nil { return "Otevřít" }
        let count = item.messageCount ?? 0
        return count > 0 ? "Chat (\(count))" : "Odepsat"
    }

    private func priorityMenu(_ item: FeedbackItem, _ priority: String) -> some View {
        Menu {
            ForEach(ticketPriorities, id: \.0) { value, title in
                Button {
                    Task { await change(item, ["priority": value]) }
                } label: {
                    if value == priority {
                        Label(title, systemImage: "checkmark")
                    } else {
                        Text(title)
                    }
                }
            }
        } label: {
            Badge(
                text: (ticketPriorities.first { $0.0 == priority }?.1 ?? "Běžná") + " ▾",
                style: priority == "high" ? Theme.busy : priority == "low" ? Theme.closed : Theme.training
            )
        }
        .accessibilityLabel("Priorita: \(ticketPriorities.first { $0.0 == priority }?.1 ?? "Běžná")")
    }

    private func details(_ item: FeedbackItem) -> String {
        let platform = item.platform?
            .replacingOccurrences(of: "ios", with: "iPhone")
            .replacingOccurrences(of: "android", with: "Android")
        let when = Dates.isoDate(item.createdAt).map { $0.formatted(.dateTime.day().month().hour().minute()) }
        return [item.authorName ?? "Bez přihlášení", item.contact, platform, when]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }

        do {
            items = try await API.get("/api/feedback", as: FeedbackResponse.self).feedback
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func change(_ item: FeedbackItem, _ patch: [String: Any]) async {
        do {
            _ = try await API.send("PATCH", "/api/feedback/\(API.segment(item.id))", body: patch, as: Empty.self)
            await load()
            await TicketsModel.shared.load()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func remove(_ item: FeedbackItem) async {
        do {
            _ = try await API.send("DELETE", "/api/feedback/\(API.segment(item.id))", as: Empty.self)
            await load()
            await TicketsModel.shared.load()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private let ticketPriorities = [("high", "Vysoká"), ("normal", "Běžná"), ("low", "Nízká")]
