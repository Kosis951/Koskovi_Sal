import Foundation
import Observation
import SwiftUI

@MainActor
@Observable
final class ScheduleModel {
    private(set) var schedule: PublicScheduleResponse?
    // The published schedules, one per trainer, and their parsed days.
    private(set) var entries: [ScheduleEntry] = []
    private var parsed: [Int: [ScheduleDay]] = [:]
    // The trainer whose schedule is shown.
    var selectedID: Int?
    private var showsTour = false
    var error: String?

    var selected: ScheduleEntry? { entries.first { $0.id == selectedID } ?? entries.first }
    // The shown trainer's days.
    var days: [ScheduleDay] { selected.flatMap { parsed[$0.id] } ?? [] }
    // All trainers' days (the dancer's own lessons).
    var allDays: [ScheduleDay] { entries.flatMap { parsed[$0.id] ?? [] } }

    // "13. 1." or "13. 1. – 15. 1.": when the trainer teaches.
    func dates(of id: Int) -> String {
        let keys = (parsed[id] ?? []).compactMap(\.dateKey).sorted()
        guard let first = keys.first, let last = keys.last else { return "" }
        return first == last ? Dates.shortDay(first) : "\(Dates.shortDay(first)) – \(Dates.shortDay(last))"
    }

    var isPublished: Bool { schedule?.published == true }
    // People can take the shown trainer's free times.
    var isSignupOpen: Bool { selected?.signup == true }
    // Whom the account can sign up with one tap.
    var signupNames: [String] { schedule?.signupNames ?? [] }

    // Who signed up by themselves can also sign off, without asking anybody.
    func canSignOff(_ date: String, start: String?) -> Bool {
        schedule?.signOff?.contains("\(date)|\(start ?? "")") == true
    }

    // How long before their lesson people are to be there.
    static let arriveMinutes = 15

    // Signs up for a free time ("POST") or off again ("DELETE").
    static func changeSignUp(_ method: String, schedule: Int, date: String, start: String, name: String = "") async throws -> String {
        let response = try await API.send(
            method,
            "/api/rozpis/zapis",
            body: ["date": date, "id": schedule, "name": name, "start": start],
            as: MessageResponse.self
        )
        return response.message ?? "Hotovo."
    }
    // The server's list of the dancer's lessons (nil: an older web).
    var mineKeys: Set<String>? { schedule?.mine.map(Set.init) }

    // A lesson can be asked to be cancelled until a week before the visiting
    // trainer's first day, and to be moved until two days before it (the
    // organiser may not manage it). Later only in person with the organiser.
    // The web checks the same.
    var cancelUntil: String? {
        days.compactMap(\.dateKey).min().map { Dates.addDays(-7, to: $0) }
    }

    var canCancel: Bool {
        guard let cancelUntil else { return false }
        return Dates.todayKey() <= cancelUntil
    }

    // Minutes from now to `start` on `date` (as minutesUntil on the web).
    static func minutesUntil(_ date: String, _ start: String) -> Int {
        let today = Dates.todayKey()
        let days = Dates.date(today).flatMap { from in
            Dates.date(date).flatMap { Calendar.current.dateComponents([.day], from: from, to: $0).day }
        } ?? 0
        return days * 24 * 60 + Dates.minutes(start) - Dates.minutes(Dates.nowTime())
    }

    // Moving or swapping a lesson can be asked for until 4 hours before it.
    static func canMove(_ date: String, start: String?) -> Bool {
        guard let start else { return false }
        return minutesUntil(date, start) >= 4 * 60
    }

    func canMove(_ date: String, start: String?) -> Bool {
        Self.canMove(date, start: start)
    }

    func load() async {
        do {
            let schedule: PublicScheduleResponse

            let isTour = TourModel.shared.isActive
            if isTour || showsTour {
                // The guide's made-up schedule goes, even if loading fails.
                self.schedule = nil
                entries = []
                parsed = [:]
                showsTour = isTour
            }

            if isTour {
                schedule = Demo.tourSchedule
            } else if Demo.isOn {
                schedule = Demo.schedule
            } else {
                schedule = try await API.get("/api/rozpis", as: PublicScheduleResponse.self)
            }

            self.schedule = schedule
            // Hall managers also get the unpublished drafts; those are for Správa only.
            let published = (schedule.schedules ?? []).filter(\.published)
            entries = !published.isEmpty
                ? published
                : schedule.published ? [ScheduleEntry(id: 0, title: schedule.title, body: schedule.body, published: true)] : []
            let today = Dates.todayKey()
            parsed = Dictionary(uniqueKeysWithValues: entries.map { ($0.id, ScheduleParser.parse($0.body, todayKey: today)) })
            if !entries.contains(where: { $0.id == selectedID }) {
                selectedID = entries.first?.id
            }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Who comes, from the schedule's title: "Externí trenér – Massimo",
// "Novotný - 1200 lekce" (the rest is the detail). As scheduleTrainer on the web.
struct VisitingTrainer {
    let name: String
    let detail: String

    init(title: String) {
        let rest = title
            .replacingOccurrences(
                of: "^\\s*(externí trenér|lekce|rozpis)\\s*[-–—:]\\s*", with: "", options: [.regularExpression, .caseInsensitive]
            )
            .trimmingCharacters(in: .whitespaces)
        if let dash = rest.range(of: "\\s+[-–—]\\s+", options: .regularExpression) {
            name = String(rest[..<dash.lowerBound])
            detail = String(rest[dash.upperBound...])
        } else {
            name = rest.isEmpty ? "Externí trenér" : rest
            detail = ""
        }
    }
}

private struct TrainerCard: View {
    let title: String
    let dates: String
    let isOn: Bool

    var body: some View {
        let trainer = VisitingTrainer(title: title)
        let muted = isOn ? Color.white.opacity(0.85) : Theme.inkMuted
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)

        VStack(alignment: .leading, spacing: 4) {
            Text("Externí trenér")
                .font(.caption.weight(.bold))
                .textCase(.uppercase)
                .foregroundStyle(muted)
            Text(trainer.name)
                .font(.largeTitle.weight(.heavy))
                .minimumScaleFactor(0.6)
                .lineLimit(2)
                .foregroundStyle(isOn ? Color.white : Theme.ink)
            if !dates.isEmpty || !trainer.detail.isEmpty {
                HStack(spacing: 14) {
                    if !dates.isEmpty {
                        Label(dates, systemImage: "calendar")
                    }
                    if !trainer.detail.isEmpty {
                        Text(trainer.detail)
                    }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(muted)
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            if isOn {
                shape.fill(Theme.gradient)
            } else {
                shape.fill(Theme.surface).overlay(shape.stroke(Theme.line, lineWidth: 1))
            }
        }
        .contentShape(shape)
        .accessibilityElement(children: .combine)
    }
}

// A swap of two lessons: valid once everybody with an account confirmed it
// (those without one are asked through the club's managers).
private struct SwapCard: View {
    let swap: ScheduleSwap
    let onAction: (String) -> Void

    private var statusText: String {
        switch swap.status {
        case "done": return "Prohozeno"
        case "declined": return "Odmítnuto"
        case "cancelled": return "Zrušeno"
        default: return "Čeká na potvrzení"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Prohození lekcí", systemImage: "arrow.left.arrow.right")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(Theme.ink)
                Spacer()
                Badge(text: statusText, style: swap.status == "done" ? Theme.free : swap.status == "pending" ? Theme.cleanup : Theme.busy)
            }
            ForEach([swap.a, swap.b], id: \.self) { side in
                Text("\(Dates.shortDay(side.date)) \(side.start)–\(side.end) · \(side.text)")
                    .font(.footnote)
                    .foregroundStyle(Theme.inkMuted)
            }
            if swap.status == "pending" {
                Text(swap.people.map { "\($0.name) \($0.isConfirmed ? "✓" : "…")" }.joined(separator: ", "))
                    .font(.caption)
                    .foregroundStyle(Theme.inkSoft)
                if swap.canAnswer {
                    HStack(spacing: 10) {
                        Button("Souhlasím") { onAction("accept") }.buttonStyle(PrimaryButtonStyle())
                        Button("Odmítnout") { onAction("decline") }.buttonStyle(SecondaryButtonStyle())
                    }
                } else if swap.isRequester {
                    Button("Zrušit prohození") { onAction("cancel") }.buttonStyle(SecondaryButtonStyle())
                }
            }
        }
        .card()
    }
}

struct ScheduleScreen: View {
    let model: ScheduleModel
    @Environment(SessionModel.self) private var session
    @State private var requestRow: RequestTarget?
    // The free time to sign up for; asks to sign in first.
    @State private var signUpRow: RequestTarget?
    @State private var waitingRow: RequestTarget?
    @State private var isSigningIn = false
    @State private var notice: String?
    @State private var isLinking = false
    @State private var isAnswering = false
    // The day shown (nil: today or the next day of the schedule; "all").
    @State private var dayChoice: String?

    struct RequestTarget: Identifiable {
        let id = UUID()
        let date: String
        let row: ScheduleRow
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

                    if model.isPublished {
                        trainerCards
                    }

                    // A lesson offered for 2 hours comes before everything.
                    if model.isPublished, model.isSignupOpen, hasOffer {
                        waitlistCard
                    }

                    if model.schedule != nil, !model.isPublished {
                        EmptyCard(
                            icon: "calendar.badge.clock",
                            title: "Není naplánován externí trenér",
                            text: "Až přijede, najdeš tu jeho rozpis a tvoje lekce se zvýrazní."
                        )
                        .tourTarget(.scheduleMine)
                    } else {
                        VStack(spacing: 14) {
                            myLessonsCard
                        }
                        .tourTarget(.scheduleMine)
                    }

                    ForEach(model.schedule?.swaps ?? []) { swap in
                        SwapCard(swap: swap) { action in
                            Task { await answerSwap(swap, action) }
                        }
                    }

                    if model.isPublished, model.isSignupOpen {
                        signUpCard.tourTarget(.scheduleSignup)
                        if !hasOffer { waitlistCard }
                    }

                    if model.isPublished, !model.days.isEmpty {
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: "arrow.left.arrow.right.circle.fill")
                                .font(.title3)
                                .foregroundStyle(Theme.accent)
                            Text(requestRules)
                                .font(.footnote)
                                .foregroundStyle(Theme.inkMuted)
                        }
                        .card(padding: 14)
                    }

                    if model.days.count > 1, model.days.allSatisfy({ $0.dateKey != nil }) {
                        dayPicker
                    }

                    ForEach(shownDays) { day in
                        VStack(alignment: .leading, spacing: 8) {
                            if let date = day.dateKey {
                                HStack {
                                    Text(Dates.dayTitle(date).capitalized(with: Dates.czech))
                                        .font(.title3.weight(.bold))
                                        .foregroundStyle(Theme.ink)
                                    Spacer()
                                    if date == Dates.todayKey() {
                                        Badge(text: "Dnes", style: Theme.free)
                                    }
                                }
                                .padding(.bottom, 2)
                            }

                            ForEach(day.rows) { row in
                                let past = isPast(day: day.dateKey, row: row)
                                let current = isNow(day: day.dateKey, row: row)

                                let mine = isMine(day.dateKey, row)

                                if canSignUp(day: day.dateKey, row: row), let date = day.dateKey {
                                    Button {
                                        startSignUp(RequestTarget(date: date, row: row))
                                    } label: {
                                        ScheduleRowView(row: row, isPast: past, isNow: false, canRequest: false, canSignUp: true)
                                    }
                                    .buttonStyle(.plain)
                                } else if canAsk(day: day.dateKey, row: row), let date = day.dateKey {
                                    Button {
                                        requestRow = RequestTarget(date: date, row: row)
                                    } label: {
                                        ScheduleRowView(row: row, isPast: past, isNow: current, canRequest: true, isMine: mine)
                                    }
                                    .buttonStyle(.plain)
                                } else {
                                    ScheduleRowView(
                                        row: row, isPast: past, isNow: current, canRequest: false, isMine: mine,
                                        isHeld: model.selected?.waitlist?.held.contains("\(day.dateKey ?? "")|\(row.start ?? "")") == true
                                    )
                                }
                            }
                        }
                        .card()
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
            }
            .pageBackground()
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    BrandHeader(title: "Lekce", subtitle: "Externí trenér")
                    LessonsSwitcher()
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .tourOverlay(.lessons)
            .refreshable { await model.load() }
            .sheet(isPresented: $isLinking) {
                ScheduleNameView(current: session.scheduleName ?? "") {
                    Task { await session.refresh() }
                }
            }
            .sheet(item: $requestRow) { target in
                ScheduleRequestView(
                    date: target.date,
                    row: target.row,
                    days: model.days,
                    canCancel: model.canCancel,
                    canMove: model.canMove(target.date, start: target.row.start),
                    signOffFrom: model.canSignOff(target.date, start: target.row.start) ? model.selected?.id : nil
                ) { message in
                    notice = message
                    Task { await model.load() }
                }
            }
            .sheet(item: $signUpRow) { target in
                ScheduleSignUpView(
                    schedule: model.selected?.id ?? 0,
                    trainer: VisitingTrainer(title: model.selected?.title ?? "").name,
                    date: target.date,
                    row: target.row,
                    names: model.selected?.waitlist?.mine.map { mine in
                        [mine.name] + model.signupNames.filter { $0 != mine.name }
                    } ?? model.signupNames
                ) { message in
                    notice = message
                    model.error = nil
                    Task { await model.load() }
                }
            }
            // Another account sees (and may do) something else in the schedule.
            .onChange(of: session.isSignedIn) { Task { await model.load() } }
            .fullScreenCover(isPresented: $isSigningIn, onDismiss: signedIn) {
                LoginView()
            }
            .onChange(of: model.entries.count, initial: true) {
                if Demo.opens == "signup", signUpRow == nil {
                    signUpRow = model.days.first.flatMap { day in
                        day.rows.first { $0.kind == .free }.map { RequestTarget(date: day.dateKey ?? "", row: $0) }
                    }
                }
            }
        }
    }

    private func startSignUp(_ target: RequestTarget) {
        guard !TourModel.shared.isActive else { return }
        if session.isSignedIn {
            signUpRow = target
        } else {
            waitingRow = target
            isSigningIn = true
        }
    }

    // Back from signing in: goes on with the time that was tapped.
    private func signedIn() {
        guard let target = waitingRow else { return }
        waitingRow = nil
        guard session.isSignedIn else { return }
        Task {
            await model.load()
            signUpRow = target
        }
    }

    private func canSignUp(day: String?, row: ScheduleRow) -> Bool {
        guard model.isPublished, model.isSignupOpen, row.kind == .free, let day, let start = row.start,
              model.selected?.waitlist?.held.contains("\(day)|\(start)") != true else { return false }
        return ScheduleModel.minutesUntil(day, start) > 0
    }

    // The free times still ahead that are not held for somebody waiting.
    private var freeCount: Int {
        model.days.reduce(0) { sum, day in
            sum + day.rows.filter { canSignUp(day: day.dateKey, row: $0) }.count
        }
    }

    private var hasOffer: Bool { model.selected?.waitlist?.mine?.offer != nil }

    // When nothing is free (or the person waits already).
    @ViewBuilder
    private var waitlistCard: some View {
        if let entry = model.selected, let waitlist = entry.waitlist, freeCount == 0 || waitlist.mine != nil,
           model.days.contains(where: { day in
               day.rows.contains { row in
                   day.dateKey.map { ScheduleModel.minutesUntil($0, row.start ?? "00:00") > 0 } ?? false
               }
           }) {
            WaitlistCard(
                schedule: entry.id,
                waitlist: waitlist,
                names: model.signupNames,
                isSignedIn: session.isSignedIn,
                onSignIn: { isSigningIn = true },
                onTake: { offer in
                    let row = model.days.first { $0.dateKey == offer.date }?.rows.first { $0.start == offer.start }
                    if let row { signUpRow = RequestTarget(date: offer.date, row: row) }
                },
                onDone: { message, isProblem in
                    notice = isProblem ? nil : message
                    Task {
                        await model.load()
                        if isProblem { model.error = message }
                    }
                }
            )
            .id("\(entry.id)-\(session.isSignedIn)")
        }
    }

    private var signUpCard: some View {
        // The times still ahead that somebody has or can have.
        let ahead = model.days.flatMap { day in
            day.rows.filter { row in
                guard row.kind == .free || row.kind == .lesson, let date = day.dateKey, let start = row.start else { return false }
                return ScheduleModel.minutesUntil(date, start) > 0
            }
        }
        let free = freeCount

        return HStack(alignment: .top, spacing: 12) {
            Image(systemName: "calendar.badge.plus")
                .font(.title3)
                .foregroundStyle(Theme.accent)
            VStack(alignment: .leading, spacing: 4) {
                Text(free > 0 ? "Zapiš se na lekci – volných časů: \(free) z \(ahead.count)" : "Všechny časy jsou obsazené")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(Theme.ink)
                Text("Na lekci přijď \(ScheduleModel.arriveMinutes) minut předem.")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Theme.ink)
                Text(signUpRules(hasFree: free > 0))
                    .font(.footnote)
                    .foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 0)
        }
        .card(padding: 14)
    }

    private func signUpRules(hasFree: Bool) -> String {
        var parts = [hasFree ? "Klepni na volný čas. Kdo dřív přijde, ten ho má." : "Přidej se mezi náhradníky a když se někdo odepíše, nabídneme ti jeho čas."]
        if !hasFree, model.selected?.waitlist?.mine != nil { parts = [] }
        if let limit = model.selected?.signupLimit {
            parts.append("Každý si může zapsat nejvýš \(limit)×.")
        }
        if let until = model.cancelUntil {
            parts.append(model.canCancel ? "Odepsat se jde do \(Dates.dayTitle(until)), potom jen do hodiny po zápisu." : "Odepsat se jde do hodiny po zápisu.")
        }
        if model.days.contains(where: { $0.rows.contains { $0.text == ScheduleParser.hiddenName } }) {
            parts.append("Jména ostatních se ukážou až první den.")
        }
        return parts.joined(separator: " ")
    }

    private func isMine(_ date: String?, _ row: ScheduleRow) -> Bool {
        guard row.kind == .lesson else { return false }
        if let keys = model.mineKeys {
            return keys.contains("\(date ?? "")|\(row.start ?? "")")
        }
        guard let name = session.scheduleName else { return false }
        return ScheduleParser.row(row.text, belongsTo: name)
    }

    // "Is this you?" – the answer links (or not) the lessons found by name.
    // "accept" | "decline" | "cancel"
    private func answerSwap(_ swap: ScheduleSwap, _ action: String) async {
        do {
            let response = try await API.send(
                "PATCH",
                "/api/rozpis/prohozeni/\(API.segment(swap.id))",
                body: ["action": action],
                as: MessageResponse.self
            )
            notice = response.message
            await model.load()
        } catch {
            model.error = error.localizedDescription
        }
    }

    private func answer(_ confirm: Bool) async {
        isAnswering = true
        defer { isAnswering = false }

        do {
            let response = try await API.send("POST", "/api/account/schedule-link", body: ["confirm": confirm], as: MessageResponse.self)
            notice = response.message
            await model.load()
        } catch {
            model.error = error.localizedDescription
        }
    }

    private var suggestionCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Tohle jsi ty?", systemImage: "person.crop.circle.badge.questionmark")
                .font(.headline)
                .foregroundStyle(Theme.ink)
            Text(model.schedule?.linkSuggestion ?? "")
                .font(.body.weight(.semibold))
                .foregroundStyle(Theme.accent)
            Text("V rozpisu jsme našli tvoje příjmení. Když potvrdíš, budeš tu mít své lekce (i partnerovy) a připomínky k nim.")
                .font(.footnote)
                .foregroundStyle(Theme.inkMuted)
            HStack(spacing: 10) {
                Button("Ano, to jsem já") { Task { await answer(true) } }
                    .buttonStyle(PrimaryButtonStyle())
                Button("Nejsem") { Task { await answer(false) } }
                    .buttonStyle(SecondaryButtonStyle())
            }
            .disabled(isAnswering)
        }
        .card()
    }

    // The dancer's own lessons from the schedule, or an offer to link the
    // account with their name in it.
    @ViewBuilder
    private var myLessonsCard: some View {
        if session.isSignedIn, model.schedule?.linkSuggestion != nil {
            suggestionCard
        }
        if session.isSignedIn {
            let mine = model.allDays.flatMap { day in
                day.rows.filter { isMine(day.dateKey, $0) }.map { (date: day.dateKey, row: $0) }
            }
            if !mine.isEmpty || session.scheduleName != nil {
                let name = session.scheduleName ?? ""

                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Label("Moje lekce", systemImage: "person.crop.circle.badge.checkmark")
                            .font(.headline)
                            .foregroundStyle(Theme.ink)
                        Spacer()
                        Button("Změnit") { isLinking = true }
                            .font(.footnote.weight(.semibold))
                    }
                    if mine.isEmpty {
                        Text("V rozpisu zatím nevidíme „\(name)“. Zkontroluj, jak tě trenér píše.")
                            .font(.footnote)
                            .foregroundStyle(Theme.inkMuted)
                    }
                    ForEach(Array(mine.enumerated()), id: \.offset) { _, item in
                        HStack(spacing: 12) {
                            Text(item.date.map { Dates.dayTitle($0) } ?? "")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Theme.ink)
                            Spacer()
                            Text("\(item.row.start ?? "")–\(item.row.end ?? "")")
                                .font(.subheadline.weight(.bold).monospacedDigit())
                                .foregroundStyle(Theme.accent)
                        }
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Theme.training.background))
                    }
                }
                .card()
            } else if model.schedule?.linkSuggestion == nil {
                Button {
                    isLinking = true
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "link.circle.fill").font(.title2).foregroundStyle(Theme.accent)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Propoj se s rozpisem").font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
                            Text("Najdeme tě podle příjmení z profilu, nebo napiš, jak tě trenér v rozpisu píše.")
                                .font(.caption)
                                .foregroundStyle(Theme.inkMuted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
                    }
                    .card(padding: 14)
                }
                .buttonStyle(.plain)
            }
        }
    }

    // One day at a time, so the schedule needs no long scrolling.
    private var shownKey: String {
        let keys = model.days.compactMap(\.dateKey)
        guard keys.count > 1, keys.count == model.days.count else { return "all" }
        if let dayChoice, dayChoice == "all" || keys.contains(dayChoice) { return dayChoice }
        return keys.first { $0 >= Dates.todayKey() } ?? "all"
    }

    private var shownDays: [ScheduleDay] {
        let key = shownKey
        return key == "all" ? model.days : model.days.filter { $0.dateKey == key }
    }

    // Whose lessons these are, big and in the club's colours. More visiting
    // trainers at once: one card each, the shown one coloured.
    private var trainerCards: some View {
        VStack(alignment: .leading, spacing: 8) {
            if model.entries.count > 1 {
                Text("Vyber trenéra")
                    .font(.headline)
                    .foregroundStyle(Theme.ink)
            }
            ForEach(model.entries) { entry in
                if model.entries.count > 1 {
                    let isOn = entry.id == model.selected?.id

                    Button {
                        model.selectedID = entry.id
                        dayChoice = nil
                    } label: {
                        TrainerCard(title: entry.title, dates: model.dates(of: entry.id), isOn: isOn)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(isOn ? .isSelected : [])
                } else {
                    TrainerCard(title: entry.title, dates: model.dates(of: entry.id), isOn: true)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var dayPicker: some View {
        let shown = shownKey
        let today = Dates.todayKey()

        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(model.days.compactMap(\.dateKey), id: \.self) { key in
                    let isOn = key == shown

                    Button { dayChoice = key } label: {
                        VStack(spacing: 1) {
                            Text(key == today ? "Dnes" : Dates.shortWeekday(key))
                                .font(.caption2.weight(.bold))
                                .textCase(.uppercase)
                                .opacity(isOn ? 0.85 : 0.7)
                            Text("\(Dates.dayNumber(key)). \(Int(key.suffix(5).prefix(2)) ?? 0).")
                                .font(.subheadline.weight(.heavy).monospacedDigit())
                        }
                        .foregroundStyle(isOn ? Color.white : Theme.ink)
                        .padding(.horizontal, 12)
                        .frame(height: 46)
                        .background(RoundedRectangle(cornerRadius: 12).fill(isOn ? Theme.accent : Theme.surface))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(isOn ? Theme.accent : Theme.line, lineWidth: 1))
                        .opacity(key < today && !isOn ? 0.6 : 1)
                    }
                    .buttonStyle(.plain)
                }
                Button { dayChoice = "all" } label: {
                    Text("Všechny dny")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(shown == "all" ? Color.white : Theme.inkMuted)
                        .padding(.horizontal, 12)
                        .frame(height: 46)
                        .background(RoundedRectangle(cornerRadius: 12).fill(shown == "all" ? Theme.accent : Theme.surface))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(shown == "all" ? Theme.accent : Theme.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 1)
        }
    }

    private func isPast(day: String?, row: ScheduleRow) -> Bool {
        guard let day, let end = row.end else { return false }
        let today = Dates.todayKey()
        return day < today || (day == today && end <= Dates.nowTime())
    }

    private func isNow(day: String?, row: ScheduleRow) -> Bool {
        guard let day, day == Dates.todayKey(), let start = row.start, let end = row.end else { return false }
        let now = Dates.nowTime()
        return start <= now && now < end
    }

    private func canAsk(day: String?, row: ScheduleRow) -> Bool {
        guard model.isPublished, let day, row.kind == .lesson, row.text != ScheduleParser.hiddenName,
              !isPast(day: day, row: row) else { return false }
        return model.canSignOff(day, start: row.start) || model.canCancel || model.canMove(day, start: row.start)
    }

    private var requestRules: String {
        let cancel = model.cancelUntil.map(Dates.dayTitle) ?? ""
        let start = model.canCancel
            ? "Nemůžeš na lekci? Klepni na svůj řádek: zrušit ji jde do \(cancel) (týden před příjezdem trenéra), "
            : "Zrušit lekci už přes rozpis nejde (šlo týden před příjezdem trenéra). "
        return start + "o přesun nebo prohození můžeš požádat nejpozději 4 hodiny před lekcí (prohození pak ostatní potvrdí do 2 hodin před) – nemusí ale vyjít. Potom už jen po osobní domluvě s organizátorem."
    }
}

struct ScheduleRowView: View {
    let row: ScheduleRow
    let isPast: Bool
    let isNow: Bool
    let canRequest: Bool
    var isMine = false
    var canSignUp = false
    // A free time offered to somebody waiting.
    var isHeld = false

    private var isHidden: Bool { row.text == ScheduleParser.hiddenName }

    private var style: KindStyle {
        switch row.kind {
        case .group: return Theme.event
        case .pause: return Theme.closed
        case .lesson: return isNow ? Theme.free : isHidden ? Theme.closed : Theme.training
        case .free: return Theme.free
        case .note: return Theme.closed
        }
    }

    var body: some View {
        if row.kind == .note {
            Text(row.text)
                .font(.footnote)
                .foregroundStyle(Theme.inkMuted)
                .padding(.vertical, 2)
        } else {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(row.start ?? "").font(.subheadline.weight(.bold).monospacedDigit())
                    Text(row.end ?? "").font(.caption.monospacedDigit()).opacity(0.75)
                }
                .timeColumn()

                switch row.kind {
                case .group:
                    Label(row.label, systemImage: "person.3.fill").font(.body.weight(.bold))
                case .pause:
                    Label(row.text, systemImage: "cup.and.saucer.fill").font(.subheadline.italic())
                default:
                    Text(row.label.isEmpty ? "–" : row.label).font(.body.weight(isHidden ? .regular : .semibold))
                }

                Spacer(minLength: 4)

                if isMine {
                    Badge(text: "Ty", style: Theme.event)
                }
                if canSignUp {
                    Label("Zapsat se", systemImage: "plus")
                        .font(.footnote.weight(.bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .frame(minHeight: 32)
                        .background(Capsule().fill(Theme.accent))
                } else if isHeld {
                    Badge(text: "čeká na náhradníka", style: Theme.cleanup)
                } else if isNow {
                    Badge(text: "Teď", style: Theme.free)
                } else if canRequest {
                    Image(systemName: "ellipsis.circle")
                        .font(.title3)
                        .opacity(0.6)
                        .accessibilityLabel("Zrušit nebo přesunout")
                }
            }
            .foregroundStyle(style.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, row.kind == .pause ? 8 : 11)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(style.background))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(isMine ? Theme.accent : style.line.opacity(row.kind == .lesson && !isNow ? 0 : 1), lineWidth: isMine ? 2 : 1)
            )
            .opacity(isPast ? 0.45 : 1)
        }
    }
}

struct ScheduleRequestView: View {
    let date: String
    let row: ScheduleRow
    // The whole schedule, to pick where to move the lesson.
    let days: [ScheduleDay]
    let canCancel: Bool
    let canMove: Bool
    // The schedule's id: this lesson the account can sign off from by itself.
    let signOffFrom: Int?
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var kind: String
    @State private var name: String
    @State private var preferred = ""
    // Another couple's lesson to swap with ("date|start").
    @State private var target: String?
    @State private var phone = ""
    @State private var note = ""
    @State private var isSending = false
    @State private var error: String?

    init(
        date: String, row: ScheduleRow, days: [ScheduleDay], canCancel: Bool, canMove: Bool, signOffFrom: Int?,
        onDone: @escaping (String) -> Void
    ) {
        self.date = date
        self.row = row
        self.days = days
        self.canCancel = canCancel
        self.canMove = canMove
        self.signOffFrom = signOffFrom
        self.onDone = onDone
        _kind = State(initialValue: signOffFrom != nil ? "off" : canCancel ? "cancel" : "move")
        _name = State(initialValue: row.text)
    }

    private var kinds: [(String, String)] {
        (signOffFrom != nil ? [("off", "Odepsat se")] : canCancel ? [("cancel", "Zrušit")] : []) + (canMove ? [("move", "Přesunout")] : [])
    }

    private struct Option: Identifiable {
        let date: String
        let start: String
        let text: String
        var id: String { "\(date)|\(start)" }
    }

    // The other lessons still ahead, to swap with.
    private var options: [Option] {
        let today = Dates.todayKey()
        return days.flatMap { day -> [Option] in
            guard let key = day.dateKey, key >= today else { return [] }
            return day.rows.compactMap { item in
                guard item.kind == .lesson || item.kind == .free, let start = item.start, !(key == date && start == row.start),
                      ScheduleModel.canMove(key, start: start) else { return nil }
                return Option(date: key, start: start, text: item.label)
            }
        }
    }

    // What the managers read: the picked lesson, or the time written by hand.
    private var wish: String {
        if let target, let option = options.first(where: { $0.id == target }) {
            let time = "\(Dates.shortDay(option.date)) \(option.start)"
            if option.text == "Volno" { return "na volný čas \(time)" }
            if option.text == ScheduleParser.hiddenName { return "prohodit s lekcí \(time)" }
            return String("prohodit s \(option.text) (\(Dates.shortDay(option.date)) \(option.start))".prefix(120))
        }
        return preferred.trimmingCharacters(in: .whitespaces)
    }

    private var picker: some View {
        let dates = options.map(\.date).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }

        return VStack(alignment: .leading, spacing: 10) {
            ForEach(dates, id: \.self) { key in
                VStack(alignment: .leading, spacing: 6) {
                    Text(Dates.shortDay(key).uppercased())
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.inkMuted)
                    ForEach(options.filter { $0.date == key }) { option in
                        let isOn = option.id == target

                        Button {
                            withAnimation(.snappy) {
                                target = isOn ? nil : option.id
                                preferred = ""
                            }
                        } label: {
                            HStack(spacing: 12) {
                                Text(option.start)
                                    .font(.subheadline.weight(.semibold).monospacedDigit())
                                    .foregroundStyle(isOn ? Color.white : Theme.inkMuted)
                                    .timeColumn(width: 48)
                                Text(option.text)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(isOn ? Color.white : Theme.ink)
                                    .multilineTextAlignment(.leading)
                                Spacer(minLength: 0)
                                if isOn {
                                    Image(systemName: "checkmark").font(.subheadline.weight(.bold)).foregroundStyle(.white)
                                }
                            }
                            .padding(.horizontal, 12)
                            .frame(minHeight: 42)
                            .background(
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .fill(isOn ? AnyShapeStyle(Theme.accent) : AnyShapeStyle(Theme.surface))
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .stroke(isOn ? Color.clear : Theme.line, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    var body: some View {
        BrandSheet(
            title: signOffFrom != nil ? "Odepsat se nebo přesunout" : canCancel ? "Zrušit nebo přesunout" : "Přesunout lekci",
            subtitle: row.text,
            primaryTitle: kind == "off" ? "Odepsat se z lekce" : "Odeslat žádost",
            primaryDisabled: name.trimmingCharacters(in: .whitespaces).isEmpty || (kind == "move" && wish.isEmpty),
            isWorking: isSending,
            onPrimary: { Task { await send() } }
        ) {
            VStack(alignment: .leading, spacing: 6) {
                Badge(text: "Lekce", style: Theme.training)
                Text("\(row.start ?? "")–\(row.end ?? "")").font(.largeTitle.weight(.heavy).monospacedDigit())
                Text("\(Dates.dayTitle(date).capitalized(with: Dates.czech)) · \(row.text)")
                    .font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(Theme.training.ink)
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Theme.training.background))

            VStack(alignment: .leading, spacing: 14) {
                if kinds.count > 1 {
                    ChoicePills(options: kinds, selection: $kind)
                }
                if kind == "off" {
                    FieldNote(text: "Lekce se hned uvolní a může si ji zapsat někdo jiný.")
                } else if !canCancel, signOffFrom == nil {
                    FieldNote(text: "Zrušit lekci už přes rozpis nejde (šlo týden před příjezdem trenéra) – jen po osobní domluvě s organizátorem.")
                }
                if kind == "move" {
                    Label("Přesun nemusí jít – záleží na volných časech trenéra. Dokud ho nepotvrdíme, lekce platí.", systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.cleanup.ink)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Theme.cleanup.background))
                    if !options.isEmpty {
                        Text("Kam přesunout")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.ink)
                        FieldNote(text: "Ťukni na volný čas nebo na lekci, se kterou by ses prohodil/a, nebo dole napiš jiný čas.")
                        picker
                    }
                    FieldBox(label: options.isEmpty ? "Kam přesunout" : "Nebo jiný čas") {
                        TextField("např. odpoledne po 15:00", text: $preferred)
                            .onChange(of: preferred) { _, value in
                                if !value.isEmpty { target = nil }
                            }
                    }
                }
            }
            .card()

            if kind != "off" {
                VStack(spacing: 14) {
                    FieldBox(label: "Tvoje jméno") {
                        TextField("jméno", text: $name)
                    }
                    FieldBox(label: "Telefon (nepovinné)") {
                        TextField("abychom se ozvali", text: $phone)
                            .keyboardType(.phonePad)
                    }
                    NoteField(label: "Poznámka", placeholder: "nepovinné", text: $note)
                }
                .card()

                FieldNote(text: "Lekce platí, dokud ti zrušení nebo přesun nepotvrdíme.")
            }

            if let error {
                ErrorBanner(text: error)
            }
        }
    }

    private func send() async {
        isSending = true
        defer { isSending = false }

        do {
            if kind == "off", let schedule = signOffFrom {
                onDone(try await ScheduleModel.changeSignUp("DELETE", schedule: schedule, date: date, start: row.start ?? ""))
                dismiss()
                return
            }

            let response = try await API.send(
                "POST",
                "/api/rozpis/zadosti",
                body: [
                    "date": date,
                    "kind": kind,
                    "lessonName": row.text,
                    "note": note.trimmingCharacters(in: .whitespacesAndNewlines),
                    "phone": phone.trimmingCharacters(in: .whitespaces),
                    "preferred": kind == "move" ? wish : "",
                    "requesterName": name.trimmingCharacters(in: .whitespaces),
                    "start": row.start ?? "",
                ],
                as: MessageResponse.self
            )
            onDone(response.message ?? "Žádost je odeslaná.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Signs up for a free time of the visiting trainer; the name goes to the
// schedule right away.
struct ScheduleSignUpView: View {
    let schedule: Int
    // Whose lesson it is.
    let trainer: String
    let date: String
    let row: ScheduleRow
    // Whom the account can sign up with one tap: the couple, one of them, children.
    let names: [String]
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var isSending = false
    @State private var error: String?

    var body: some View {
        BrandSheet(
            title: "Zapsat se na lekci",
            subtitle: "Externí trenér",
            primaryTitle: "Zapsat se na lekci",
            primaryDisabled: name.trimmingCharacters(in: .whitespaces).isEmpty,
            isWorking: isSending,
            onPrimary: { Task { await send() } }
        ) {
            VStack(alignment: .leading, spacing: 6) {
                Badge(text: "Volno", style: Theme.free)
                Text(trainer).font(.title2.weight(.heavy))
                Text("\(row.start ?? "")–\(row.end ?? "")").font(.largeTitle.weight(.heavy).monospacedDigit())
                Text(Dates.dayTitle(date).capitalized(with: Dates.czech)).font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(Theme.free.ink)
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Theme.free.background))

            Label("Na lekci přijď \(ScheduleModel.arriveMinutes) minut předem.", systemImage: "clock.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.training.ink)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.training.background))

            VStack(alignment: .leading, spacing: 14) {
                if names.count > 1 {
                    Text("Koho zapsat")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.inkMuted)
                    ForEach(names, id: \.self) { option in
                        let isOn = option == name

                        Button {
                            withAnimation(.snappy) { name = option }
                        } label: {
                            HStack(spacing: 12) {
                                Text(option)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(isOn ? Color.white : Theme.ink)
                                    .multilineTextAlignment(.leading)
                                Spacer(minLength: 0)
                                if isOn {
                                    Image(systemName: "checkmark").font(.subheadline.weight(.bold)).foregroundStyle(.white)
                                }
                            }
                            .padding(.horizontal, 12)
                            .frame(minHeight: 44)
                            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(isOn ? Theme.accent : Theme.surface))
                            .overlay(
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .stroke(isOn ? Color.clear : Theme.line, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
                FieldBox(label: "Jméno v rozpisu") {
                    TextField("Jan Novák / Eva Dvořáková", text: $name)
                        .textInputAutocapitalization(.words)
                        .autocorrectionDisabled()
                }
                FieldNote(text: "Jdete v páru? Napiš obě jména, třeba „Jan Novák / Eva Dvořáková“.")
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
        .onAppear {
            if name.isEmpty { name = names.first ?? "" }
        }
    }

    private func send() async {
        isSending = true
        defer { isSending = false }

        do {
            onDone(try await ScheduleModel.changeSignUp(
                "POST",
                schedule: schedule,
                date: date,
                start: row.start ?? "",
                name: name.trimmingCharacters(in: .whitespaces)
            ))
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Links the account with the dancer's name in the schedule (saved in the
// profile, so it works on every device).
struct ScheduleNameView: View {
    let current: String
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var isSaving = false
    @State private var error: String?

    var body: some View {
        BrandSheet(
            title: "Jméno v rozpisu",
            subtitle: "Jak tě píše externí trenér",
            primaryTitle: "Uložit",
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            VStack(spacing: 10) {
                FieldBox(label: "Jméno v rozpisu") {
                    TextField("např. Novák", text: $name)
                        .textInputAutocapitalization(.words)
                        .autocorrectionDisabled()
                }
                FieldNote(text: "Stačí příjmení, jak je v rozpisu (\"Novák\" najde i řádek „Novák / Dvořáková“). Prázdné = zrušit propojení.")
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
        .presentationDetents([.medium])
        .onAppear { name = current }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }

        do {
            let wanted = name.trimmingCharacters(in: .whitespaces)
            let response = try await API.send(
                "PUT",
                "/api/account/profile",
                body: ["scheduleName": wanted],
                as: ProfileSaveResponse.self
            )
            try response.check(scheduleName: wanted)
            onSaved()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
