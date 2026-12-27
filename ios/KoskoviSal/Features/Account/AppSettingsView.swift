import SwiftUI

// Účet → Nastavení aplikace: the notifications and the look.
struct AppSettingsView: View {
    @AppStorage(Appearance.storageKey) private var appearance = Appearance.system.rawValue
    @Environment(SessionModel.self) private var session
    @Environment(PushModel.self) private var push

    var body: some View {
        BrandSheet(title: "Nastavení aplikace", subtitle: "Upozornění a vzhled") {
            notificationsCard
            appearanceCard
        }
        .presentationDetents([.large])
    }

    private var notificationsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Upozornění", systemImage: "bell.badge")
                .font(.headline)
                .foregroundStyle(Theme.ink)

            ForEach(PushTopic.allCases) { topic in
                Toggle(isOn: Binding(
                    get: { push.topics.contains(topic) },
                    set: { enabled in Task { await push.set(topic, enabled: enabled) } }
                )) {
                    Text(topic.title).font(.subheadline.weight(.medium)).foregroundStyle(Theme.ink)
                }
                .tint(Theme.accent)
            }

            if push.topics.contains(.lessons) && (!session.isSignedIn || session.scheduleName == nil) {
                FieldNote(text: session.isSignedIn
                    ? "Pro připomínky lekcí vyplň v profilu, jak tě píše trenér v rozpisu. Na soustředění stačí jméno a příjmení z profilu."
                    : "Připomínky lekcí fungují s přihlášeným účtem a jménem v rozpisu.")
            } else if push.topics.contains(.lessons) {
                FieldNote(text: "Hodinu před tvou lekcí (\(session.scheduleName ?? "")) přijde upozornění a na zamčené obrazovce i v Dynamic Islandu se spustí odpočet. Na soustředění přijde i před lekcemi z jeho rozpisu a před společným blokem.")
            }

            if !push.topics.isEmpty && push.token != nil {
                Button("Poslat zkušební upozornění") {
                    Task { await push.sendTest() }
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(push.isBusy)
            }

            if let message = push.message {
                Text(message).font(.footnote).foregroundStyle(Theme.inkMuted)
            } else if !push.isAvailable {
                Text("Server zatím upozornění pro aplikaci nemá zapnutá.").font(.footnote).foregroundStyle(Theme.inkMuted)
            } else {
                Text("Dáme vědět o novinkách v klubu, obsazeném sálu, zrušeném tréninku nebo úklidu.")
                    .font(.footnote)
                    .foregroundStyle(Theme.inkMuted)
            }
        }
        .card()
    }

    // Light or dark, as on the web (the sun and moon in its header).
    private var appearanceCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Vzhled", systemImage: "circle.lefthalf.filled")
                .font(.headline)
                .foregroundStyle(Theme.ink)
            ChoicePills(options: Appearance.allCases.map { ($0.rawValue, $0.title) }, selection: $appearance)
        }
        .card()
    }
}
