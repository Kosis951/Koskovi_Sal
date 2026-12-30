import SwiftUI

// Správa → Maily: what the web sent to whom, and what it did not and why.
struct AdminMailsView: View {
    private struct Mail: Decodable, Identifiable {
        let id: Int
        let createdAt: String
        let recipient: String
        let subject: String
        let sent: Bool
        var reason: String?
    }

    private struct Response: Decodable {
        let mails: [Mail]
    }

    @State private var mails: [Mail] = []
    @State private var isLoading = false
    @State private var error: String?
    @State private var onlyFailed = false

    private var shown: [Mail] {
        mails.filter { !onlyFailed || !$0.sent }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Picker("Zobrazit", selection: $onlyFailed) {
                    Text("Všechny").tag(false)
                    Text("Neodeslané").tag(true)
                }
                .pickerStyle(.segmented)

                AdminState(
                    isLoading: isLoading,
                    error: error,
                    isEmpty: shown.isEmpty,
                    emptyText: onlyFailed ? "Všechno se odeslalo." : "Za poslední měsíc zatím žádný mail."
                )

                ForEach(shown) { mail in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Badge(text: mail.sent ? "Odesláno" : "Neodesláno", style: mail.sent ? Theme.free : Theme.busy)
                            Spacer()
                            Text(Dates.dateTime(mail.createdAt)).font(.caption).foregroundStyle(Theme.inkSoft)
                        }
                        Text(mail.recipient)
                            .font(.body.weight(.semibold))
                            .foregroundStyle(Theme.ink)
                            .textSelection(.enabled)
                        Text(mail.subject).font(.footnote).foregroundStyle(Theme.inkMuted)
                        if let reason = mail.reason {
                            Text(reason).font(.footnote).foregroundStyle(Theme.busy.ink)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .card(padding: 12)
                }

                FieldNote(text: "Odesláno znamená, že mail převzala služba Resend. Když ho člověk nemá, ať se podívá do spamu. Záznamy se po měsíci mažou.")
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle("Maily")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }

        do {
            mails = try await API.get("/api/maily", as: Response.self).mails
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}
