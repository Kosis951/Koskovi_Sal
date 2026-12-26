import SwiftUI

private struct GuestLink: Decodable, Identifiable {
    let id: String
    let lessons: Int
    let link: String
    let name: String
    let note: String
}

private struct GuestLinks: Decodable {
    let guests: [GuestLink]
    let message: String?
}

// In Rozpis lekcí: links for couples without an account (from another club),
// their lessons at this camp until it is over.
struct CampGuestsCard: View {
    let campId: String
    // The number of their lessons changes with the saved timetable.
    let updatedAt: String?
    @State private var guests: [GuestLink] = []
    @State private var partner = ""
    @State private var partnerka = ""
    @State private var isWorking = false
    @State private var notice: String?
    @State private var error: String?
    @State private var deleting: GuestLink?

    private var path: String { "/api/soustredeni/\(API.segment(campId))/hoste" }
    private var hasName: Bool { !(partner + partnerka).trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Odkaz pro cizí pár")
            FieldNote(text: "Pro pár bez účtu. Napiš jména tak, jak jsou v přihlášce, a pošli jim odkaz: bez přihlášení v něm uvidí svoje lekce. Den po skončení soustředění se odkaz sám smaže.")
            FieldBox(label: "Partner") { nameField($partner) }
            FieldBox(label: "Partnerka") { nameField($partnerka) }
            Button("Vytvořit odkaz") { Task { await send("POST", ["names": [partner, partnerka]]) } }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(isWorking || !hasName)
            if let notice { NoticeBanner(text: notice) }
            if let error { ErrorBanner(text: error) }
            ForEach(guests) { guest in
                Divider()
                VStack(alignment: .leading, spacing: 2) {
                    Text(guest.name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text(guest.note)
                        .font(.caption.weight(guest.lessons > 0 ? .regular : .semibold))
                        .foregroundStyle(guest.lessons > 0 ? Theme.inkMuted : Theme.accent)
                }
                HStack(spacing: 14) {
                    if let url = URL(string: guest.link) {
                        Link("Otevřít", destination: url)
                        ShareLink(item: url) { Label("Poslat", systemImage: "square.and.arrow.up") }
                    }
                    Spacer(minLength: 4)
                    Button("Smazat") { deleting = guest }.disabled(isWorking)
                }
                .buttonStyle(.borderless)
                .font(.subheadline.weight(.semibold))
                .tint(Theme.accent)
                .frame(minHeight: 36)
            }
        }
        .card()
        .task(id: updatedAt) { await load() }
        .alert(
            "Smazat odkaz?",
            isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
            presenting: deleting
        ) { guest in
            Button("Smazat", role: .destructive) { Task { await send("DELETE", ["id": guest.id]) } }
            Button("Zpět", role: .cancel) {}
        } message: { guest in
            Text("Odkaz pro \(guest.name) přestane hned fungovat.")
        }
    }

    private func nameField(_ name: Binding<String>) -> some View {
        TextField("Jméno a příjmení", text: name)
            .textInputAutocapitalization(.words)
            .autocorrectionDisabled()
    }

    private func load() async {
        guard !Demo.isOn, let answer = try? await API.get(path, as: GuestLinks.self) else { return }
        guests = answer.guests
    }

    private func send(_ method: String, _ body: [String: Any]) async {
        isWorking = true
        defer { isWorking = false }

        do {
            let answer = try await API.send(method, path, body: body, as: GuestLinks.self)
            guests = answer.guests
            notice = answer.message
            error = nil
            if method == "POST" {
                partner = ""
                partnerka = ""
            }
        } catch {
            notice = nil
            self.error = error.localizedDescription
        }
    }
}
