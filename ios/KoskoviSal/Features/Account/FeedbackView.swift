import SwiftUI

// The "?" in Účet: report a problem or send an idea. Whoever manages the
// accounts gets it on their phone and in Správa → Problémy a nápady.
struct FeedbackView: View {
    let isSignedIn: Bool
    let onSent: (String) -> Void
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
                Text("Něco nefunguje, jak má, nebo ti v aplikaci něco chybí? Napiš nám to.")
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
                as: MessageResponse.self
            )
            onSent(response.message ?? "Odesláno, díky.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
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
}

private struct FeedbackResponse: Decodable {
    let feedback: [FeedbackItem]
}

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
                    Text("Nové").tag(false)
                    Text("Všechny").tag(true)
                }
                .pickerStyle(.segmented)

                AdminState(isLoading: isLoading, error: error, isEmpty: shown.isEmpty, emptyText: showsDone ? "Zatím nikdo nic neposlal." : "Nic nového.")

                ForEach(shown) { item in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Badge(text: item.kind == "problem" ? "Problém" : "Nápad", style: item.kind == "problem" ? Theme.busy : Theme.training)
                            if item.status == "done" {
                                Badge(text: "Vyřízeno", style: Theme.free)
                            }
                            Spacer()
                        }
                        Text(item.message)
                            .font(.body)
                            .foregroundStyle(Theme.ink)
                            .textSelection(.enabled)
                        Text(details(item))
                            .font(.footnote)
                            .foregroundStyle(Theme.inkMuted)
                        HStack(spacing: 10) {
                            Button(item.status == "done" ? "Vrátit mezi nové" : "Vyřízeno") {
                                Task { await setStatus(item, item.status == "done" ? "new" : "done") }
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
        .alert("Smazat zprávu?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) {
            Button("Zpět", role: .cancel) {}
            Button("Smazat", role: .destructive) {
                if let item = deleting {
                    Task { await remove(item) }
                }
            }
        } message: {
            Text("Zpráva zmizí natrvalo. Když je jen vyřízená, stačí Vyřízeno.")
        }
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

    private func setStatus(_ item: FeedbackItem, _ status: String) async {
        do {
            _ = try await API.send("PATCH", "/api/feedback/\(API.segment(item.id))", body: ["status": status], as: Empty.self)
            await load()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func remove(_ item: FeedbackItem) async {
        do {
            _ = try await API.send("DELETE", "/api/feedback/\(API.segment(item.id))", as: Empty.self)
            await load()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
