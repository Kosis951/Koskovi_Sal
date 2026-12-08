import SwiftUI

// The guide to the app's features (Účet → Návod a novinky), opened once by
// itself after an update to a new version. The text is in HelpContent.swift,
// the same as on Android.

struct HelpTopic: Identifiable {
    enum Audience { case all, dancer, trainer, admin }

    let id: String
    let icon: String
    let audience: Audience
    let isNew: Bool
    let title: String
    // Where in the app it is.
    let place: String
    let text: String
    // Opens the screen (AppNavigation.open); nil: nothing to open.
    let path: String?
}

struct HelpView: View {
    @Environment(SessionModel.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var open: Set<String> = []

    private var topics: [HelpTopic] {
        HelpTopic.all.filter { topic in
            switch topic.audience {
            case .all, .dancer: return true
            case .trainer: return session.permissions.lessons == "trainer"
            case .admin: return session.canAdminister
            }
        }
    }

    var body: some View {
        BrandSheet(title: "Návod a novinky", subtitle: "TK Koškovi \(HelpTopic.version)") {
            VStack(alignment: .leading, spacing: 10) {
                Label("Co je nového ve verzi \(HelpTopic.version)", systemImage: "sparkles")
                    .font(.headline)
                    .foregroundStyle(Theme.ink)
                ForEach(HelpTopic.news, id: \.self) { line in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("•").foregroundStyle(Theme.accent)
                        Text(line)
                            .font(.subheadline)
                            .foregroundStyle(Theme.inkMuted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card()

            SectionTitle(text: "Jak co funguje", systemImage: "book")
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 4)

            ForEach(topics) { topic in
                topicCard(topic)
            }

            Button {
                dismiss()
                Task {
                    try? await Task.sleep(for: .milliseconds(400))
                    TourModel.shared.start()
                }
            } label: {
                Label("Pustit průvodce aplikací", systemImage: "hand.point.up.left")
            }
            .buttonStyle(SecondaryButtonStyle())
        }
        .presentationDetents([.large])
    }

    private func topicCard(_ topic: HelpTopic) -> some View {
        let isOpen = open.contains(topic.id)

        return VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation(.snappy) {
                    if isOpen { open.remove(topic.id) } else { open.insert(topic.id) }
                }
            } label: {
                HStack(alignment: .top, spacing: 12) {
                    Image(systemName: topic.icon)
                        .font(.title3)
                        .foregroundStyle(Theme.accent)
                        .frame(minWidth: 28)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(topic.title)
                                .font(.body.weight(.semibold))
                                .foregroundStyle(Theme.ink)
                                .multilineTextAlignment(.leading)
                            if topic.isNew {
                                Badge(text: "Novinka", style: Theme.free)
                            }
                        }
                        Text(topic.place)
                            .font(.caption.weight(.medium))
                            .foregroundStyle(Theme.inkMuted)
                    }
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.down")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.inkSoft)
                        .rotationEffect(.degrees(isOpen ? 180 : 0))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if isOpen {
                Text(topic.text)
                    .font(.subheadline)
                    .foregroundStyle(Theme.inkMuted)
                    .fixedSize(horizontal: false, vertical: true)
                if let path = topic.path {
                    Button {
                        dismiss()
                        AppNavigation.shared.open(path)
                    } label: {
                        Label("Ukázat v aplikaci", systemImage: "arrow.right.circle")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                }
            }
        }
        .card(padding: 14)
    }
}

// Shows the guide once after an update to a new version (for people who
// already use the app; new accounts get the tour after registration).
struct HelpOnUpdate: ViewModifier {
    @Environment(SessionModel.self) private var session
    @AppStorage("helpSeenVersion") private var seenVersion = ""
    @State private var isShown = false

    func body(content: Content) -> some View {
        content
            .task(id: session.isSignedIn) {
                guard session.isSignedIn, seenVersion != HelpTopic.version else { return }
                try? await Task.sleep(for: .seconds(1.5))
                guard !TourModel.shared.isActive, !Demo.isOn else { return }
                isShown = true
            }
            .sheet(isPresented: $isShown, onDismiss: { seenVersion = HelpTopic.version }) {
                HelpView()
            }
    }
}
