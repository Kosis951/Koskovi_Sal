import SwiftUI

// A camp whose timetable is out, for everybody.
struct CampTimetableLink: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let from: String
    let to: String
}

// The timetable (/api/soustredeni/<id>/program). Before the camp starts, the web
// sends the names only in the person's own lessons.
struct CampTimetable: Decodable {
    struct CampInfo: Decodable {
        let from: String
        let place: String?
        let title: String
        let to: String
    }

    struct Day: Decodable {
        let dateKey: String
        var rows: [Row]
    }

    struct Row: Decodable {
        let end: String
        let kind: String
        let start: String
        let text: String
        // Empty: for everybody.
        let trainer: String
        // A lesson of the person who looks at it.
        var isMine: Bool?
    }

    let camp: CampInfo
    let days: [Day]
    // The days as they are in the PDF, a page for TimetableSheetView; an older
    // web does not have it.
    var list: String?
    // The names of the others are not there yet, so there is nobody to look
    // for; the page in `list` says why.
    var isMasked: Bool?

    var own: [Day] {
        days.compactMap { day in
            var day = day
            day.rows = day.rows.filter { $0.isMine == true }
            return day.rows.isEmpty ? nil : day
        }
    }

    // The lessons of a dancer or a trainer. A couple is there by the surnames,
    // so "Jan Novák" looks for the surname when there is no such full name (as
    // camp-timetable.ts on the web).
    func search(_ query: String) -> [Day] {
        func fold(_ value: String) -> String {
            value.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Dates.czech)
        }
        let words = fold(query).split(whereSeparator: \.isWhitespace).map(String.init)
        guard let first = words.first, let last = words.last else { return days }

        for wanted in [words, [last], [first]] {
            let found = days.compactMap { day -> Day? in
                var day = day
                day.rows = day.rows.filter { row in
                    let text = fold("\(row.text) \(row.trainer)")
                    return row.kind == "lesson" && wanted.allSatisfy { text.contains($0) }
                }
                return day.rows.isEmpty ? nil : day
            }
            if !found.isEmpty { return found }
        }
        return []
    }
}

struct CampTimetableRow: View {
    let item: CampTimetableLink

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                Text("\(Camp.range(item.from, item.to)) · najdi svoje lekce").font(.footnote).foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 6)
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }
}

struct CampTimetableView: View {
    let item: CampTimetableLink
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    // Kept, so the person does not type their name again.
    @AppStorage("timetable.query") private var query = ""
    @State private var timetable: CampTimetable?
    @State private var choice: String?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let error { ErrorBanner(text: error) }
                if let timetable {
                    if timetable.isMasked != true { searchField }
                    content(timetable)
                } else if error == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
        }
        .scrollDismissesKeyboard(.interactively)
        .pageBackground()
        .safeAreaInset(edge: .top, spacing: 0) {
            BrandHeader(title: "Rozpis soustředění", subtitle: "\(item.title) · \(Camp.range(item.from, item.to))") {
                HeaderButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .onChange(of: scenePhase) {
            if scenePhase == .active { Task { await load() } }
        }
    }

    private var searchField: some View {
        FieldBox(label: "Najdi svoje jméno") {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(Theme.inkSoft)
                TextField("Jméno nebo trenér", text: $query)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.inkSoft)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Smazat hledání")
                }
            }
        }
    }

    @ViewBuilder private func content(_ timetable: CampTimetable) -> some View {
        let isSearching = timetable.isMasked != true && !query.trimmingCharacters(in: .whitespaces).isEmpty
        let found = timetable.search(isSearching ? query : "")
        let own = timetable.own
        let shown = shownDay(timetable)

        if isSearching {
            let count = found.reduce(0) { $0 + $1.rows.count }
            FieldNote(text: count > 0
                ? "Nalezeno: \(count) \(Camp.plural(count, "lekce", "lekce", "lekcí"))"
                : "Nikoho takového v rozpisu není. Zkus jen příjmení.")
        } else {
            if !own.isEmpty {
                Text("Tvoje lekce")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(Theme.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                ForEach(own, id: \.dateKey) { dayCard($0) }
            }
            if timetable.days.count > 1 { dayPicker(timetable, shown) }
        }
        // The sheet shows the chosen day; the found lessons are listed too.
        if isSearching || timetable.list == nil {
            ForEach(isSearching ? found : found.filter { shown == "all" || $0.dateKey == shown }, id: \.dateKey) { day in
                dayCard(day)
            }
        }
        if let list = timetable.list {
            TimetableSheetView(html: list, day: shown, query: isSearching ? query : "")
                .frame(height: 560)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
            FieldNote(text: "Rozpis posuneš do stran a dvěma prsty přiblížíš.")
        }
    }

    private func shownDay(_ timetable: CampTimetable) -> String {
        let keys = timetable.days.map(\.dateKey)
        if let choice, choice == "all" || keys.contains(choice) { return choice }
        return keys.first { $0 >= Dates.todayKey() } ?? "all"
    }

    private func dayPicker(_ timetable: CampTimetable, _ shown: String) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(timetable.days.map(\.dateKey) + ["all"], id: \.self) { key in
                    let isOn = shown == key
                    Button { choice = key } label: {
                        Text(key == "all" ? "Všechny dny" : key == Dates.todayKey() ? "Dnes" : Dates.shortDay(key))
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
            }
            .padding(.horizontal, 1)
        }
    }

    private func dayCard(_ day: CampTimetable.Day) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(Dates.dayTitle(day.dateKey).capitalized(with: Dates.czech))
                .font(.title3.weight(.bold))
                .foregroundStyle(Theme.ink)
            ForEach(Array(day.rows.enumerated()), id: \.offset) { _, row in
                let isToday = day.dateKey == Dates.todayKey()
                let now = Dates.nowTime()
                ScheduleRowView(
                    row: ScheduleRow(
                        kind: row.kind == "break" ? .pause : row.kind == "group" ? .group : .lesson,
                        start: row.start,
                        end: row.end,
                        text: row.trainer.isEmpty ? row.text : "\(row.text)\n\(row.trainer)"
                    ),
                    isPast: day.dateKey < Dates.todayKey() || (isToday && row.end <= now),
                    isNow: isToday && row.start <= now && now < row.end,
                    canRequest: false
                )
            }
        }
        .card()
    }

    private func load() async {
        do {
            timetable = try await API.get("/api/soustredeni/\(API.segment(item.id))/program?list=html&prihlasky=\(CampModel.savedTokens.joined(separator: ","))", as: CampTimetable.self)
            error = nil
        } catch is CancellationError {
            return
        } catch {
            self.error = error.localizedDescription
        }
    }
}
