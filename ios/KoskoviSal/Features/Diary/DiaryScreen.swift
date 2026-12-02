import SwiftUI

// The couple's training diary (as diary.ts on the web): what they trained and
// how hard, what the trainers planned, their lessons and camps.

struct DiaryPerson: Decodable, Hashable {
    let name: String
    let username: String
}

struct DiaryEntry: Decodable, Identifiable, Hashable {
    let author: String
    let authorName: String
    // A trainer's note to the entry.
    var coachAt: String?
    var coachName: String?
    var coachNote: String?
    let date: String
    let editors: [String]
    let id: Int
    let intensity: Int
    let isTrainer: Bool
    let kind: String
    let minutes: Int
    let note: String
    let source: String?
    let style: String
}

struct DiaryItem: Decodable, Hashable {
    let date: String
    let end: String
    let range: String?
    let source: String
    let start: String
    let title: String

    var minutes: Int { start.isEmpty || end.isEmpty ? 0 : max(Dates.minutes(end) - Dates.minutes(start), 0) }
}

struct DiaryWeek: Decodable, Hashable {
    let lat: Double
    let minutes: Int
    let start: String
    let stt: Double
    let units: Int
}

struct DiaryStats: Decodable, Hashable {
    let averageIntensity: Double
    let lat: Double
    let load: Int?
    let minutes: Int
    let stt: Double
    let units: Int
    let weeks: [DiaryWeek]?

    // "45 % standard, 55 % latina"
    var share: String? {
        let total = stt + lat
        guard total > 0 else { return nil }
        let standard = Int((stt / total * 100).rounded())
        return "\(standard) % standard, \(100 - standard) % latina"
    }
}

struct Diary: Decodable {
    struct Couple: Decodable {
        let isMember: Bool
        let key: String
        let name: String
    }

    let couple: Couple
    let entries: [DiaryEntry]
    let stats: DiaryStats
    let toLog: [DiaryItem]
    let trainerOptions: [DiaryPerson]
    let trainers: [DiaryPerson]
    let upcoming: [DiaryItem]
    let username: String
    var message: String?
}

enum DiaryText {
    static let kinds = [
        ("trenink", "Trénink"), ("lekce", "Lekce"), ("soutez", "Soutěž"), ("kondice", "Kondice"), ("plan", "Tréninkový plán"), ("jine", "Jiné"),
    ]
    static let styles = [("stt", "Standard"), ("lat", "Latina"), ("both", "Obojí"), ("none", "Bez tance")]

    static func kind(_ value: String) -> String { kinds.first { $0.0 == value }?.1 ?? "Jiné" }
    static func style(_ value: String) -> String { styles.first { $0.0 == value }?.1 ?? "" }

    static func hours(_ minutes: Int) -> String {
        minutes >= 60
            ? "\(String(format: "%.1f", Double(minutes) / 60).replacingOccurrences(of: ".", with: ",")) h"
            : "\(minutes) min"
    }

    // The Monday of the week.
    static func weekStart(_ key: String) -> String {
        guard let date = Dates.date(key) else { return key }
        let weekday = Calendar(identifier: .gregorian).component(.weekday, from: date)
        return Dates.addDays(-((weekday + 5) % 7), to: key)
    }
}

private struct DiaryDraft: Identifiable {
    var id: Int?
    var date = Date()
    var kind = "trenink"
    var style = "both"
    var minutes = 90
    var intensity = 0
    var note = ""
    var source: String?

    var identity: String { "\(id ?? -1)\(source ?? "")" }

    var body: [String: Any] {
        var entry: [String: Any] = [
            "date": Dates.key(date), "intensity": intensity, "kind": kind, "minutes": minutes, "note": note, "style": style,
        ]
        if let source { entry["source"] = source }
        return entry
    }
}

struct DiaryScreen: View {
    // Nil: the own couple's; else a student's (for their trainer).
    let coupleKey: String?
    @State private var diary: Diary?
    @State private var error: String?
    @State private var notice: String?
    @State private var draft: DiaryDraft?
    @State private var deleting: DiaryEntry?
    @State private var isChoosing = false
    @State private var coaching: DiaryEntry?

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let notice { NoticeBanner(text: notice) }
                if let error {
                    if diary == nil {
                        EmptyCard(icon: "person.2", title: "Deník je pro pár", text: error)
                    } else {
                        ErrorBanner(text: error)
                    }
                }
                if let diary {
                    head(diary)
                    fromTrainers(diary.entries)
                    statsCard(diary.stats)
                    HStack(spacing: 10) {
                        Button {
                            draft = DiaryDraft(kind: diary.couple.isMember ? "trenink" : "plan", minutes: diary.couple.isMember ? 90 : 0)
                        } label: {
                            Label(diary.couple.isMember ? "Zapsat trénink" : "Přidat záznam", systemImage: "plus")
                        }
                        .buttonStyle(PrimaryButtonStyle())
                        Button { draft = DiaryDraft(kind: "plan", minutes: 0) } label: { Label("Plán", systemImage: "list.bullet.clipboard") }
                            .buttonStyle(SecondaryButtonStyle())
                            .frame(maxWidth: 130)
                    }
                    if !diary.toLog.isEmpty { toLogCard(diary.toLog) }
                    if !diary.upcoming.isEmpty { upcomingCard(diary.upcoming) }
                    entries(diary)
                } else if error == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                }
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle(coupleKey == nil ? "Tréninkový deník" : (diary?.couple.name ?? "Deník"))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        .sheet(item: Binding(get: { draft.map(Box.init) }, set: { draft = $0?.value })) { box in
            DiaryEntryEditor(draft: box.value, isMember: diary?.couple.isMember ?? true) { body, id in
                await send(id == nil ? "POST" : "PUT", id.map { "/api/denik/\($0)" } ?? "/api/denik", body)
            }
        }
        .sheet(isPresented: $isChoosing) {
            if let diary {
                DiaryTrainersView(options: diary.trainerOptions, chosen: Set(diary.trainers.map { $0.username.lowercased() })) { chosen in
                    await send("PUT", "/api/denik/treneri", ["trainers": Array(chosen)])
                }
            }
        }
        .sheet(item: $coaching) { entry in
            CoachNoteEditor(entry: entry) { note in
                await send("PUT", "/api/denik/\(entry.id)", ["coachNote": note])
            }
        }
        .alert("Smazat záznam?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting) { entry in
            Button("Smazat", role: .destructive) {
                Task { await send("DELETE", "/api/denik/\(entry.id)\(query)", nil) }
            }
            Button("Zpět", role: .cancel) {}
        } message: { _ in
            Text("Nejde to vrátit.")
        }
    }

    private var query: String {
        coupleKey.map { "?par=\(API.segment($0))" } ?? ""
    }

    // --- Cards ---

    private func head(_ diary: Diary) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(diary.couple.name).font(.headline).foregroundStyle(Theme.ink)
            Text(diary.trainers.isEmpty ? "Deník vidíte jen vy dva." : "Vidí i: \(diary.trainers.map(\.name).joined(separator: ", "))")
                .font(.footnote)
                .foregroundStyle(Theme.inkMuted)
            if diary.couple.isMember {
                Button { isChoosing = true } label: { Label("Trenéři", systemImage: "person.2") }
                    .buttonStyle(SecondaryButtonStyle())
            }
        }
        .card()
    }

    // The latest plan and notes of the trainers, above everything.
    @ViewBuilder private func fromTrainers(_ entries: [DiaryEntry]) -> some View {
        let plan = entries.first { $0.kind == "plan" }
        let notes = entries
            .filter { !($0.coachNote ?? "").isEmpty && $0.coachAt != nil }
            .sorted { ($0.coachAt ?? "") > ($1.coachAt ?? "") }
            .prefix(3)

        if plan != nil || !notes.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Label("Od trenéra", systemImage: "text.bubble.fill").font(.headline)
                if let plan {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Tréninkový plán od \(Dates.shortDay(plan.date)) · \(plan.authorName)").font(.caption.weight(.semibold))
                        Text(plan.note).font(.subheadline)
                    }
                }
                ForEach(Array(notes)) { entry in
                    Divider().overlay(Theme.training.line)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("K záznamu \(Dates.shortDay(entry.date)) (\(DiaryText.kind(entry.kind).lowercased())) · \(entry.coachName ?? "")")
                            .font(.caption.weight(.semibold))
                        Text(entry.coachNote ?? "").font(.subheadline)
                    }
                }
            }
            .foregroundStyle(Theme.training.ink)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Theme.training.background))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.training.line, lineWidth: 1))
        }
    }

    private func statsCard(_ stats: DiaryStats) -> some View {
        let weeks = stats.weeks ?? []
        let most = max(weeks.map(\.minutes).max() ?? 1, 1)

        return VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Poslední 4 týdny")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                stat("Jednotek", "\(stats.units)")
                stat("Čas", DiaryText.hours(stats.minutes))
                stat("Průměrná náročnost", stats.averageIntensity > 0 ? String(format: "%.1f / 10", stats.averageIntensity).replacingOccurrences(of: ".", with: ",") : "–")
                stat("Zátěž (min × náročnost)", (stats.load ?? 0) > 0 ? "\(stats.load ?? 0)" : "–")
            }
            if let share = stats.share {
                GeometryReader { geometry in
                    HStack(spacing: 0) {
                        Rectangle().fill(Theme.accent).frame(width: geometry.size.width * stats.stt / (stats.stt + stats.lat))
                        Rectangle().fill(Theme.event.line)
                    }
                }
                .frame(height: 10)
                .clipShape(Capsule())
                Text(share).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
            }
            if !weeks.isEmpty {
                HStack(alignment: .bottom, spacing: 6) {
                    ForEach(weeks, id: \.start) { week in
                        VStack(spacing: 4) {
                            VStack(spacing: 0) {
                                Spacer(minLength: 0)
                                Rectangle().fill(Theme.line).frame(height: 70 * CGFloat(max(Double(week.minutes) - week.stt - week.lat, 0)) / CGFloat(most))
                                Rectangle().fill(Theme.event.line).frame(height: 70 * CGFloat(week.lat) / CGFloat(most))
                                Rectangle().fill(Theme.accent).frame(height: 70 * CGFloat(week.stt) / CGFloat(most))
                            }
                            .frame(height: 70)
                            .frame(maxWidth: .infinity)
                            .background(Theme.subtle)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                            Text("\(week.units)×").font(.caption2).foregroundStyle(Theme.inkMuted)
                        }
                    }
                }
                FieldNote(text: "Minuty za 8 týdnů: modře standard, fialově latina, šedě ostatní.")
            }
        }
        .card()
    }

    private func stat(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(Theme.inkMuted).lineLimit(2)
            Text(value).font(.title3.weight(.heavy)).foregroundStyle(Theme.ink)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
    }

    private func toLogCard(_ items: [DiaryItem]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Doplnit do deníku")
            FieldNote(text: "Lekce za poslední 3 týdny, které v deníku ještě nejsou.")
            ForEach(items, id: \.source) { item in
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("\(Dates.shortDay(item.date)) \(item.start)–\(item.end)").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                        Text(item.title).font(.caption).foregroundStyle(Theme.inkMuted)
                    }
                    Spacer()
                    Button("Zapsat") {
                        draft = DiaryDraft(
                            date: Dates.date(item.date) ?? Date(), kind: "lekce", minutes: item.minutes > 0 ? item.minutes : 45,
                            note: item.title, source: item.source
                        )
                    }
                    .font(.subheadline.weight(.semibold))
                }
            }
        }
        .card()
    }

    private func upcomingCard(_ items: [DiaryItem]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Co vás čeká")
            ForEach(items, id: \.source) { item in
                InfoLine(label: item.range ?? "\(Dates.shortDay(item.date)) \(item.start)", value: item.title)
            }
        }
        .card()
    }

    @ViewBuilder private func entries(_ diary: Diary) -> some View {
        let weeks = Dictionary(grouping: diary.entries) { DiaryText.weekStart($0.date) }.sorted { $0.key > $1.key }

        if weeks.isEmpty {
            EmptyCard(icon: "book.closed", title: "Deník je prázdný", text: "Zapiš první trénink, nebo doplň lekce z rozpisu.")
        }
        ForEach(weeks, id: \.key) { week in
            let done = week.value.filter { $0.kind != "plan" }

            SectionTitle(text: "Týden od \(Dates.shortDay(week.key)) · \(done.count)× · \(DiaryText.hours(done.reduce(0) { $0 + $1.minutes }))")
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 4)
            ForEach(week.value) { entry in entryCard(entry, diary) }
        }
    }

    private func entryCard(_ entry: DiaryEntry, _ diary: Diary) -> some View {
        let canEdit = diary.couple.isMember || entry.author.lowercased() == diary.username.lowercased()
        // A trainer adds a note to the couple's entries.
        let canCoach = !diary.couple.isMember && !entry.isTrainer
        let details = [
            entry.style == "none" ? "" : DiaryText.style(entry.style),
            entry.minutes > 0 ? DiaryText.hours(entry.minutes) : "",
            entry.intensity > 0 ? "náročnost \(entry.intensity)/10" : "",
        ].filter { !$0.isEmpty }.joined(separator: " · ")

        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(Dates.shortDay(entry.date)) · \(DiaryText.kind(entry.kind))").font(.body.weight(.bold)).foregroundStyle(Theme.ink)
                    if !details.isEmpty { Text(details).font(.footnote).foregroundStyle(Theme.inkMuted) }
                }
                Spacer()
                Menu {
                    if canCoach {
                        Button("Poznámka trenéra", systemImage: "text.bubble") { coaching = entry }
                    }
                    if canEdit {
                        Button("Upravit", systemImage: "pencil") {
                            draft = DiaryDraft(
                                id: entry.id, date: Dates.date(entry.date) ?? Date(), kind: entry.kind, style: entry.style,
                                minutes: entry.minutes, intensity: entry.intensity, note: entry.note
                            )
                        }
                    }
                    if canEdit {
                        Button("Smazat", systemImage: "trash", role: .destructive) { deleting = entry }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle").font(.title3).foregroundStyle(Theme.accent).frame(width: 40, height: 36)
                }
                .accessibilityLabel("Možnosti záznamu")
            }
            if !entry.note.isEmpty { Text(entry.note).font(.subheadline).foregroundStyle(Theme.ink) }
            if let note = entry.coachNote, !note.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    Label("Poznámka trenéra · \(entry.coachName ?? "")", systemImage: "text.bubble.fill").font(.caption.weight(.semibold))
                    Text(note).font(.subheadline)
                }
                .foregroundStyle(Theme.training.ink)
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 10).fill(Theme.training.background))
                .overlay(alignment: .leading) { Rectangle().fill(Theme.accent).frame(width: 4).clipShape(RoundedRectangle(cornerRadius: 2)) }
            }
            Text((entry.isTrainer ? "Trenér: " : "Zapsal/a: ") + entry.authorName
                + (entry.editors.isEmpty ? "" : " · doplnil/a: \(entry.editors.joined(separator: ", "))"))
                .font(.caption)
                .foregroundStyle(Theme.inkSoft)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(entry.kind == "plan" ? Theme.training.background : Theme.surface))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(entry.kind == "plan" ? Theme.training.line : Theme.line, lineWidth: 1))
    }

    // --- Server ---

    private func load() async {
        if Demo.isOn {
            diary = Demo.diary
            if Demo.part == "entry" { draft = DiaryDraft(intensity: 7, note: "Variace jive, kondice") }
            return
        }

        do {
            diary = try await API.get("/api/denik\(query)", as: Diary.self)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    @discardableResult
    private func send(_ method: String, _ path: String, _ body: [String: Any]?) async -> Bool {
        var payload = body ?? [:]
        if let coupleKey, body != nil { payload["par"] = coupleKey }

        do {
            let answer = try await API.send(method, path, body: body == nil ? nil : payload, as: Diary.self)
            diary = answer
            notice = answer.message
            error = nil
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }
}

// A trainer's note to the couple's entry.
private struct CoachNoteEditor: View {
    let entry: DiaryEntry
    let onSave: (String) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var note = ""
    @State private var isSaving = false

    var body: some View {
        BrandSheet(
            title: "Poznámka trenéra",
            subtitle: "\(Dates.shortDay(entry.date)) · \(DiaryText.kind(entry.kind))",
            primaryTitle: "Uložit",
            isWorking: isSaving,
            onPrimary: {
                Task {
                    isSaving = true
                    if await onSave(note) { dismiss() }
                    isSaving = false
                }
            }
        ) {
            VStack(alignment: .leading, spacing: 10) {
                if !entry.note.isEmpty { Text(entry.note).font(.subheadline).foregroundStyle(Theme.inkMuted) }
                FieldBox(label: "Poznámka") {
                    TextField("Co zlepšit, na co se zaměřit…", text: $note, axis: .vertical)
                        .lineLimit(3...12)
                        .padding(.vertical, 12)
                }
                FieldNote(text: "Pár ji uvidí u záznamu a nahoře v deníku. Prázdná poznámka se smaže.")
            }
            .card()
        }
        .onAppear { note = entry.coachNote ?? "" }
    }
}

// A sheet's item needs an identity.
private struct Box: Identifiable {
    let value: DiaryDraft
    var id: String { value.identity }
}

private struct DiaryEntryEditor: View {
    @State var draft: DiaryDraft
    let isMember: Bool
    let onSave: ([String: Any], Int?) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var isSaving = false

    private var isPlan: Bool { draft.kind == "plan" }

    var body: some View {
        BrandSheet(
            title: draft.id != nil ? "Upravit záznam" : isPlan ? "Tréninkový plán" : "Nový záznam",
            primaryTitle: "Uložit",
            primaryDisabled: isPlan ? draft.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty : draft.minutes == 0,
            isWorking: isSaving,
            onPrimary: {
                Task {
                    isSaving = true
                    if await onSave(["entry": draft.body], draft.id) { dismiss() }
                    isSaving = false
                }
            }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                DateField(label: isPlan ? "Od kdy" : "Den", date: $draft.date)
                FieldBox(label: isPlan ? "Minut (nepovinné)" : "Minut") {
                    TextField("90", text: Binding(
                        get: { draft.minutes == 0 ? "" : String(draft.minutes) },
                        set: { draft.minutes = min(Int($0.filter(\.isNumber).prefix(3)) ?? 0, 720) }
                    ))
                    .keyboardType(.numberPad)
                }
                Text("Co to bylo").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 8)], spacing: 8) {
                    ForEach(DiaryText.kinds.filter { isMember || $0.0 != "soutez" }, id: \.0) { kind in
                        chip(kind.1, isOn: draft.kind == kind.0) { draft.kind = kind.0 }
                    }
                }
                Text("Tance").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 8)], spacing: 8) {
                    ForEach(DiaryText.styles, id: \.0) { style in
                        chip(style.1, isOn: draft.style == style.0) { draft.style = style.0 }
                    }
                }
                if !isPlan {
                    Text("Jak náročné to bylo (1 lehké – 10 na maximum)").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 5), spacing: 6) {
                        ForEach(1...10, id: \.self) { value in
                            chip("\(value)", isOn: draft.intensity == value) { draft.intensity = draft.intensity == value ? 0 : value }
                        }
                    }
                }
                FieldBox(label: isPlan ? "Plán" : "Poznámka") {
                    TextField(isPlan ? "Po: kondice 45 min, St: standard…" : "Co jste trénovali, jak to šlo…", text: $draft.note, axis: .vertical)
                        .lineLimit(isPlan ? 5...14 : 2...8)
                        .padding(.vertical, 12)
                }
            }
            .card()
        }
    }

    private func chip(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .foregroundStyle(isOn ? Color.white : Theme.ink)
                .frame(maxWidth: .infinity, minHeight: 38)
                .background(Capsule().fill(isOn ? AnyShapeStyle(Theme.gradient) : AnyShapeStyle(Theme.subtle)))
                .overlay(Capsule().stroke(isOn ? Color.clear : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

private struct DiaryTrainersView: View {
    let options: [DiaryPerson]
    @State var chosen: Set<String>
    let onSave: (Set<String>) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var isSaving = false

    var body: some View {
        BrandSheet(
            title: "Kdo uvidí deník",
            primaryTitle: "Uložit",
            isWorking: isSaving,
            onPrimary: {
                Task {
                    isSaving = true
                    if await onSave(chosen) { dismiss() }
                    isSaving = false
                }
            }
        ) {
            VStack(alignment: .leading, spacing: 10) {
                FieldNote(text: "Vybraní trenéři uvidí váš deník a můžou do něj psát, třeba tréninkový plán.")
                if options.isEmpty { FieldNote(text: "Zatím tu není žádný trenér s účtem.") }
                ForEach(options, id: \.username) { option in
                    let key = option.username.lowercased()
                    ChoiceChip(title: option.name, isOn: chosen.contains(key)) {
                        if chosen.contains(key) { chosen.remove(key) } else { chosen.insert(key) }
                    }
                }
            }
            .card()
        }
    }
}

// Info → Žáci: the couples who let the trainer see their diary.
struct StudentsSection: View {
    private struct Student: Decodable, Identifiable {
        let key: String
        let last: String?
        let name: String
        let stats: DiaryStats

        var id: String { key }
    }

    private struct Students: Decodable { let students: [Student] }

    @State private var students: [Student]?

    var body: some View {
        VStack(spacing: 10) {
            SectionTitle(text: "Žáci", systemImage: "person.2")
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 4)
            if let students, students.isEmpty {
                FieldNote(text: "Zatím ti žádný pár nezpřístupnil svůj tréninkový deník. Pár to udělá v Deníku → Trenéři.")
            }
            ForEach(students ?? []) { student in
                NavigationLink {
                    DiaryScreen(coupleKey: student.key).toolbar(.visible, for: .navigationBar)
                } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(student.name).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                            Text(
                                ["4 týdny: \(student.stats.units)× · \(DiaryText.hours(student.stats.minutes))", student.stats.share, student.last.map { "naposledy \(Dates.shortDay($0))" }]
                                    .compactMap { $0 }
                                    .joined(separator: " · ")
                            )
                            .font(.footnote)
                            .foregroundStyle(Theme.inkMuted)
                        }
                        .multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
                    }
                    .card(padding: 14)
                }
                .buttonStyle(.plain)
            }
        }
        .task {
            if Demo.isOn {
                students = [Student(key: "demo", last: Dates.todayKey(), name: "Tereza Nováková a Martin Dvořák", stats: Demo.diary.stats)]
                return
            }
            students = (try? await API.get("/api/denik/zaci", as: Students.self))?.students ?? students
        }
    }
}

// Info → the own diary.
struct DiaryLinkCard: View {
    var body: some View {
        NavigationLink {
            DiaryScreen(coupleKey: nil).toolbar(.visible, for: .navigationBar)
        } label: {
            HStack(spacing: 14) {
                Image(systemName: "book.closed.fill")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Theme.gradient))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Tréninkový deník").font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text("Tréninky, lekce a zátěž vašeho páru").font(.footnote).foregroundStyle(Theme.inkMuted)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
            }
            .card(padding: 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
