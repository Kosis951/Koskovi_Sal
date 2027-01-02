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
            // `odkaz`: links in announcements come as such, not in the text.
            let loaded = try await API.get("/api/info?odkaz=1", as: InfoOverview.self)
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
    @State private var timetable: CampTimetableLink?
    private var model: InfoModel { InfoModel.shared }

    private var canEdit: Bool {
        session.canEditNews && model.overview?.canEdit == true && !TourModel.shared.isActive
    }

    // An account from a camp's registration has only the camps here.
    private var seesNews: Bool { session.seesNews || TourModel.shared.isActive }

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

                    if !TourModel.shared.isActive && !CampModel.shared.timetables.isEmpty {
                        SectionTitle(text: "Rozpis soustředění", systemImage: "calendar.badge.clock")
                        ForEach(CampModel.shared.timetables) { item in
                            Button { timetable = item } label: { CampTimetableRow(item: item) }
                                .buttonStyle(.plain)
                        }
                    }
                    if !seesNews && CampModel.shared.timetables.isEmpty {
                        EmptyCard(
                            icon: "calendar.badge.clock",
                            title: "Rozpis zatím není",
                            text: "Až ho organizátor zveřejní, najdeš ho tady i se svými lekcemi."
                        )
                    }
                    if !TourModel.shared.isActive && !CampModel.shared.teaching.isEmpty {
                        SectionTitle(text: "Učím na soustředění", systemImage: "figure.dance")
                        ForEach(CampModel.shared.teaching) { item in
                            Button { TrainerAccess.shared.opened = TrainerToken(id: item.token) } label: { TeachingRow(item: item) }
                                .buttonStyle(.plain)
                        }
                    }

                    if let overview = model.overview {
                        if seesNews { announcements(overview) }

                        VStack(spacing: 14) {
                            if seesNews {
                                nowCards(overview)
                                CompetitionsEntryCard()
                            }
                            if !TourModel.shared.isActive {
                                MyCampsSection()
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

                        if seesNews && !push.topics.contains(.news) && !Demo.isOn {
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
                BrandHeader(title: seesNews ? "Info" : "Soustředění", subtitle: seesNews ? "Co se děje v klubu" : "Rozpis a tvoje lekce") {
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
                async let competitions: Void = CompetitionModel.shared.load()
                async let app: Void = refreshApp()
                _ = await (info, competitions, app)
                model.markSeen()
            }
            .task {
                async let competitions: Void = CompetitionModel.shared.load()
                await model.load()
                model.markSeen()
                // Only for pictures of these screens (Demo).
                if Demo.opens == "announcement", let item = model.overview?.announcements.last {
                    var draft = AnnouncementDraft(Demo.part == "interest" ? model.overview?.announcements.first ?? item : item)
                    if Demo.part == "trainer" {
                        draft.kind = "lessons"
                        draft.trainer = "jirka"
                    }
                    editing = draft
                }
                await competitions
            }
            .onDisappear { model.markSeen() }
            .campSheets()
            .sheet(item: $timetable) { CampTimetableView(item: $0) }
            .task { openTimetable() }
            .onChange(of: AppNavigation.shared.pendingTimetable) { openTimetable() }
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
    private func announcements(_ overview: InfoOverview) -> some View {
        SectionTitle(text: "Oznámení", systemImage: "megaphone")
        if overview.announcements.isEmpty {
            EmptyCard(icon: "megaphone", title: "Zatím nic", text: "Až správce klubu něco oznámí, najdeš to tady.")
        }
        ForEach(overview.announcements) { item in
            AnnouncementCard(
                item: item,
                onEdit: canEdit ? { editing = AnnouncementDraft(item) } : nil,
                onDelete: canEdit ? { deleting = item } : nil,
                onResend: canEdit ? { resending = item } : nil,
                isSignedIn: session.isSignedIn && !TourModel.shared.isActive
            )
        }
    }

    // From Plánované akce or a link.
    private func openTimetable() {
        guard let id = AppNavigation.shared.pendingTimetable else { return }
        AppNavigation.shared.pendingTimetable = nil
        Task {
            if !CampModel.shared.timetables.contains(where: { $0.id == id }) { await CampModel.shared.load() }
            timetable = CampModel.shared.timetables.first { $0.id == id }
        }
    }

    @ViewBuilder
    private func nowCards(_ overview: InfoOverview) -> some View {
        if let schedule = overview.schedule {
            NowCard(
                icon: "list.bullet.rectangle",
                title: schedule.title,
                text: Self.range(schedule.from, schedule.to) + (schedule.signup == true ? " · zápis na lekce je otevřený" : "")
            ) {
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
    var isSignedIn = false
    @Environment(\.openURL) private var openURL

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
        case "lessons":
            guard let trainer = item.trainer else { return ("Otevřít lekce", { AppNavigation.shared.openLessons(.trainers) }) }
            return ("Otevřít lekce: \(trainer.name)", { AppNavigation.shared.openTrainer(trainer.trainer) })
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
            if let link = item.link, let url = URL(string: link.url) {
                Button { openURL(url) } label: {
                    Label(link.label, systemImage: "arrow.up.right.square")
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 6)
                }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityHint("Otevře se v prohlížeči")
            }
            if let poll = item.poll {
                PollSection(id: item.id, poll: poll, isSignedIn: isSignedIn)
                    // A fresh load from the server starts it again.
                    .id(poll)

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

// The vote under an announcement: a tap answers, a tap on one's own answer
// takes it back. Those who write announcements see who answered what.
private struct PollSection: View {
    let id: String
    @State var poll: AnnouncementPoll
    let isSignedIn: Bool
    @State private var isSending = false
    @State private var error: String?
    @State private var showsVoters = false

    init(id: String, poll: AnnouncementPoll, isSignedIn: Bool) {
        self.id = id
        _poll = State(initialValue: poll)
        self.isSignedIn = isSignedIn
    }

    private var isClosed: Bool { poll.closed == true }

    var body: some View {
        if let max = poll.lessons {
            lessonsBody(max: max)
        } else {
            choiceBody
        }
    }

    // Those who write the announcements stop the vote or open it again.
    @ViewBuilder
    private var closeButton: some View {
        if poll.voters != nil {
            Button(isClosed ? "Znovu otevřít hlasování" : "Ukončit hlasování (odpovědi zůstanou)") {
                Task { await send("/api/info/\(API.segment(id))", ["action": isClosed ? "openPoll" : "closePoll"]) }
            }
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(Theme.accent)
            .buttonStyle(.plain)
            .disabled(isSending)
        }
    }

    // Interest in lessons: "Mám zájem", then how many (− / +).
    private func lessonsBody(max: Int) -> some View {
        let mine = poll.mine.map { $0 + 1 } ?? 0
        let people = poll.people ?? poll.counts.reduce(0, +)

        return VStack(alignment: .leading, spacing: 10) {
            if isClosed {
                Text("Zájem se už nesbírá." + (mine > 0 ? " Máš zapsáno: \(AnnouncementPoll.lessonsText(mine))." : ""))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Theme.ink)
            } else if mine == 0 {
                Button {
                    Task { await vote(0) }
                } label: {
                    Label("Mám zájem", systemImage: "checkmark")
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(!isSignedIn || isSending)
            } else {
                HStack(spacing: 12) {
                    Label("Mám zájem", systemImage: "checkmark")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.accent)
                    Spacer(minLength: 4)
                    stepButton("minus", label: "O lekci méně", disabled: mine <= 1) { await vote(mine - 2) }
                    Text(AnnouncementPoll.lessonsText(mine))
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Theme.ink)
                        .frame(minWidth: 70)
                    stepButton("plus", label: "O lekci víc", disabled: mine >= max) { await vote(mine) }
                }
                Button {
                    Task { await vote(nil) }
                } label: {
                    Label("Zrušit zájem", systemImage: "xmark")
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(isSending)
            }
            if mine > 0, let days = poll.days, !days.isEmpty {
                lessonTimes(days)
            }
            Text(!isSignedIn && !isClosed
                ? "Zájem můžeš dát po přihlášení v Účtu."
                : "Zájem má \(people) \(people == 1 ? "člověk" : people >= 2 && people <= 4 ? "lidi" : "lidí"), dohromady \(AnnouncementPoll.lessonsText(poll.totalLessons ?? 0)).")
                .font(.caption)
                .foregroundStyle(Theme.inkSoft)
            if let partner = poll.partner, !isClosed {
                Text("Zájem platí pro vás oba, jako partnera/ku máš: \(partner).")
                    .font(.caption)
                    .foregroundStyle(Theme.inkSoft)
            }
            if let error {
                ErrorBanner(text: error)
            }
            if let voters = poll.voters {
                Button(showsVoters ? "Skrýt, kdo má zájem" : "Kdo má zájem (\(voters.count))") {
                    withAnimation(.snappy) { showsVoters.toggle() }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.accent)
                .buttonStyle(.plain)
                if showsVoters {
                    ForEach(Array(voters.sorted { $0.choice > $1.choice }.enumerated()), id: \.offset) { _, voter in
                        HStack {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(voter.name).foregroundStyle(Theme.ink)
                                if let times = voter.times, !times.isEmpty {
                                    Text("může \(Self.timesText(times))").font(.caption).foregroundStyle(Theme.inkMuted)
                                }
                            }
                            Spacer(minLength: 8)
                            Text(AnnouncementPoll.lessonsText(voter.choice + 1)).fontWeight(.semibold).foregroundStyle(Theme.inkMuted)
                        }
                        .font(.subheadline)
                    }
                }
            }
            closeButton
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 14).fill(Theme.subtle))
    }

    private static let dayParts = [("am", "dopoledne"), ("pm", "odpoledne")]

    // "Pá 15. 1. dopoledne, So 16. 1."
    private static func timesText(_ times: [String]) -> String {
        Set(times.map { String($0.prefix(10)) }).sorted().map { day in
            let parts = dayParts.filter { times.contains("\(day):\($0.0)") }
            return Dates.shortDay(day) + (parts.count == 1 ? " \(parts[0].1)" : "")
        }
        .joined(separator: ", ")
    }

    // When one can come; none picked means any time.
    private func lessonTimes(_ days: [String]) -> some View {
        let times = poll.myTimes ?? []

        return VStack(alignment: .leading, spacing: 8) {
            Divider()
            Text("Kdy můžu").font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
            ForEach(days, id: \.self) { day in
                HStack(spacing: 8) {
                    Text(Dates.shortDay(day))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .timeColumn(width: 74)
                    ForEach(Self.dayParts, id: \.0) { part in
                        let time = "\(day):\(part.0)"
                        let isOn = times.contains(time)

                        Button {
                            Task { await vote(poll.mine, times: isOn ? times.filter { $0 != time } : times + [time]) }
                        } label: {
                            Text(part.1)
                                .font(.subheadline.weight(.semibold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                                .foregroundStyle(isOn ? Color.white : Theme.ink)
                                .padding(.horizontal, 6)
                                .frame(maxWidth: .infinity, minHeight: 38)
                                .background(Capsule().fill(isOn ? Theme.accent : Theme.surface))
                                .overlay(Capsule().stroke(isOn ? Color.clear : Theme.line, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                        .disabled(isSending || isClosed)
                        .accessibilityLabel("\(Dates.dayTitle(day)) \(part.1)")
                        .accessibilityAddTraits(isOn ? .isSelected : [])
                    }
                }
            }
            Text(times.isEmpty ? "Nic nevybráno: můžeš kdykoli." : "Lekci ti dáme jen v době, kterou máš vybranou.")
                .font(.caption)
                .foregroundStyle(Theme.inkSoft)
        }
    }

    private func stepButton(_ icon: String, label: String, disabled: Bool, action: @escaping () async -> Void) -> some View {
        Button {
            Task { await action() }
        } label: {
            Image(systemName: icon)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(Theme.ink)
                .frame(width: 38, height: 38)
                .background(Circle().fill(Theme.surface))
                .overlay(Circle().stroke(Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(disabled || isSending)
        .opacity(disabled ? 0.4 : 1)
        .accessibilityLabel(label)
    }

    private var choiceBody: some View {
        VStack(alignment: .leading, spacing: 8) {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 120), spacing: 8)], spacing: 8) {
                ForEach(Array(poll.options.enumerated()), id: \.offset) { index, option in
                    let isMine = poll.mine == index

                    Button {
                        Task { await vote(isMine ? nil : index) }
                    } label: {
                        HStack(spacing: 6) {
                            if isMine {
                                Image(systemName: "checkmark").font(.caption.weight(.bold))
                            }
                            Text(option).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                            Text("\(index < poll.counts.count ? poll.counts[index] : 0)")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(isMine ? Color.white.opacity(0.85) : Theme.inkMuted)
                        }
                        .foregroundStyle(isMine ? Color.white : Theme.ink)
                        .padding(.horizontal, 10)
                        .frame(maxWidth: .infinity, minHeight: 42)
                        .background(Capsule().fill(isMine ? AnyShapeStyle(Theme.gradient) : AnyShapeStyle(Theme.subtle)))
                        .overlay(Capsule().stroke(isMine ? Color.clear : Theme.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .disabled(!isSignedIn || isSending || isClosed)
                    .accessibilityLabel("\(option), hlasů \(index < poll.counts.count ? poll.counts[index] : 0)")
                    .accessibilityAddTraits(isMine ? .isSelected : [])
                }
            }
            Text(isClosed
                ? "Hlasování je ukončené. Hlasovalo \(poll.counts.reduce(0, +))."
                : !isSignedIn
                ? "Hlasovat můžeš po přihlášení v Účtu."
                : poll.mine != nil
                ? "Tvůj hlas je uložený. Klepnutím na něj ho zrušíš."
                : "Hlasovalo \(poll.counts.reduce(0, +)).")
                .font(.caption)
                .foregroundStyle(Theme.inkSoft)
            if let error {
                ErrorBanner(text: error)
            }
            if let voters = poll.voters {
                Button(showsVoters ? "Skrýt, kdo hlasoval" : "Kdo hlasoval (\(voters.count))") {
                    withAnimation(.snappy) { showsVoters.toggle() }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.accent)
                .buttonStyle(.plain)
                if showsVoters {
                    ForEach(Array(poll.options.enumerated()), id: \.offset) { index, option in
                        let names = voters.filter { $0.choice == index }.map(\.name)

                        Text("\(option) (\(names.count)): \(names.isEmpty ? "nikdo" : names.joined(separator: ", "))")
                            .font(.subheadline)
                            .foregroundStyle(Theme.inkMuted)
                    }
                }
            }
            closeButton
        }
    }

    // Without `times` the web keeps those picked before.
    private func vote(_ choice: Int?, times: [String]? = nil) async {
        var value: Any = NSNull()
        if let choice {
            value = choice
        }
        var body: [String: Any] = ["choice": value]
        if let times {
            body["times"] = times
        }
        await send("/api/info/\(API.segment(id))/hlas", body)
    }

    private func send(_ path: String, _ body: [String: Any]) async {
        isSending = true
        error = nil
        defer { isSending = false }

        do {
            let response = try await API.send("POST", path, body: body, as: PollResponse.self)
            if let updated = response.poll {
                poll = updated
            }
        } catch {
            self.error = error.localizedDescription
        }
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
    // The vote's options; nil: none.
    var poll: [String]?
    // Interest in lessons instead: the most one may want.
    var pollLessons: Int?
    // The days the trainer comes, so that people can say when they can.
    var pollDays: [String] = []
    // The button's web address (empty: none) and text.
    var linkURL = ""
    var linkLabel = ""
    // Whose lessons it opens (the account; empty: the trainers).
    var trainer = ""

    init() {}

    init(_ item: Announcement) {
        announcement = item.id
        title = item.title
        body = item.body
        kind = item.kind
        audience = item.audience
        pinned = item.pinned
        linkURL = item.link?.url ?? ""
        linkLabel = item.link?.label ?? ""
        trainer = item.trainer?.trainer ?? ""
        if let lessons = item.poll?.lessons {
            pollLessons = lessons
            pollDays = item.poll?.days ?? []
        } else {
            poll = item.poll?.options
        }
    }

    // What Správa → Rozpis offers once the schedule is published.
    static func schedule(title: String, signup: Bool = false) -> AnnouncementDraft {
        var draft = AnnouncementDraft()
        draft.kind = "schedule"
        draft.title = signup ? "Zapiš se na lekce k externímu trenérovi" : "Je tu rozpis externího trenéra"
        let text = signup ? "Vyber si volný čas a zapiš se na lekci." : "Podívej se, kdy máš lekci."
        draft.body = title.isEmpty ? text : "\(title)\n\(text)"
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

    @State private var pollKind = "none"
    // The day about to be added to the trainer's days.
    @State private var pollDay = Date()

    private static let pollPresets = [["Přijdu", "Nepřijdu"], ["Ano", "Ne"], ["Přijdu", "Možná", "Nepřijdu"]]
    private static let pollKinds = [("none", "Bez hlasování")]
        + pollPresets.enumerated().map { ("\($0.offset)", $0.element.joined(separator: " / ")) }
        + [("own", "Vlastní možnosti"), ("lessons", "Zájem o lekce (počet)")]

    private static let kinds = [
        ("info", "Oznámení"), ("schedule", "Rozpis"), ("lessons", "Lekce"), ("hall", "Sál"), ("camp", "Soustředění"),
    ]

    init(draft: AnnouncementDraft, onDone: @escaping (String) -> Void) {
        self.onDone = onDone
        _draft = State(initialValue: draft)
        _pollKind = State(initialValue: draft.pollLessons != nil ? "lessons" : draft.poll.map { options in
            Self.pollPresets.firstIndex(of: options).map { "\($0)" } ?? "own"
        } ?? "none")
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
                if draft.kind == "lessons" && !trainers.isEmpty {
                    MenuField(
                        label: "Čí lekce se otevřou",
                        options: [("", "Všichni trenéři")] + trainers.map { ($0.trainer, $0.name) },
                        selection: $draft.trainer
                    )
                }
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

            if knowsLinks { linkCard }

            pollCard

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

    // None: an older web, which does not take a trainer.
    private var trainers: [TrainerInfo] { InfoModel.shared.overview?.trainers ?? [] }

    // An older web would drop the link.
    private var knowsLinks: Bool { InfoModel.shared.overview?.links == true }
    private var linkURL: String { draft.linkURL.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var linkCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            FieldBox(label: "Odkaz na web (nepovinné)") {
                TextField("https://…", text: $draft.linkURL)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            if !linkURL.isEmpty {
                FieldBox(label: "Text tlačítka") {
                    TextField("Otevřít odkaz", text: $draft.linkLabel)
                        .onChange(of: draft.linkLabel) { _, value in
                            if value.count > 40 { draft.linkLabel = String(value.prefix(40)) }
                        }
                }
            }
            FieldNote(text: "Pod oznámením se ukáže jako tlačítko a otevře se v prohlížeči.")
        }
        .card()
    }

    private var pollCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            MenuField(label: "Hlasování", options: Self.pollKinds, selection: $pollKind)
                .onChange(of: pollKind) { _, value in
                    draft.pollLessons = value == "lessons" ? (draft.pollLessons ?? 4) : nil
                    switch value {
                    case "none", "lessons": draft.poll = nil
                    case "own": draft.poll = (draft.poll?.count ?? 0) >= 2 ? draft.poll : ["", ""]
                    default: draft.poll = Int(value).map { Self.pollPresets[$0] }
                    }
                }
            if pollKind == "own", let options = draft.poll {
                ForEach(options.indices, id: \.self) { index in
                    HStack(spacing: 8) {
                        FieldBox(label: "Možnost \(index + 1)") {
                            TextField("Možnost \(index + 1)", text: Binding(
                                get: { index < (draft.poll?.count ?? 0) ? draft.poll![index] : "" },
                                set: { value in
                                    if index < (draft.poll?.count ?? 0) { draft.poll![index] = String(value.prefix(40)) }
                                }
                            ))
                        }
                        if options.count > 2 {
                            Button {
                                draft.poll?.remove(at: index)
                            } label: {
                                Image(systemName: "xmark.circle.fill").font(.title3).foregroundStyle(Theme.inkSoft)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Odebrat možnost \(index + 1)")
                        }
                    }
                }
                if options.count < 6 {
                    Button {
                        draft.poll?.append("")
                    } label: {
                        Label("Přidat možnost", systemImage: "plus")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.accent)
                    }
                    .buttonStyle(.plain)
                }
            }
            if draft.pollLessons != nil {
                pollDays
            }
            if let lessons = draft.pollLessons {
                Stepper(value: Binding(get: { lessons }, set: { draft.pollLessons = $0 }), in: 1...10) {
                    Text("Nejvýš \(AnnouncementPoll.lessonsText(lessons)) na člověka").font(.body.weight(.semibold))
                }
                FieldNote(text: "Lidi klepnou na Mám zájem a vyberou počet lekcí. Kdo kolik chce a součet lekcí vidí jen ti, kdo píšou oznámení.")
            }
            if draft.poll != nil {
                FieldNote(text: "Hlasovat můžou přihlášení, kdo oznámení vidí. Počty vidí všichni, kdo jak hlasoval jen ti, kdo píšou oznámení.")
            }
        }
        .card()
    }

    @ViewBuilder
    private var pollDays: some View {
        HStack(alignment: .bottom, spacing: 8) {
            DateField(label: "Den, kdy trenér učí", date: $pollDay)
            Button {
                let key = Dates.key(pollDay)
                if !draft.pollDays.contains(key) { draft.pollDays = (draft.pollDays + [key]).sorted() }
                pollDay = Dates.date(Dates.addDays(1, to: key)) ?? pollDay
            } label: {
                Label("Přidat", systemImage: "plus")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(Theme.accent)
                    .frame(minHeight: 48)
            }
            .buttonStyle(.plain)
            .disabled(draft.pollDays.count >= 14)
        }
        ForEach(draft.pollDays, id: \.self) { day in
            HStack {
                Text(Dates.dayTitle(day).capitalized(with: Dates.czech)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                Spacer()
                Button {
                    draft.pollDays.removeAll { $0 == day }
                } label: {
                    Image(systemName: "xmark.circle.fill").font(.title3).foregroundStyle(Theme.inkSoft)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Odebrat \(Dates.dayTitle(day))")
            }
        }
        FieldNote(text: "Lidi si u dnů vyberou, jestli můžou dopoledne nebo odpoledne, a Doplnit zájemce se toho drží. Bez dnů se na to neptáme.")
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
        let options = (draft.poll ?? [])
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        if let lessons = draft.pollLessons {
            payload["poll"] = ["days": draft.pollDays, "lessons": lessons] as [String: Any]
        } else if draft.poll == nil {
            payload["poll"] = NSNull()
        } else {
            payload["poll"] = options
        }

        if knowsLinks {
            payload["link"] = linkURL.isEmpty ? NSNull() as Any : ["label": draft.linkLabel, "url": linkURL]
        }

        if !trainers.isEmpty {
            payload["trainer"] = draft.kind == "lessons" ? draft.trainer : ""
        }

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
