import SwiftUI

// --- The timetable of a camp's lessons, as the web has it ---

struct PlanBreak: Codable, Hashable {
    // Empty: every day, everybody.
    var date: String
    // The days when there are more of them (date is the first one).
    var dates: [String]?
    var from: String
    // Trainers who teach during one for everybody anyway (in the other hall).
    var teaching: [String]?
    var title: String
    var to: String
    var trainerId: String

    // None: every day.
    var chosenDays: [String] {
        get {
            if let dates, !dates.isEmpty { return dates }
            return date.isEmpty ? [] : [date]
        }
        set {
            let sorted = Set(newValue).sorted()
            date = sorted.first ?? ""
            dates = sorted.count > 1 ? sorted : nil
        }
    }
}

// Another hall for a while on one day: the trainers teach there then too.
struct PlanHall: Codable, Hashable {
    var date: String
    var from: String
    var to: String
    var trainerIds: [String]
}

struct PlanSettings: Codable, Hashable {
    var arrivalAfternoon: String
    var arrivalEvening: String
    var breaks: [PlanBreak]
    var extraHalls: [PlanHall]?
    var clubFirst: Bool
    var departureAfternoon: String
    var departureEvening: String
    var departureMorning: String
    var inPairs: Bool
    var lessonMinutes: Int
    var maxInRow: Int
    var maxPerDay: Int
    // Per day: "9:00–18:00".
    var windows: [String: String]
}

struct PlanLesson: Codable, Hashable {
    var date: String
    var end: String
    var isLocked: Bool
    var registrationId: Int
    var start: String
    var trainerId: String

    var key: String { "\(trainerId)|\(date)|\(start)" }
}

struct PlanBlock: Codable, Hashable {
    var date: String
    var start: String
    var trainerId: String

    var key: String { "\(trainerId)|\(date)|\(start)" }
}

// Lessons marked as not fitting in: the person does not get them.
struct PlanDecline: Codable, Hashable {
    var count: Int
    var registrationId: Int
    var trainerId: String
}

struct CampPlan: Codable, Hashable {
    var blocked: [PlanBlock]
    var declined: [PlanDecline]?
    var isPublished: Bool
    var lessons: [PlanLesson]
    var settings: PlanSettings

    // What the web takes.
    var json: Any {
        (try? JSONEncoder().encode(self)).flatMap { try? JSONSerialization.jsonObject(with: $0) } ?? NSNull()
    }
}

// What to show of it; the web works it out, so the rules are in one place.
struct CampPlanView: Decodable {
    struct Cell: Decodable {
        let isSlot: Bool
        let issues: [String]
        let pause: String
        let trainerId: String
    }

    struct Row: Decodable, Identifiable {
        let cells: [Cell]
        let end: String
        let start: String

        var id: String { start }
    }

    struct Day: Decodable, Identifiable {
        let date: String
        let least: Int
        let lessons: Int
        let most: Int
        let rows: [Row]

        var id: String { date }
    }

    struct Wish: Decodable {
        let count: Int
        let trainerId: String
    }

    struct Person: Decodable, Identifiable {
        let id: Int
        let name: String
        let wishes: [Wish]
        // Both of a couple with the first names; older servers do not send it.
        var fullName: String?
    }

    struct Trainer: Decodable, Identifiable {
        let id: String
        let name: String
    }

    struct Unplaced: Decodable {
        let count: Int
        let name: String
        let reason: String
        let trainer: String
        // Older servers do not send them.
        let registrationId: Int?
        let trainerId: String?
    }

    struct Declined: Decodable {
        let count: Int
        let name: String
        let registrationId: Int
        let trainer: String
        let trainerId: String
    }

    let days: [Day]
    let outside: Int
    let people: [Person]
    let problems: Int
    let trainers: [Trainer]
    let unplaced: [Unplaced]
    let declined: [Declined]?
    let wanted: Int
}

private struct TrainerAccount: Decodable, Hashable {
    let name: String
    let trainer: String
}

private struct AccountSaved: Decodable {
    let accounts: [String: String]?
    let message: String?
}

private struct PlanAnswer: Decodable {
    // Whose account shows which trainer's lessons, and the ones to choose from.
    let accounts: [String: String]?
    let trainerAccounts: [TrainerAccount]?
    let plan: CampPlan
    let sheets: [CampDaySheet]?
    let namelessSheets: [CampDaySheet]?
    // Each trainer's page with their lessons, once the timetable is saved.
    let links: [String: String]?
    let updatedAt: String?
    let view: CampPlanView
}

private struct PlanSaved: Decodable {
    struct Saved: Decodable { let updatedAt: String? }

    let links: [String: String]?
    let message: String?
    let plan: Saved?
}

// Správa → Soustředění → Rozpis lekcí: made from what people asked for, then
// moved by hand where needed.
struct AdminCampPlanView: View {
    let camp: Camp
    @Environment(\.dismiss) private var dismiss
    @State private var plan: CampPlan?
    @State private var view: CampPlanView?
    @State private var updatedAt: String?
    @State private var isDirty = false
    @State private var isWorking = false
    @State private var seed = 0
    @State private var error: String?
    @State private var notice: String?
    @State private var date = ""
    @State private var showsSettings = false
    @State private var showsBlocks = false
    @State private var showsPeople = false
    // The lesson being moved; the next tap says where.
    @State private var moving: PlanLesson?
    @State private var sheets: CampDaySheets?
    @State private var links: [String: String] = [:]
    @State private var accounts: [String: String] = [:]
    // nil: an older web.
    @State private var trainerAccounts: [TrainerAccount]?
    @State private var query = ""
    @State private var isLeaving = false
    // The last question asked; older answers are dropped.
    @State private var asked = 0

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if let notice { NoticeBanner(text: notice) }
                if let error { ErrorBanner(text: error) }
                if let plan, let view {
                    if view.wanted == 0 || view.trainers.isEmpty {
                        EmptyCard(
                            icon: "calendar",
                            title: "Není z čeho skládat",
                            text: view.trainers.isEmpty ? "Soustředění nemá žádné trenéry." : "Zatím si nikdo neobjednal lekci."
                        )
                    } else {
                        overview(plan, view)
                        Button { showsBlocks = true } label: {
                            Label("Přidat seminář, pohybovku nebo blok", systemImage: "plus")
                        }
                        .buttonStyle(SecondaryButtonStyle())
                        Button("Časy lekcí a pravidla") { showsSettings = true }
                            .buttonStyle(SecondaryButtonStyle())
                        if !plan.lessons.isEmpty {
                            Button { Task { await makeSheets() } } label: { Label("Rozpis dne k tisku", systemImage: "printer") }
                                .buttonStyle(SecondaryButtonStyle())
                                .disabled(isWorking)
                            search(plan, view)
                        }
                        timetable(plan, view)
                        if !plan.lessons.isEmpty {
                            linksCard(view)
                            CampGuestsCard(campId: camp.id, updatedAt: updatedAt)
                            peopleCard(plan, view)
                        }
                    }
                } else if error == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                }
            }
            .padding(16)
        }
        .safeAreaInset(edge: .bottom) {
            if let moving { movingBar(moving) }
        }
        .pageBackground()
        .navigationTitle("Rozpis lekcí")
        .navigationBarTitleDisplayMode(.inline)
        // Unsaved changes are not lost by going back.
        .navigationBarBackButtonHidden(isDirty)
        .toolbar {
            if isDirty {
                ToolbarItem(placement: .topBarLeading) {
                    Button { isLeaving = true } label: { Image(systemName: "chevron.left") }
                        .accessibilityLabel("Zpět")
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("Uložit") { Task { await save() } }.disabled(isWorking)
                }
            }
        }
        .alert("Rozpis není uložený", isPresented: $isLeaving) {
            Button("Uložit") {
                Task {
                    if await save() { dismiss() }
                }
            }
            Button("Zahodit změny", role: .destructive) { dismiss() }
            Button("Zůstat", role: .cancel) {}
        }
        .sheet(isPresented: $showsSettings) {
            if let plan, let view {
                CampPlanSettingsView(
                    settings: plan.settings,
                    days: view.days,
                    trainers: view.trainers,
                    suggest: { settings in
                        var changed = plan
                        changed.settings = settings
                        return try await ask(changed, ["suggest": true]).plan.settings
                    },
                    onDone: { settings in change { $0.settings = settings } }
                )
            }
        }
        .sheet(isPresented: $showsBlocks) {
            if let plan, let view {
                CampPlanBlocksView(
                    settings: plan.settings,
                    days: view.days,
                    trainers: view.trainers,
                    date: shownDate(view.days.filter { !$0.rows.isEmpty }),
                    hasLessons: !plan.lessons.isEmpty,
                    onDone: { settings in change { $0.settings = settings } }
                )
            }
        }
        .sheet(item: $sheets) { sheets in
            CampPlanSheetView(sheets: sheets)
        }
        .task { if plan == nil { await load() } }
    }

    // --- Search ---

    // Whose lessons are when: by the trainer or by the dancer.
    private func search(_ plan: CampPlan, _ view: CampPlanView) -> some View {
        let words = Self.fold(query).split(separator: " ")
        let trainers = words.isEmpty ? [] : view.trainers.filter { Self.isMatch(words, $0.name) }
        let people = words.isEmpty ? [] : view.people.filter { Self.isMatch(words, "\($0.name) \($0.fullName ?? "")") }

        return VStack(alignment: .leading, spacing: 10) {
            FieldBox(label: "Hledat lekce") {
                HStack(spacing: 10) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Theme.inkSoft)
                    TextField("Trenér nebo tanečník", text: $query)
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
            if !words.isEmpty && trainers.isEmpty && people.isEmpty {
                FieldNote(text: "Nikoho takového v rozpisu není.")
            }
            ForEach(trainers) { trainer in
                let lessons = plan.lessons.filter { $0.trainerId == trainer.id }
                found(trainer.name, "trenér · lekcí: \(lessons.count)", lessons) { lesson in
                    view.people.first { $0.id == lesson.registrationId }?.name ?? "zrušená přihláška"
                }
            }
            ForEach(people) { person in
                let lessons = plan.lessons.filter { $0.registrationId == person.id }
                found(person.name, "\(lessons.count) z \(person.wishes.reduce(0) { $0 + $1.count }) lekcí", lessons) { lesson in
                    trainerName(lesson.trainerId)
                }
            }
        }
        .card()
    }

    private func found(
        _ name: String, _ note: String, _ lessons: [PlanLesson], who: @escaping (PlanLesson) -> String
    ) -> some View {
        let sorted = lessons.sorted { ($0.date, $0.start) < ($1.date, $1.start) }

        return VStack(alignment: .leading, spacing: 3) {
            Divider()
            Text(name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
            Text(note).font(.caption).foregroundStyle(Theme.inkMuted)
            ForEach(sorted, id: \.self) { lesson in
                Text("\(Dates.shortDay(lesson.date)) \(lesson.start)–\(lesson.end) · \(who(lesson))")
                    .font(.footnote)
                    .foregroundStyle(Theme.ink)
            }
        }
    }

    private static func fold(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Dates.czech)
    }

    private static func isMatch(_ words: [Substring], _ name: String) -> Bool {
        let all = fold(name)
        return words.allSatisfy { all.contains($0) }
    }

    // --- Cards ---

    private func overview(_ plan: CampPlan, _ view: CampPlanView) -> some View {
        let missing = view.unplaced.reduce(0) { $0 + $1.count }
        let declined = view.declined ?? []
        let wanted = view.wanted - declined.reduce(0) { $0 + $1.count }
        let isFine = missing + view.problems == 0

        return VStack(alignment: .leading, spacing: 12) {
            if plan.lessons.isEmpty {
                CardHead(title: "Rozpis zatím není", note: "\(view.wanted) lekcí")
                FieldNote(text: "Nastav časy, kdy se učí, semináře a oběd. Pak se rozpis sestaví podle příjezdů a přání lidí.")
            } else {
                Label(
                    "V rozpisu je \(wanted - missing) z \(wanted) lekcí"
                        + (view.problems > 0 ? ", \(view.problems) má problém (červeně)." : ", nic se nekříží."),
                    systemImage: isFine ? "checkmark.circle.fill" : "exclamationmark.triangle.fill"
                )
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(isFine ? Theme.free.ink : Theme.cleanup.ink)
                ForEach(Array(view.unplaced.enumerated()), id: \.offset) { _, item in
                    HStack(alignment: .center, spacing: 8) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text("Nevešlo se: \(item.name) · \(item.trainer) · \(item.count)×")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(Theme.ink)
                            Text(item.reason).font(.caption).foregroundStyle(Theme.inkMuted)
                        }
                        Spacer(minLength: 4)
                        if let registrationId = item.registrationId, let trainerId = item.trainerId {
                            Button {
                                let already = plan.declined?.filter { $0.registrationId == registrationId && $0.trainerId == trainerId }
                                    .reduce(0) { $0 + $1.count } ?? 0
                                setDeclined(registrationId, trainerId, already + item.count)
                            } label: {
                                Label("Nevejde se", systemImage: "nosign").font(.caption.weight(.semibold))
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }
                    }
                }
                if !declined.isEmpty {
                    Text("Nedostanou, nevešlo se").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                    ForEach(Array(declined.enumerated()), id: \.offset) { _, item in
                        HStack(spacing: 8) {
                            Text("\(item.name) · \(item.trainer) · \(item.count)×")
                                .font(.footnote)
                                .strikethrough()
                                .foregroundStyle(Theme.inkMuted)
                            Spacer(minLength: 4)
                            Button {
                                setDeclined(item.registrationId, item.trainerId, 0)
                            } label: {
                                Label("Vrátit", systemImage: "arrow.uturn.backward").font(.caption.weight(.semibold))
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }
                    }
                }
                if view.outside > 0 {
                    Text("\(view.outside)× lekce mimo nastavené časy. Sestav rozpis znovu, nebo časy vrať.")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.busy.ink)
                }
            }
            Button {
                Task { await make() }
            } label: {
                if isWorking {
                    ProgressView().tint(.white)
                } else {
                    Label(plan.lessons.isEmpty ? "Sestavit rozpis" : "Sestavit znovu", systemImage: "sparkles")
                }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(isWorking)
            if !plan.lessons.isEmpty && missing > 0 {
                Button {
                    Task { await make(fill: true) }
                } label: {
                    Label("Doplnit, co se nevešlo", systemImage: "text.badge.plus")
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(isWorking)
                FieldNote(text: "Dá chybějící lekce do volných časů (i do sálu navíc), ostatní nechá, kde jsou.")
            }
            if !plan.lessons.isEmpty {
                HStack(spacing: 10) {
                    Button("Uložit") { Task { await save() } }
                        .buttonStyle(SecondaryButtonStyle())
                        .disabled(isWorking || !isDirty)
                        .opacity(isDirty ? 1 : 0.5)
                    Button(plan.isPublished ? "Skrýt lidem" : "Zveřejnit") { Task { await save(publish: !plan.isPublished) } }
                        .buttonStyle(SecondaryButtonStyle())
                        .disabled(isWorking)
                }
                FieldNote(text: (isDirty ? "Neuloženo. " : "")
                    + (plan.isPublished ? "Lidé vidí rozpis v Infu, ale jména až od prvního dne soustředění. Do té doby je u lekcí jen Lekce a svoje jméno vidí každý jen u svých." : "Lidé rozpis zatím nevidí."))
            }
        }
        .card()
    }

    @ViewBuilder private func timetable(_ plan: CampPlan, _ view: CampPlanView) -> some View {
        let days = view.days.filter { !$0.rows.isEmpty }

        if !days.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(days) { day in
                        let isOn = day.date == shownDate(days)

                        Button { date = day.date } label: {
                            Text(Dates.shortDay(day.date))
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(isOn ? Color.white : Theme.ink)
                                .padding(.horizontal, 16)
                                .frame(minHeight: 40)
                                .background(Capsule().fill(isOn ? AnyShapeStyle(Theme.gradient) : AnyShapeStyle(Theme.surface)))
                                .overlay(Capsule().stroke(isOn ? Color.clear : Theme.line, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            if let day = days.first(where: { $0.date == shownDate(days) }) {
                ForEach(day.rows) { row in rowCard(plan, view, day, row) }
            }
        }
    }

    private func shownDate(_ days: [CampPlanView.Day]) -> String {
        days.contains { $0.date == date } ? date : (days.first?.date ?? "")
    }

    private func rowCard(_ plan: CampPlan, _ view: CampPlanView, _ day: CampPlanView.Day, _ row: CampPlanView.Row) -> some View {
        // The lunch is one line, not one for every trainer.
        let pauses = row.cells.filter { !$0.isSlot && !$0.pause.isEmpty }
        let isShared = !pauses.isEmpty && pauses.count == row.cells.count && Set(pauses.map(\.pause)).count == 1

        return HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(row.start).font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
                Text(row.end).font(.caption).foregroundStyle(Theme.inkMuted)
            }
            .monospacedDigit()
            .timeColumn(width: 46)
            .padding(.top, 2)
            VStack(alignment: .leading, spacing: 8) {
                if isShared {
                    Text(pauses[0].pause).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                } else {
                    ForEach(row.cells, id: \.trainerId) { cell in
                        if cell.isSlot, let moving, isTarget(moving, plan, day.date, row, cell) {
                            targetSlot(moving, plan, view, day.date, row, cell)
                        } else if cell.isSlot {
                            slot(plan, view, day.date, row, cell)
                        } else if !cell.pause.isEmpty {
                            HStack {
                                Text(trainerName(cell.trainerId)).font(.caption).foregroundStyle(Theme.inkMuted)
                                Spacer()
                                Text(cell.pause).font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                            }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .card(padding: 12)
    }

    private func slot(
        _ plan: CampPlan, _ view: CampPlanView, _ date: String, _ row: CampPlanView.Row, _ cell: CampPlanView.Cell
    ) -> some View {
        let key = "\(cell.trainerId)|\(date)|\(row.start)"
        let lesson = plan.lessons.first { $0.key == key }
        let isBlocked = plan.blocked.contains { $0.key == key }
        let title = lesson.map { item in view.people.first { $0.id == item.registrationId }?.name ?? "zrušená přihláška" }
            ?? (isBlocked ? "neučí" : "volno")
        let style = cell.issues.isEmpty ? Theme.training : Theme.busy

        return VStack(alignment: .leading, spacing: 3) {
            Menu {
                if let lesson {
                    Button("Přesunout nebo prohodit", systemImage: "arrow.left.arrow.right") {
                        withAnimation(.snappy) { moving = lesson }
                    }
                    Button(lesson.isLocked ? "Odemknout" : "Zamknout na místě", systemImage: lesson.isLocked ? "lock.open" : "lock") {
                        change { plan in
                            if let index = plan.lessons.firstIndex(where: { $0.key == key }) { plan.lessons[index].isLocked.toggle() }
                        }
                    }
                }
                if lesson != nil || isBlocked {
                    Button("Volno", systemImage: "xmark") { put(nil, at: key, date, row, cell.trainerId) }
                }
                if !isBlocked {
                    Button("Trenér v tu dobu neučí", systemImage: "nosign") {
                        put(nil, at: key, date, row, cell.trainerId)
                        change { $0.blocked.append(PlanBlock(date: date, start: row.start, trainerId: cell.trainerId)) }
                    }
                }
                Section("Kdo") {
                    ForEach(view.people.filter { person in person.wishes.contains { $0.trainerId == cell.trainerId } }) { person in
                        Button(option(person, cell.trainerId, plan)) { put(person.id, at: key, date, row, cell.trainerId) }
                    }
                }
            } label: {
                HStack(spacing: 8) {
                    Text(trainerName(cell.trainerId))
                        .font(.caption)
                        .foregroundStyle(Theme.inkMuted)
                        .lineLimit(1)
                        .frame(width: 84, alignment: .leading)
                    HStack(spacing: 6) {
                        Text(title)
                            .font(.subheadline.weight(lesson == nil ? .regular : .semibold))
                            .foregroundStyle(lesson == nil ? Theme.inkSoft : style.ink)
                            .lineLimit(1)
                        Spacer(minLength: 0)
                        if lesson?.isLocked == true {
                            Image(systemName: "lock.fill").font(.caption).foregroundStyle(Theme.accent)
                        }
                        Image(systemName: "chevron.up.chevron.down").font(.caption2).foregroundStyle(Theme.inkSoft)
                    }
                    .padding(.horizontal, 10)
                    .frame(minHeight: 38)
                    .background(RoundedRectangle(cornerRadius: 10).fill(lesson == nil ? Theme.subtle : style.background))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(lesson == nil ? Theme.line : style.line, lineWidth: 1))
                }
                .contentShape(Rectangle())
            }
            .accessibilityLabel("\(row.start), \(trainerName(cell.trainerId)): \(title)")
            if !cell.issues.isEmpty {
                Label(cell.issues.joined(separator: ", "), systemImage: "exclamationmark.triangle.fill")
                    .font(.caption)
                    .foregroundStyle(Theme.busy.ink)
            }
        }
    }

    // --- Moving a lesson, or swapping two ---

    // Another time of the same trainer, when the trainer teaches then.
    private func isTarget(
        _ moving: PlanLesson, _ plan: CampPlan, _ date: String, _ row: CampPlanView.Row, _ cell: CampPlanView.Cell
    ) -> Bool {
        let key = "\(cell.trainerId)|\(date)|\(row.start)"
        return cell.trainerId == moving.trainerId && key != moving.key && !plan.blocked.contains { $0.key == key }
    }

    private func targetSlot(
        _ moving: PlanLesson, _ plan: CampPlan, _ view: CampPlanView, _ date: String, _ row: CampPlanView.Row, _ cell: CampPlanView.Cell
    ) -> some View {
        let key = "\(cell.trainerId)|\(date)|\(row.start)"
        let lesson = plan.lessons.first { $0.key == key }
        let name = lesson.map(personName) ?? "volno"

        return Button { move(moving, to: key, date, row) } label: {
            HStack(spacing: 8) {
                Text(trainerName(cell.trainerId))
                    .font(.caption)
                    .foregroundStyle(Theme.inkMuted)
                    .lineLimit(1)
                    .frame(width: 84, alignment: .leading)
                HStack(spacing: 6) {
                    Text(name)
                        .font(.subheadline.weight(lesson == nil ? .regular : .semibold))
                        .foregroundStyle(lesson == nil ? Theme.inkSoft : Theme.training.ink)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    Text(lesson == nil ? "sem" : "prohodit")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.accent)
                }
                .padding(.horizontal, 10)
                .frame(minHeight: 38)
                .background(RoundedRectangle(cornerRadius: 10).fill(lesson == nil ? Theme.subtle : Theme.training.background))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Theme.accent, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3])))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(lesson == nil ? "Přesunout na \(row.start)" : "Prohodit s \(name), \(row.start)")
    }

    private func movingBar(_ lesson: PlanLesson) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("\(personName(lesson)) · \(trainerName(lesson.trainerId))")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text("Klepni, kam lekci přesunout, nebo s kým ji prohodit. Jde to i na jiný den.")
                    .font(.caption)
                    .foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 4)
            Button("Zrušit") { withAnimation(.snappy) { moving = nil } }
                .font(.subheadline.weight(.semibold))
                .tint(Theme.accent)
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Theme.surface))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.line, lineWidth: 1))
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
    }

    private func personName(_ lesson: PlanLesson) -> String {
        view?.people.first { $0.id == lesson.registrationId }?.name ?? "zrušená přihláška"
    }

    // A lesson that is there already goes where the moved one was. Both stay
    // there when the timetable is made again.
    private func move(_ lesson: PlanLesson, to key: String, _ date: String, _ row: CampPlanView.Row) {
        moving = nil
        change { plan in
            guard let from = plan.lessons.firstIndex(where: { $0.key == lesson.key }) else { return }
            if let other = plan.lessons.firstIndex(where: { $0.key == key }) {
                plan.lessons[other].date = lesson.date
                plan.lessons[other].start = lesson.start
                plan.lessons[other].end = lesson.end
                plan.lessons[other].isLocked = true
            }
            plan.lessons[from].date = date
            plan.lessons[from].start = row.start
            plan.lessons[from].end = Dates.time(Dates.minutes(row.start) + plan.settings.lessonMinutes)
            plan.lessons[from].isLocked = true
        }
    }

    private func option(_ person: CampPlanView.Person, _ trainerId: String, _ plan: CampPlan) -> String {
        let placed = plan.lessons.filter { $0.registrationId == person.id && $0.trainerId == trainerId }.count
        let wish = person.wishes.first { $0.trainerId == trainerId }?.count ?? 0
        return "\(person.name) (\(placed) z \(wish))"
    }

    // One trainer's lessons on the web, to send them.
    private func linksCard(_ view: CampPlanView) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Odkaz pro trenéra")
            FieldNote(text: links.isEmpty
                ? "Nejdřív rozpis ulož, pak tu bude odkaz pro každého trenéra."
                : "Jen jeho lekce: koho a kdy učí. Trenérovi s účtem vyber účet, rozpis pak najde v aplikaci v Infu. Externímu trenérovi pošli odkaz: otevře se na webu i v aplikaci, bez přihlášení, a každému, kdo odkaz má. Ukazuje vždy naposled uložený rozpis.")
            ForEach(view.trainers) { trainer in
                if let url = links[trainer.id].flatMap(URL.init(string:)) {
                    Divider()
                    HStack(spacing: 14) {
                        Text(trainer.name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                        Spacer(minLength: 4)
                        Link("Otevřít", destination: url)
                        ShareLink(item: url) { Label("Poslat", systemImage: "square.and.arrow.up") }
                    }
                    .font(.subheadline.weight(.semibold))
                    .tint(Theme.accent)
                    .frame(minHeight: 36)
                    if let trainerAccounts {
                        MenuField(
                            label: "Účet v aplikaci",
                            options: [("", "bez účtu, jen odkaz")] + trainerAccounts.map { ($0.trainer, $0.name) },
                            selection: Binding(
                                get: { accounts[trainer.id] ?? "" },
                                set: { username in Task { await setAccount(trainer.id, username) } }
                            )
                        )
                    }
                }
            }
        }
        .card()
    }

    // Saved right away, without the timetable.
    private func setAccount(_ trainerId: String, _ username: String) async {
        do {
            let saved = try await API.send(
                "PUT",
                "\(path)/trener",
                body: ["trainerId": trainerId, "username": username],
                as: AccountSaved.self
            )
            accounts = saved.accounts ?? [:]
            notice = saved.message
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func peopleCard(_ plan: CampPlan, _ view: CampPlanView) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { withAnimation(.snappy) { showsPeople.toggle() } } label: {
                HStack {
                    Text("Po lidech").font(.headline).foregroundStyle(Theme.ink)
                    Spacer()
                    Image(systemName: "chevron.down")
                        .font(.footnote.weight(.bold))
                        .foregroundStyle(Theme.inkSoft)
                        .rotationEffect(.degrees(showsPeople ? 180 : 0))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if showsPeople {
                ForEach(view.people) { person in
                    Divider()
                    VStack(alignment: .leading, spacing: 3) {
                        Text(person.name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                        let lessons = plan.lessons
                            .filter { $0.registrationId == person.id }
                            .sorted { ($0.date, $0.start) < ($1.date, $1.start) }
                        if lessons.isEmpty { Text("bez lekce").font(.footnote).foregroundStyle(Theme.inkSoft) }
                        ForEach(lessons, id: \.self) { lesson in
                            Text("\(Dates.shortDay(lesson.date)) \(lesson.start) · \(trainerName(lesson.trainerId))")
                                .font(.footnote)
                                .foregroundStyle(Theme.inkMuted)
                        }
                    }
                }
            }
        }
        .card()
    }

    private func trainerName(_ id: String) -> String {
        view?.trainers.first { $0.id == id }?.name ?? ""
    }

    // --- Changes ---

    private func put(_ person: Int?, at key: String, _ date: String, _ row: CampPlanView.Row, _ trainerId: String) {
        change { plan in
            plan.blocked.removeAll { $0.key == key }
            plan.lessons.removeAll { $0.key == key }
            if let person {
                // What was put there by hand stays there.
                plan.lessons.append(PlanLesson(
                    date: date,
                    end: Dates.time(Dates.minutes(row.start) + plan.settings.lessonMinutes),
                    isLocked: true,
                    registrationId: person,
                    start: row.start,
                    trainerId: trainerId
                ))
            }
        }
    }

    // Marks `count` of a person's lessons with the trainer as not fitting in
    // (0: they fit again).
    private func setDeclined(_ registrationId: Int, _ trainerId: String, _ count: Int) {
        change { plan in
            var declined = (plan.declined ?? []).filter { !($0.registrationId == registrationId && $0.trainerId == trainerId) }
            if count > 0 {
                declined.append(PlanDecline(count: count, registrationId: registrationId, trainerId: trainerId))
            }
            plan.declined = declined
        }
    }

    private func change(_ edit: (inout CampPlan) -> Void) {
        guard var changed = plan else { return }
        edit(&changed)
        plan = changed
        isDirty = true
        notice = nil
        Task { await check(changed) }
    }

    // What the change does to the rules.
    private func check(_ changed: CampPlan) async {
        asked += 1
        let number = asked

        do {
            let answer = try await ask(changed)
            guard number == asked else { return }
            view = answer.view
            links = answer.links ?? links
            error = nil
        } catch {
            guard number == asked else { return }
            self.error = error.localizedDescription
        }
    }

    // fill: only the missing lessons, the others stay where they are.
    private func make(fill: Bool = false) async {
        guard let current = plan else { return }
        moving = nil
        isWorking = true
        defer { isWorking = false }
        seed += 1
        asked += 1

        do {
            let answer = try await ask(current, ["seed": seed, "fill": fill])
            withAnimation { plan = answer.plan }
            view = answer.view
            isDirty = true
            error = nil
            let added = answer.plan.lessons.count - current.lessons.count
            notice = !fill ? nil : added > 0
                ? "Doplněno \(added)× lekce, ostatní zůstaly na místě. Nezapomeň uložit."
                : "Do volných časů se nic dalšího nevešlo. Přidej sál navíc, nebo časy lekcí."
        } catch {
            self.error = error.localizedDescription
        }
    }

    // The days as pages to print, also of changes not saved yet.
    private func makeSheets() async {
        guard let current = plan else { return }
        isWorking = true
        defer { isWorking = false }

        do {
            let answer = try await ask(current, ["sheets": true, "nameless": true])
            guard let made = answer.sheets, !made.isEmpty else {
                error = "Rozpis k tisku se nepodařilo vytvořit. Web je možná potřeba nejdřív aktualizovat."
                return
            }
            sheets = CampDaySheets(sheets: made, nameless: answer.namelessSheets ?? [], title: camp.title)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func load() async {
        if Demo.isOn {
            plan = Demo.campPlan
            view = Demo.campPlanView
            showsSettings = Demo.part == "settings"
            return
        }

        do {
            let answer = try await ask(nil)
            plan = answer.plan
            view = answer.view
            updatedAt = answer.updatedAt
            links = answer.links ?? [:]
            accounts = answer.accounts ?? [:]
            trainerAccounts = answer.trainerAccounts
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private var path: String { "/api/soustredeni/\(API.segment(camp.id))/rozpis" }

    private func ask(_ plan: CampPlan?, _ more: [String: Any] = [:]) async throws -> PlanAnswer {
        var body = more
        if let plan { body["plan"] = plan.json }
        return try await API.send("POST", "\(path)/nahled", body: body, as: PlanAnswer.self)
    }

    @discardableResult
    private func save(publish: Bool? = nil) async -> Bool {
        guard var saved = plan else { return false }
        if let publish { saved.isPublished = publish }
        isWorking = true
        defer { isWorking = false }

        do {
            let answer = try await API.send(
                "PUT",
                path,
                body: ["plan": saved.json, "updatedAt": updatedAt ?? NSNull()],
                as: PlanSaved.self
            )
            plan = saved
            updatedAt = answer.plan?.updatedAt
            isDirty = false
            links = answer.links ?? links
            notice = answer.message
            error = nil
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }
}

// --- The times and the rules ---

private struct CampPlanSettingsView: View {
    let days: [CampPlanView.Day]
    let trainers: [CampPlanView.Trainer]
    let suggest: (PlanSettings) async throws -> PlanSettings
    let onDone: (PlanSettings) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var settings: PlanSettings
    @State private var isWorking = false
    @State private var error: String?

    init(
        settings: PlanSettings,
        days: [CampPlanView.Day],
        trainers: [CampPlanView.Trainer],
        suggest: @escaping (PlanSettings) async throws -> PlanSettings,
        onDone: @escaping (PlanSettings) -> Void
    ) {
        self.days = days
        self.trainers = trainers
        self.suggest = suggest
        self.onDone = onDone
        _settings = State(initialValue: settings)
    }

    var body: some View {
        BrandSheet(
            title: "Časy lekcí a pravidla",
            primaryTitle: "Hotovo",
            isWorking: isWorking,
            onPrimary: {
                onDone(settings)
                dismiss()
            }
        ) {
            if let error { ErrorBanner(text: error) }
            VStack(alignment: .leading, spacing: 12) {
                CardHead(title: "Kdy se učí")
                ForEach(days) { day in
                    FieldBox(label: Dates.shortDay(day.date)) {
                        TextField("9:00–18:00", text: Binding(
                            get: { settings.windows[day.date] ?? "" },
                            set: { settings.windows[day.date] = $0 }
                        ))
                        .keyboardType(.numbersAndPunctuation)
                        .autocorrectionDisabled()
                    }
                }
                FieldNote(text: "Lekce se rozdělí kolem oběda, seminářů a dalších bloků.")
                Button("Navrhnout časy znovu") { Task { await suggestAgain() } }
                    .buttonStyle(SecondaryButtonStyle())
                    .disabled(isWorking)
            }
            .card()

            VStack(alignment: .leading, spacing: 12) {
                CardHead(title: "Sál navíc")
                FieldNote(text: "Když je jiný sál volný jen v nějaký den a čas, vyber trenéry, kteří v něm budou učit. Platí i přes oběd a semináře. Lekce, které se nevešly, tam dáš tlačítkem Doplnit, co se nevešlo.")
                ForEach((settings.extraHalls ?? []).indices, id: \.self) { index in hallCard(index) }
                Button {
                    settings.extraHalls = (settings.extraHalls ?? []) + [PlanHall(date: days.first?.date ?? "", from: "18:00", to: "20:00", trainerIds: [])]
                } label: {
                    Label("Sál navíc", systemImage: "plus")
                }
                .buttonStyle(SecondaryButtonStyle())
            }
            .card()

            VStack(alignment: .leading, spacing: 12) {
                CardHead(title: "Pravidla")
                Group {
                    Stepper("Délka lekce: \(settings.lessonMinutes) min", value: $settings.lessonMinutes, in: 15...180, step: 5)
                    Stepper("Nejvýš za sebou: \(settings.maxInRow)", value: $settings.maxInRow, in: 1...10)
                    Stepper(
                        "Nejvýš za den: \(settings.maxPerDay == 0 ? "bez limitu" : String(settings.maxPerDay))",
                        value: $settings.maxPerDay,
                        in: 0...20
                    )
                }
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
                ToggleCard(
                    title: "Dvě lekce radši za sebou",
                    detail: "U stejného trenéra, v limitu „Nejvýš za sebou“.",
                    isOn: $settings.inPairs
                )
                ToggleCard(
                    title: "Přednost členům TK Koškovi",
                    detail: "Když lekce nevyjdou na všechny.",
                    isOn: $settings.clubFirst
                )
            }
            .card()

            VStack(alignment: .leading, spacing: 12) {
                CardHead(title: "Kdo přijede později nebo odjede dřív")
                HStack(spacing: 10) {
                    TimeField(label: "Odpoledne od", selection: $settings.arrivalAfternoon, options: times(settings.arrivalAfternoon))
                    TimeField(label: "Večer od", selection: $settings.arrivalEvening, options: times(settings.arrivalEvening))
                }
                HStack(spacing: 10) {
                    TimeField(label: "Odjezd dopol.", selection: $settings.departureMorning, options: times(settings.departureMorning))
                    TimeField(label: "Odjezd odpol.", selection: $settings.departureAfternoon, options: times(settings.departureAfternoon))
                }
                TimeField(label: "Odjezd večer", selection: $settings.departureEvening, options: times(settings.departureEvening))
            }
            .card()
        }
    }

    private func hallCard(_ index: Int) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .bottom, spacing: 8) {
                MenuField(label: "Den", options: days.map { ($0.date, Dates.shortDay($0.date)) }, selection: hall(index, \.date))
                Button { settings.extraHalls?.remove(at: index) } label: {
                    Image(systemName: "trash").foregroundStyle(Theme.inkMuted).frame(width: 36, height: 48)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Odebrat sál navíc")
            }
            HStack(spacing: 10) {
                TimeField(label: "Od", selection: hall(index, \.from), options: times(hall(index, \.from).wrappedValue))
                TimeField(label: "Do", selection: hall(index, \.to), options: times(hall(index, \.to).wrappedValue))
            }
            Text("Učí").font(.caption).foregroundStyle(Theme.inkMuted)
            ForEach(trainers, id: \.id) { trainer in
                Toggle(trainer.name, isOn: hallTrainer(index, trainer.id))
                    .font(.subheadline)
                    .tint(Theme.accent)
            }
        }
        .padding(12)
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }

    // The end always after the start.
    private func hall(_ index: Int, _ key: WritableKeyPath<PlanHall, String>) -> Binding<String> {
        Binding(
            get: { (settings.extraHalls ?? []).indices.contains(index) ? settings.extraHalls![index][keyPath: key] : "" },
            set: { value in
                guard var halls = settings.extraHalls, halls.indices.contains(index) else { return }
                halls[index][keyPath: key] = value
                let item = halls[index]
                if item.from >= item.to {
                    if key == \PlanHall.to {
                        halls[index].from = Dates.time(max(Dates.minutes(item.to) - 60, 0))
                    } else if key == \PlanHall.from {
                        halls[index].to = Dates.time(min(Dates.minutes(item.from) + 60, 24 * 60 - 1))
                    }
                }
                settings.extraHalls = halls
            }
        )
    }

    private func hallTrainer(_ index: Int, _ trainerId: String) -> Binding<Bool> {
        Binding(
            get: { (settings.extraHalls ?? []).indices.contains(index) && settings.extraHalls![index].trainerIds.contains(trainerId) },
            set: { isOn in
                guard var halls = settings.extraHalls, halls.indices.contains(index) else { return }
                let others = halls[index].trainerIds.filter { $0 != trainerId }
                halls[index].trainerIds = isOn ? others + [trainerId] : others
                settings.extraHalls = halls
            }
        )
    }

    private func times(_ selected: String) -> [String] {
        quarterHours.contains(selected) ? quarterHours : (quarterHours + [selected]).sorted()
    }

    private func suggestAgain() async {
        isWorking = true
        defer { isWorking = false }

        do {
            settings = try await suggest(settings)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// --- The blocks: seminars, a movement class, the lunch or one's own ---

private struct CampPlanBlocksView: View {
    let days: [CampPlanView.Day]
    let trainers: [CampPlanView.Trainer]
    // The day shown in the timetable: a new block is on it.
    let date: String
    let hasLessons: Bool
    let onDone: (PlanSettings) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var settings: PlanSettings

    init(
        settings: PlanSettings,
        days: [CampPlanView.Day],
        trainers: [CampPlanView.Trainer],
        date: String,
        hasLessons: Bool,
        onDone: @escaping (PlanSettings) -> Void
    ) {
        self.days = days
        self.trainers = trainers
        self.date = date
        self.hasLessons = hasLessons
        self.onDone = onDone
        _settings = State(initialValue: settings)
    }

    var body: some View {
        BrandSheet(
            title: "Bloky v rozpisu",
            primaryTitle: "Hotovo",
            onPrimary: {
                onDone(settings)
                dismiss()
            }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                CardHead(title: "Přidat do rozpisu")
                HStack(spacing: 10) {
                    addButton("Seminář") { add("Seminář", start, start + 60, trainers.first?.id ?? "") }
                    addButton("Pohybovka") { add("Pohybovka", max(start - 45, 0), max(start, 45), "") }
                }
                HStack(spacing: 10) {
                    addButton("Vlastní blok") { add("", start, start + 60, "") }
                    addButton("Pauza") {
                        settings.breaks.insert(PlanBreak(date: "", from: "12:00", title: "Oběd", to: "13:30", trainerId: ""), at: 0)
                    }
                }
                FieldNote(text: "Lekce se rozdělí kolem bloků."
                    + (hasLessons ? " Po přidání nebo změně bloku klepni v rozpisu na Sestavit znovu." : ""))
            }
            .card()

            if !settings.breaks.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    CardHead(title: "Bloky", note: "\(settings.breaks.count)")
                    FieldNote(text: "Když má blok jeden trenér, ostatní dál učí. Když na něm mají být všichni, zvol „všichni“.")
                    ForEach(settings.breaks.indices, id: \.self) { index in breakCard(index) }
                }
                .card()
            }
        }
    }

    // When the lessons of the shown day start.
    private var start: Int {
        let row = days.first { $0.date == date }?.rows.first { row in row.cells.contains { $0.isSlot } }
        return min(row.map { Dates.minutes($0.start) } ?? 9 * 60, 22 * 60)
    }

    private func addButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Label(title, systemImage: "plus") }
            .buttonStyle(SecondaryButtonStyle())
    }

    // The new one is on top, right under the buttons.
    private func add(_ title: String, _ from: Int, _ to: Int, _ trainerId: String) {
        settings.breaks.insert(
            PlanBreak(
                date: date.isEmpty ? (days.first?.date ?? "") : date,
                from: Dates.time(from),
                title: title,
                to: Dates.time(to),
                trainerId: trainerId
            ),
            at: 0
        )
    }

    private func breakCard(_ index: Int) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .bottom, spacing: 8) {
                FieldBox(label: "Název") { TextField("Třeba Focení", text: pause(index, \.title)) }
                Button { settings.breaks.remove(at: index) } label: {
                    Image(systemName: "trash").foregroundStyle(Theme.inkMuted).frame(width: 36, height: 48)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Odebrat")
            }
            Text("Dny (můžeš vybrat víc)").font(.caption).foregroundStyle(Theme.inkMuted)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) {
                dayButton("každý den", isOn: chosenDays(index).isEmpty) { setDays(index, []) }
                ForEach(days) { day in
                    dayButton(Dates.shortDay(day.date), isOn: chosenDays(index).contains(day.date)) { toggleDay(index, day.date) }
                }
            }
            MenuField(label: "Kdo", options: [("", "všichni")] + trainers.map { ($0.id, $0.name) }, selection: pause(index, \.trainerId))
            HStack(spacing: 10) {
                TimeField(label: "Od", selection: pause(index, \.from), options: times(pause(index, \.from).wrappedValue))
                TimeField(label: "Do", selection: pause(index, \.to), options: times(pause(index, \.to).wrappedValue))
            }
            if settings.breaks.indices.contains(index), settings.breaks[index].trainerId.isEmpty, trainers.count > 1 {
                Text("Během něj ve druhém sále učí").font(.caption).foregroundStyle(Theme.inkMuted)
                ForEach(trainers, id: \.id) { trainer in
                    Toggle(trainer.name, isOn: teaching(index, trainer.id))
                        .font(.subheadline)
                        .tint(Theme.accent)
                }
            }
        }
        .padding(12)
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }

    private func dayButton(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.footnote.weight(.semibold))
                .lineLimit(1)
                .foregroundStyle(isOn ? Color.white : Theme.ink)
                .frame(maxWidth: .infinity, minHeight: 36)
                .background(Capsule().fill(isOn ? Theme.accent : Theme.surface))
                .overlay(Capsule().stroke(isOn ? Color.clear : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private func chosenDays(_ index: Int) -> [String] {
        settings.breaks.indices.contains(index) ? settings.breaks[index].chosenDays : []
    }

    private func setDays(_ index: Int, _ dates: [String]) {
        guard settings.breaks.indices.contains(index) else { return }
        settings.breaks[index].chosenDays = dates
    }

    // Another day, or without it; the last one stays.
    private func toggleDay(_ index: Int, _ date: String) {
        let chosen = chosenDays(index)
        let next = chosen.contains(date) ? chosen.filter { $0 != date } : chosen + [date]
        if !next.isEmpty { setDays(index, next) }
    }

    // The end always after the start.
    private func pause(_ index: Int, _ key: WritableKeyPath<PlanBreak, String>) -> Binding<String> {
        Binding(
            get: { settings.breaks.indices.contains(index) ? settings.breaks[index][keyPath: key] : "" },
            set: { value in
                guard settings.breaks.indices.contains(index) else { return }
                settings.breaks[index][keyPath: key] = value
                let item = settings.breaks[index]
                guard item.from >= item.to else { return }
                if key == \PlanBreak.to {
                    settings.breaks[index].from = Dates.time(max(Dates.minutes(item.to) - 60, 0))
                } else {
                    settings.breaks[index].to = Dates.time(min(Dates.minutes(item.from) + 60, 24 * 60 - 1))
                }
            }
        )
    }

    private func teaching(_ index: Int, _ trainerId: String) -> Binding<Bool> {
        Binding(
            get: { settings.breaks.indices.contains(index) && (settings.breaks[index].teaching ?? []).contains(trainerId) },
            set: { isOn in
                guard settings.breaks.indices.contains(index) else { return }
                let others = (settings.breaks[index].teaching ?? []).filter { $0 != trainerId }
                let next = isOn ? others + [trainerId] : others
                settings.breaks[index].teaching = next.isEmpty ? nil : next
            }
        )
    }

    private func times(_ selected: String) -> [String] {
        quarterHours.contains(selected) ? quarterHours : (quarterHours + [selected]).sorted()
    }
}
