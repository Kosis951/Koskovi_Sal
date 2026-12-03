import Observation
import SwiftUI

// --- Data (as GET /api/info on the web) ---

@MainActor
@Observable
final class InfoModel {
    static let shared = InfoModel()

    private static let seenKey = "info.seen"

    private(set) var overview: InfoOverview?
    private(set) var isLoading = false
    var error: String?
    // When the newest announcement the person has seen was added.
    private var seen: String

    private init() {
        if let saved = UserDefaults.standard.string(forKey: Self.seenKey) {
            seen = saved
        } else {
            // A new installation: only what was added in the last week is new.
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            seen = formatter.string(from: Date().addingTimeInterval(-7 * 24 * 3600))
        }
    }

    // The number on the tab.
    var unread: Int {
        if Demo.isOn || TourModel.shared.isActive { return 0 }
        return overview?.announcements.filter { $0.createdAt > seen }.count ?? 0
    }

    func load() async {
        if Demo.isOn || TourModel.shared.isActive {
            overview = Demo.info
            error = nil
            return
        }

        isLoading = true
        defer { isLoading = false }

        do {
            let loaded = try await API.get("/api/info", as: InfoOverview.self)
            // The guide may have started meanwhile, with its own data.
            guard !TourModel.shared.isActive else { return }
            overview = loaded
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func markSeen() {
        guard !Demo.isOn, !TourModel.shared.isActive,
              let newest = overview?.announcements.map(\.createdAt).max(), newest > seen else { return }
        seen = newest
        UserDefaults.standard.set(newest, forKey: Self.seenKey)
    }
}

// What goes on in the club: today in the hall, the visiting trainer, what is
// coming, and announcements from the club's managers.
struct InfoScreen: View {
    @Environment(SessionModel.self) private var session
    @Environment(PushModel.self) private var push
    @Environment(\.refreshApp) private var refreshApp
    @State private var editing: AnnouncementDraft?
    @State private var deleting: Announcement?
    // An announcement whose notification goes out again (a reminder).
    @State private var resending: Announcement?
    @State private var notice: String?
    private var model: InfoModel { InfoModel.shared }

    private var canEdit: Bool {
        session.canEditNews && model.overview?.canEdit == true && !TourModel.shared.isActive
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if let notice {
                        NoticeBanner(text: notice)
                    }
                    if let error = model.error {
                        ErrorBanner(text: error)
                    }

                    if let overview = model.overview {
                        VStack(spacing: 14) {
                            if session.isSignedIn && !TourModel.shared.isActive {
                                if session.permissions.lessons == "trainer" {
                                    StudentsSection()
                                } else {
                                    DiaryLinkCard()
                                }
                            }
                            nowCards(overview)
                            if !TourModel.shared.isActive && !CampModel.shared.mine.isEmpty {
                                SectionTitle(text: "Moje přihlášky", systemImage: "checkmark.seal")
                                    .padding(.top, 4)
                                ForEach(CampModel.shared.mine) { item in
                                    Button { AppNavigation.shared.pendingRegistration = item.token } label: { MyCampRow(item: item) }
                                        .buttonStyle(.plain)
                                }
                            }
                            if !overview.plannedItems.isEmpty {
                                SectionTitle(text: "Plánované akce", systemImage: "calendar.badge.clock")
                                    .padding(.top, 4)
                                ForEach(overview.plannedItems, id: \.self) { item in
                                    NowCard(
                                        icon: "tent",
                                        title: item.title,
                                        text: "\(Self.range(item.from, item.to))\n\(item.label)",
                                        isWarning: item.isWarning,
                                        action: item.link.map { link in { AppNavigation.shared.open(link) } }
                                    )
                                }
                            }
                        }
                        .tourTarget(.info)

                        if !session.isSignedIn {
                            FieldNote(text: "Některá soustředění jsou nejdřív jen pro členy TK Koškovi nebo pro přihlášené. Přihlásíš se v Účtu.")
                        }

                        SectionTitle(text: "Oznámení", systemImage: "megaphone")
                            .padding(.top, 4)
                        if overview.announcements.isEmpty {
                            EmptyCard(icon: "megaphone", title: "Zatím nic", text: "Až správce klubu něco oznámí, najdeš to tady.")
                        }
                        ForEach(overview.announcements) { item in
                            AnnouncementCard(
                                item: item,
                                onEdit: canEdit ? { editing = AnnouncementDraft(item) } : nil,
                                onDelete: canEdit ? { deleting = item } : nil,
                                onResend: canEdit ? { resending = item } : nil
                            )
                        }

                        if !push.topics.contains(.news) && !Demo.isOn {
                            pushCard
                        }
                    } else if model.isLoading {
                        ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
            }
            .tourScroll(.info)
            .pageBackground()
            .safeAreaInset(edge: .top, spacing: 0) {
                BrandHeader(title: "Info", subtitle: "Co se děje v klubu") {
                    if canEdit {
                        HeaderButton(systemImage: "plus", label: "Přidat oznámení") {
                            editing = AnnouncementDraft()
                        }
                    }
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            // Only for pictures of these screens (Demo).
            .navigationDestination(isPresented: .constant(Demo.opens == "diary")) {
                DiaryScreen(coupleKey: nil).toolbar(.visible, for: .navigationBar)
            }
            .tourOverlay(.info)
            .refreshable {
                async let info: Void = model.load()
                async let app: Void = refreshApp()
                _ = await (info, app)
                model.markSeen()
            }
            .task {
                await model.load()
                model.markSeen()
            }
            .onDisappear { model.markSeen() }
            .campSheets()
            .sheet(item: $editing) { draft in
                AnnouncementEditView(draft: draft) { message in
                    notice = message
                }
            }
            .alert("Smazat oznámení?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting) { item in
                Button("Smazat", role: .destructive) { Task { await delete(item) } }
                Button("Zrušit", role: .cancel) {}
            } message: { item in
                Text("„\(item.title)“ zmizí z Info všem.")
            }
            .alert("Poslat znovu upozornění?", isPresented: Binding(get: { resending != nil }, set: { if !$0 { resending = nil } }), presenting: resending) { item in
                Button("Poslat") { Task { await resend(item) } }
                Button("Zrušit", role: .cancel) {}
            } message: { item in
                Text("„\(item.title)“ přijde znovu jako upozornění do telefonů.")
            }
        }
    }

    @ViewBuilder
    private func nowCards(_ overview: InfoOverview) -> some View {
        if let schedule = overview.schedule {
            NowCard(icon: "list.bullet.rectangle", title: schedule.title, text: Self.range(schedule.from, schedule.to)) {
                AppNavigation.shared.openLessons(.schedule)
            }
        }
        if !overview.today.isEmpty {
            NowCard(icon: "calendar", title: "Dnes v sále", text: todayText(overview.today)) {
                AppNavigation.shared.tab = .calendar
            }
        }
        if overview.schedule == nil && overview.today.isEmpty {
            EmptyCard(
                icon: "checkmark.circle",
                title: "Dnes nic mimořádného",
                text: "Žádný externí trenér se teď nechystá."
            )
        }
    }

    private func todayText(_ items: [InfoToday]) -> String {
        items
            .map { "\($0.kind == "cancelled" ? "Odpadá " : "")\($0.start)–\($0.end) \($0.title)" }
            .joined(separator: "\n")
    }

    private static func range(_ from: String, _ to: String) -> String {
        from == to ? Dates.dayTitle(from) : "\(Dates.dayTitle(from)) – \(Dates.dayTitle(to))"
    }

    private var pushCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Chceš to vědět hned?", systemImage: "bell.badge")
                .font(.headline)
                .foregroundStyle(Theme.ink)
            Text("Zapni si oznámení klubu a nový rozpis nebo důležitá zpráva ti přijde do telefonu.")
                .font(.footnote)
                .foregroundStyle(Theme.inkMuted)
            Button("Zapnout oznámení") { Task { await push.set(.news, enabled: true) } }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(push.isBusy)
            if let message = push.message {
                FieldNote(text: message)
            }
        }
        .card()
    }

    private func resend(_ item: Announcement) async {
        do {
            let response = try await API.send(
                "POST",
                "/api/info/\(API.segment(item.id))",
                body: ["action": "notify"],
                as: MessageResponse.self
            )
            notice = response.message
        } catch {
            model.error = error.localizedDescription
        }
    }

    private func delete(_ item: Announcement) async {
        do {
            let response = try await API.send("DELETE", "/api/info/\(API.segment(item.id))", as: MessageResponse.self)
            notice = response.message
            await model.load()
        } catch {
            model.error = error.localizedDescription
        }
    }
}

// One thing that goes on now; tapping it opens where it belongs.
private struct NowCard: View {
    let icon: String
    let title: String
    let text: String
    var isWarning = false
    let action: (() -> Void)?

    var body: some View {
        if let action {
            Button(action: action) { content(showsArrow: true) }
                .buttonStyle(.plain)
        } else {
            content(showsArrow: false)
        }
    }

    private func content(showsArrow: Bool) -> some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.headline)
                .foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.gradient))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                Text(text)
                    .font(.footnote.weight(isWarning ? .semibold : .regular))
                    .foregroundStyle(isWarning ? Theme.busy.ink : Theme.inkMuted)
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 4)
            if showsArrow {
                Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
            }
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }
}

private struct AnnouncementCard: View {
    let item: Announcement
    let onEdit: (() -> Void)?
    let onDelete: (() -> Void)?
    var onResend: (() -> Void)? = nil

    private var icon: String {
        switch item.kind {
        case "schedule": return "list.bullet.rectangle"
        case "lessons": return "figure.dance"
        case "hall": return "calendar"
        case "camp": return "tent"
        default: return "megaphone.fill"
        }
    }

    private var link: (title: String, open: () -> Void)? {
        switch item.kind {
        case "schedule": return ("Otevřít rozpis", { AppNavigation.shared.openLessons(.schedule) })
        case "lessons": return ("Otevřít lekce", { AppNavigation.shared.openLessons(.trainers) })
        case "camp":
            // Several camps are right above, among the planned events.
            guard CampModel.shared.camps.count == 1, let camp = CampModel.shared.camps.first else { return nil }
            return ("Přihláška na soustředění", { AppNavigation.shared.pendingCamp = camp.id })
        case "hall": return ("Otevřít kalendář", { AppNavigation.shared.tab = .calendar })
        default: return nil
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: icon)
                    .font(.headline)
                    .foregroundStyle(Theme.accent)
                    .frame(width: 26)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(.headline).foregroundStyle(Theme.ink)
                    HStack(spacing: 6) {
                        Text(Dates.dateTime(item.createdAt))
                        if item.pinned {
                            Label("Připnuté", systemImage: "pin.fill")
                                .labelStyle(.titleAndIcon)
                                .foregroundStyle(Theme.accent)
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(Theme.inkSoft)
                    if item.audience == "members" {
                        Text("Jen pro přihlášené").font(.caption).foregroundStyle(Theme.inkSoft)
                    } else if item.audience == "club" {
                        Text("Jen TK Koškovi").font(.caption).foregroundStyle(Theme.inkSoft)
                    }
                }
                Spacer(minLength: 4)
                if let onEdit, let onDelete {
                    Menu {
                        Button("Upravit", systemImage: "pencil", action: onEdit)
                        if let onResend {
                            Button("Poslat znovu upozornění", systemImage: "bell.badge", action: onResend)
                        }
                        Button("Smazat", systemImage: "trash", role: .destructive, action: onDelete)
                    } label: {
                        Image(systemName: "ellipsis.circle")
                            .font(.title3)
                            .foregroundStyle(Theme.inkMuted)
                            .frame(width: 36, height: 36)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Možnosti oznámení")
                }
            }
            if !item.body.isEmpty {
                Text(Self.withLinks(item.body))
                    .font(.subheadline)
                    .foregroundStyle(Theme.inkMuted)
                    .tint(Theme.accent)
                    .textSelection(.enabled)
            }
            if let link {
                Button {
                    link.open()
                } label: {
                    Label(link.title, systemImage: "arrow.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.accent)
                }
                .buttonStyle(.plain)
            }
        }
        .card()
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(item.pinned ? Theme.accent : Color.clear, lineWidth: 1.5)
        )
    }

    // Web addresses in the text open in the browser.
    private static func withLinks(_ text: String) -> AttributedString {
        var result = AttributedString(text)
        let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)

        for match in detector?.matches(in: text, range: NSRange(text.startIndex..., in: text)) ?? [] {
            if let url = match.url, let range = Range(match.range, in: result) {
                result[range].link = url
            }
        }

        return result
    }
}

// --- Adding and changing ---

struct AnnouncementDraft: Identifiable {
    let id = UUID()
    // Set when an existing announcement is changed.
    var announcement: String?
    var title = ""
    var body = ""
    var kind = "info"
    var audience = "all"
    var pinned = false

    init() {}

    init(_ item: Announcement) {
        announcement = item.id
        title = item.title
        body = item.body
        kind = item.kind
        audience = item.audience
        pinned = item.pinned
    }

    // What Správa → Rozpis offers once the schedule is published.
    static func schedule(title: String) -> AnnouncementDraft {
        var draft = AnnouncementDraft()
        draft.kind = "schedule"
        draft.title = "Je tu rozpis externího trenéra"
        draft.body = title.isEmpty ? "Podívej se, kdy máš lekci." : "\(title)\nPodívej se, kdy máš lekci."
        return draft
    }
}

struct AnnouncementEditView: View {
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft: AnnouncementDraft
    @State private var sendsPush = true
    @State private var isSaving = false
    @State private var error: String?

    private static let kinds = [
        ("info", "Oznámení"), ("schedule", "Rozpis"), ("lessons", "Lekce"), ("hall", "Sál"), ("camp", "Soustředění"),
    ]

    init(draft: AnnouncementDraft, onDone: @escaping (String) -> Void) {
        self.onDone = onDone
        _draft = State(initialValue: draft)
    }

    private var isNew: Bool { draft.announcement == nil }
    private var title: String { draft.title.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        BrandSheet(
            title: isNew ? "Nové oznámení" : "Upravit oznámení",
            subtitle: "Uvidí ho lidé v Info",
            primaryTitle: !isNew ? "Uložit" : sendsPush ? "Zveřejnit a upozornit" : "Zveřejnit",
            primaryDisabled: title.isEmpty,
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            VStack(spacing: 14) {
                MenuField(label: "Čeho se týká", options: Self.kinds, selection: $draft.kind)
                FieldBox(label: "Nadpis") {
                    TextField("Je tu rozpis externího trenéra", text: $draft.title)
                }
                FieldBox(label: "Text (nepovinné)") {
                    TextField("co mají lidé vědět", text: $draft.body, axis: .vertical)
                        .lineLimit(4...14)
                        .padding(.vertical, 12)
                }
            }
            .card()

            VStack(alignment: .leading, spacing: 14) {
                Text("Kdo ho uvidí").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                ChoicePills(options: [("all", "Všichni"), ("members", "Přihlášení"), ("club", "TK Koškovi")], selection: $draft.audience)
                Toggle(isOn: $draft.pinned) {
                    Text("Připnout nahoru").font(.body.weight(.semibold))
                }
                .tint(Theme.accent)
                if isNew {
                    Toggle(isOn: $sendsPush) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Poslat upozornění").font(.body.weight(.semibold))
                            Text(draft.audience == "club"
                                ? "Jen členům TK Koškovi s přihlášeným účtem a zapnutými oznámeními klubu."
                                : draft.audience == "members"
                                ? "Na telefony s přihlášeným účtem a zapnutými oznámeními klubu."
                                : "Všem, kdo mají zapnutá oznámení klubu.")
                                .font(.caption)
                                .foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .tint(Theme.accent)
                }
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }

        var payload: [String: Any] = [
            "audience": draft.audience,
            "body": draft.body.trimmingCharacters(in: .whitespacesAndNewlines),
            "kind": draft.kind,
            "pinned": draft.pinned,
            "title": title,
        ]
        if isNew {
            payload["push"] = sendsPush
        }

        do {
            let response = try await API.send(
                isNew ? "POST" : "PATCH",
                draft.announcement.map { "/api/info/\(API.segment($0))" } ?? "/api/info",
                body: payload,
                as: MessageResponse.self
            )
            await InfoModel.shared.load()
            InfoModel.shared.markSeen()
            onDone(response.message ?? "Uloženo.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
