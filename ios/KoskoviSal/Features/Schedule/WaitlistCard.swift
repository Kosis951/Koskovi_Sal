import SwiftUI

// Waiting for a free time of the visiting trainer: joining, one's place, and
// the time offered to take.
struct WaitlistCard: View {
    let schedule: Int
    let waitlist: ScheduleWaitlist
    // Whom the account can sign up with one tap.
    let names: [String]
    let isSignedIn: Bool
    let onSignIn: () -> Void
    let onTake: (ScheduleWaitlist.Offer) -> Void
    // The message and whether it went wrong.
    let onDone: (String, Bool) -> Void
    @State private var name = ""
    // Writing another name than those offered.
    @State private var isOther = false
    @State private var isSending = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "hourglass")
                    .font(.title3)
                    .foregroundStyle(Theme.accent)
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
                    Text(detail).font(.footnote).foregroundStyle(Theme.inkMuted)
                }
                Spacer(minLength: 0)
            }

            if let mine = waitlist.mine {
                if let offer = mine.offer {
                    Button("Vzít si lekci") { onTake(offer) }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(isSending)
                }
                Button(mine.offer == nil ? "Už nechci čekat" : "Nechci ji") { Task { await change("DELETE") } }
                    .buttonStyle(SecondaryButtonStyle())
                    .disabled(isSending)
            } else if !isSignedIn {
                Button("Přihlásit se a čekat", action: onSignIn)
                    .buttonStyle(SecondaryButtonStyle())
            } else {
                if names.count > 1 {
                    MenuField(
                        label: "Koho zapsat",
                        options: names.map { ($0, $0) } + [("", "Jiné jméno")],
                        selection: Binding(
                            get: { isOther ? "" : name },
                            set: { chosen in
                                isOther = chosen.isEmpty
                                name = chosen
                            }
                        )
                    )
                }
                if names.count < 2 || isOther {
                    FieldBox(label: "Jméno v rozpisu") {
                        TextField("Jan Novák / Eva Dvořáková", text: $name)
                            .textInputAutocapitalization(.words)
                            .autocorrectionDisabled()
                    }
                }
                Button("Přidat mezi náhradníky") { Task { await change("POST") } }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(isSending || name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        .card(padding: 14)
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.accent, lineWidth: waitlist.mine?.offer == nil ? 0 : 2)
        )
        .onAppear {
            if name.isEmpty { name = names.first ?? "" }
        }
    }

    private var title: String {
        guard let mine = waitlist.mine else { return "Náhradníci" }
        return mine.offer == nil ? "Jsi mezi náhradníky, v pořadí \(mine.position)." : "Uvolnila se ti lekce"
    }

    private var detail: String {
        guard let mine = waitlist.mine else {
            return "Když se někdo odepíše, nabídneme jeho čas prvnímu v pořadí. Na potvrzení má 2 hodiny."
                + (waitlist.count > 0 ? " Teď čeká: \(waitlist.count)." : "")
        }
        guard let offer = mine.offer else {
            return "Čekáš jako \(mine.name). Když se uvolní čas, pošleme ti upozornění a budeš mít 2 hodiny na potvrzení."
        }
        return "\(Dates.shortDay(offer.date)) \(offer.start)–\(offer.end). Držíme ti ji do \(Dates.dateTime(offer.until)), pak ji nabídneme dalšímu."
    }

    private func change(_ method: String) async {
        isSending = true
        defer { isSending = false }

        do {
            let answer = try await API.send(
                method,
                "/api/rozpis/nahradnici",
                body: ["id": schedule, "name": name.trimmingCharacters(in: .whitespaces)],
                as: MessageResponse.self
            )
            onDone(answer.message ?? "Hotovo.", false)
        } catch {
            onDone(error.localizedDescription, true)
        }
    }
}
