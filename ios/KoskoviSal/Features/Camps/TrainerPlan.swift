import Observation
import SwiftUI

// A camp where the person teaches; the token leads to their lessons there.
struct CampTeaching: Decodable, Identifiable, Hashable {
    let token: String
    let title: String
    let from: String
    let to: String
    let trainer: String

    var id: String { token }
}

// Whom and when one trainer teaches at a camp (/api/soustredeni/trener/<token>).
struct TrainerSchedule: Decodable {
    struct CampInfo: Decodable {
        let from: String
        let place: String?
        let title: String
        let to: String
    }

    struct Day: Decodable {
        let dateKey: String?
        let rows: [Row]
    }

    struct Row: Decodable {
        let end: String?
        let kind: String
        let start: String?
        let text: String
    }

    let camp: CampInfo
    let days: [Day]
    let trainer: String

    var scheduleDays: [ScheduleDay] {
        days.map { day in
            ScheduleDay(dateKey: day.dateKey, rows: day.rows.map { row in
                let kind: ScheduleRowKind = row.kind == "break" ? .pause : row.kind == "group" ? .group : .lesson
                return ScheduleRow(kind: kind, start: row.start, end: row.end, text: row.text)
            })
        }
    }
}

// The trainers' links ("/soustredeni/trener/<token>", in the app
// "tkkoskovi://trener/<token>"). Somebody without an account then sees only
// their lessons, until they open the whole app.
@MainActor
@Observable
final class TrainerAccess {
    static let shared = TrainerAccess()

    private static let tokensKey = "trainer.tokens"
    private static let onlyKey = "trainer.only"

    // The newest first.
    private(set) var tokens = UserDefaults.standard.stringArray(forKey: TrainerAccess.tokensKey) ?? []
    var isOnly = UserDefaults.standard.bool(forKey: TrainerAccess.onlyKey) {
        didSet { UserDefaults.standard.set(isOnly, forKey: Self.onlyKey) }
    }
    // The lessons open over the app.
    var opened: TrainerToken?

    static func token(in text: String) -> String? {
        guard let range = text.range(of: #"trener/[A-Za-z0-9_-]{16,}"#, options: .regularExpression) else { return nil }
        return String(text[range].dropFirst("trener/".count))
    }

    func open(_ token: String, session: SessionModel) async {
        tokens = Array(([token] + tokens.filter { $0 != token }).prefix(8))
        UserDefaults.standard.set(tokens, forKey: Self.tokensKey)
        // The app may have just started.
        if !session.isSignedIn { await session.refresh() }

        if session.isSignedIn {
            isOnly = false
            opened = TrainerToken(id: token)
            await CampModel.shared.load()
        } else {
            isOnly = true
        }
    }
}

struct TrainerToken: Identifiable {
    let id: String
}

// The app of a trainer without an account: only their lessons.
struct TrainerOnlyView: View {
    let token: String

    var body: some View {
        TrainerPlanView(token: token) {
            Button("Celá aplikace TK Koškovi") {
                TrainerAccess.shared.opened = nil
                TrainerAccess.shared.isOnly = false
                AppNavigation.shared.tab = .info
            }
            .buttonStyle(SecondaryButtonStyle())
            FieldNote(text: "Kalendář sálu, info a přihlášení. K tomuhle rozpisu se vrátíš v Infu, nebo znovu přes odkaz.")
        }
    }
}

struct TrainerPlanSheet: View {
    let token: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        TrainerPlanView(token: token) {
            Button("Zavřít") { dismiss() }.buttonStyle(SecondaryButtonStyle())
        }
    }
}

struct TrainerPlanView<Footer: View>: View {
    let token: String
    @ViewBuilder var footer: () -> Footer
    @Environment(\.scenePhase) private var scenePhase
    @State private var schedule: TrainerSchedule?
    @State private var days: [ScheduleDay] = []
    // The day shown (nil: today or the next one; "all").
    @State private var choice: String?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let error { ErrorBanner(text: error) }
                if schedule != nil {
                    if days.isEmpty {
                        EmptyCard(
                            icon: "calendar.badge.clock",
                            title: "Rozpis zatím není hotový",
                            text: "Až budou lekce uložené, najdeš je tady."
                        )
                    } else {
                        if let today = days.first(where: { $0.dateKey == Dates.todayKey() }) {
                            TrainerNowCard(steps: TimerStep.of(today))
                        }
                        if hasNext { TrainerTimerCard(token: token) }
                        if days.count > 1 { dayPicker }
                        ForEach(days.filter { shown == "all" || $0.dateKey == shown }) { day in dayCard(day) }
                    }
                } else if error == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                }
                footer()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
        }
        .pageBackground()
        .safeAreaInset(edge: .top, spacing: 0) {
            BrandHeader(title: schedule?.trainer ?? "Můj rozpis", subtitle: subtitle)
        }
        .refreshable { await load() }
        .task(id: token) { await load() }
        // Changes made while the app was away.
        .onChange(of: scenePhase) {
            if scenePhase == .active { Task { await load() } }
        }
    }

    private var hasNext: Bool {
        days.contains { ($0.dateKey ?? "") >= Dates.todayKey() }
    }

    private var subtitle: String {
        guard let camp = schedule?.camp else { return "Lekce na soustředění" }
        return "\(camp.title) · \(Camp.range(camp.from, camp.to))"
    }

    private var shown: String {
        if days.count < 2 { return "all" }
        let keys = days.compactMap(\.dateKey)
        if let choice, choice == "all" || keys.contains(choice) { return choice }
        return keys.first { $0 >= Dates.todayKey() } ?? "all"
    }

    private var dayPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(days.compactMap(\.dateKey), id: \.self) { key in
                    dayButton(key == Dates.todayKey() ? "Dnes" : Dates.shortDay(key), key)
                }
                dayButton("Všechny dny", "all")
            }
            .padding(.horizontal, 1)
        }
    }

    private func dayButton(_ title: String, _ key: String) -> some View {
        let isOn = shown == key

        return Button { choice = key } label: {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(isOn ? Color.white : Theme.ink)
                .padding(.horizontal, 14)
                .frame(minHeight: 40)
                .background(Capsule().fill(isOn ? Theme.accent : Theme.surface))
                .overlay(Capsule().stroke(isOn ? Theme.accent : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private func dayCard(_ day: ScheduleDay) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if let date = day.dateKey {
                HStack {
                    Text(Dates.dayTitle(date).capitalized(with: Dates.czech))
                        .font(.title3.weight(.bold))
                        .foregroundStyle(Theme.ink)
                    Spacer()
                    if date == Dates.todayKey() { Badge(text: "Dnes", style: Theme.free) }
                }
                .padding(.bottom, 2)
            }
            ForEach(day.rows) { row in
                ScheduleRowView(row: row, isPast: isPast(day.dateKey, row), isNow: isNow(day.dateKey, row), canRequest: false)
            }
        }
        .card()
    }

    private func isPast(_ day: String?, _ row: ScheduleRow) -> Bool {
        guard let day, let end = row.end else { return false }
        let today = Dates.todayKey()
        return day < today || (day == today && end <= Dates.nowTime())
    }

    private func isNow(_ day: String?, _ row: ScheduleRow) -> Bool {
        guard let day, day == Dates.todayKey(), let start = row.start, let end = row.end else { return false }
        let now = Dates.nowTime()
        return start <= now && now < end
    }

    private func load() async {
        do {
            let answer = try await API.get("/api/soustredeni/trener/\(API.segment(token))", as: TrainerSchedule.self)
            days = answer.scheduleDays
            schedule = answer
            error = nil
            TrainerTimer.shared.show(token, answer)
            if hasNext && TrainerTimer.shared.isOn(token) && !Demo.isOn { await TrainerTimer.shared.ask() }
        } catch is CancellationError {
            return
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct TeachingRow: View {
    let item: CampTeaching

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                Text("\(Camp.range(item.from, item.to)) · koho a kdy učím").font(.footnote).foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 6)
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }
}
