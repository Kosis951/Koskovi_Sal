import Foundation
import Observation
import SwiftUI

// What is the person's own in the hall's calendar: lessons, camps,
// competitions and the events they added (GET /api/kalendar).
struct PersonalItem: Decodable, Identifiable, Hashable {
    let id: String
    // "lesson", "camp", "competition" or "event".
    let kind: String
    let title: String
    let place: String
    let dateFrom: String
    let dateTo: String
    // Missing for whole days.
    let start: String?
    let end: String?
    // Added by people: can be taken out again.
    let eventId: Int?
    let link: String?
    let people: [String]

    var icon: String {
        switch kind {
        case "lesson": return "figure.dance"
        case "camp": return "tent.fill"
        case "competition": return "trophy.fill"
        default: return "star.fill"
        }
    }

    var time: String {
        if let start, let end { return "\(start)–\(end)" }
        return dateFrom == dateTo ? "celý den" : "\(Dates.shortDay(dateFrom)) – \(Dates.shortDay(dateTo))"
    }
}

// An event from outside the hall, there once for all who go.
struct SharedCalendarEvent: Decodable, Identifiable, Hashable {
    let id: Int
    let title: String
    let place: String
    let dateFrom: String
    let dateTo: String
    let start: String?
    let mine: Bool
    let people: [String]

    var detail: String {
        let days = dateFrom == dateTo ? Dates.shortDay(dateFrom) : "\(Dates.shortDay(dateFrom)) – \(Dates.shortDay(dateTo))"
        return [days, start ?? "", place].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

// Who comes to one training; the names only for trainers and managers.
struct TrainingAttendance: Decodable, Hashable {
    struct Names: Decodable, Hashable {
        let coming: [String]
        let notComing: [String]
    }

    let coming: Int
    let notComing: Int
    let mine: Bool?
    let names: Names?
}

@MainActor
@Observable
final class PersonalCalendarModel {
    static let shared = PersonalCalendarModel()

    private struct Personal: Decodable {
        let canAdd: Bool
        let items: [PersonalItem]
        let url: String
    }

    private struct Attendance: Decodable {
        let canAnswer: Bool
        let items: [String: TrainingAttendance]
        let message: String?
    }

    private struct Events: Decodable {
        let events: [SharedCalendarEvent]
        let message: String?
    }

    private(set) var items: [PersonalItem] = []
    // nil: nobody signed in, or an older web.
    private(set) var url: URL?
    private(set) var canAdd = false
    private(set) var attendance: [String: TrainingAttendance] = [:]
    private(set) var canAnswer = false
    private(set) var events: [SharedCalendarEvent] = []

    func load(isSignedIn: Bool) async {
        if Demo.isOn, isSignedIn, !TourModel.shared.isActive {
            items = Demo.personalItems
            url = URL(string: "https://sal.tkkoskovi.cz/api/kalendar/ukazka.ics")
            canAdd = true
            attendance = Demo.attendance
            canAnswer = true
            events = Demo.sharedEvents
            return
        }
        guard isSignedIn, !Demo.isOn, !TourModel.shared.isActive else {
            items = []
            url = nil
            canAdd = false
            attendance = [:]
            canAnswer = false
            events = []
            return
        }

        if let personal = try? await API.get("/api/kalendar", as: Personal.self) {
            items = personal.items
            canAdd = personal.canAdd
            url = URL(string: personal.url)
        }
        if let loaded = try? await API.get("/api/dochazka", as: Attendance.self) {
            attendance = loaded.items
            canAnswer = loaded.canAnswer
        }
    }

    func items(on day: String) -> [PersonalItem] {
        items.filter { $0.dateFrom <= day && day <= $0.dateTo }
    }

    // nil takes the answer back.
    func answer(_ bookingId: String, coming: Bool?) async throws {
        let loaded = try await API.send(
            "POST",
            "/api/dochazka",
            body: ["bookingId": bookingId, "coming": coming.map { $0 as Any } ?? NSNull()],
            as: Attendance.self
        )
        attendance = loaded.items
        canAnswer = loaded.canAnswer
    }

    func loadEvents() async {
        if Demo.isOn { return }
        events = (try? await API.get("/api/kalendar/akce", as: Events.self))?.events ?? []
    }

    // "POST" adds an event or goes to one, "DELETE" takes it out.
    @discardableResult
    func change(_ method: String, _ body: [String: Any]) async throws -> String {
        let answer = try await API.send(method, "/api/kalendar/akce", body: body, as: Events.self)
        events = answer.events
        await load(isSignedIn: true)
        return answer.message ?? "Uloženo."
    }
}

// Under the calendar: the person's own things on the selected day. Nobody
// else sees them here.
struct PersonalDayCard: View {
    let day: String
    let onNotice: (String) -> Void
    @State private var isAdding = false
    @State private var showsPhone = false
    @State private var error: String?
    private var model: PersonalCalendarModel { PersonalCalendarModel.shared }

    var body: some View {
        if let url = model.url {
            let items = model.items(on: day)

            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Moje v tento den")
                        .font(.headline)
                        .foregroundStyle(Theme.ink)
                    Spacer()
                    if model.canAdd {
                        Button { isAdding = true } label: {
                            Label("Přidat akci", systemImage: "calendar.badge.plus")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Theme.accent)
                        }
                        .buttonStyle(.plain)
                    }
                }
                ForEach(items) { item in
                    row(item)
                }
                if let error {
                    ErrorBanner(text: error)
                }
                // An empty day takes two lines only: the hall's day is below.
                HStack {
                    if items.isEmpty {
                        Text("Nic tu nemáš.")
                            .font(.footnote)
                            .foregroundStyle(Theme.inkMuted)
                        Spacer(minLength: 8)
                    }
                    Button { showsPhone = true } label: {
                        Label("Mít to i v kalendáři telefonu", systemImage: "iphone")
                            .font((items.isEmpty ? Font.footnote : .subheadline).weight(.semibold))
                            .foregroundStyle(Theme.accent)
                    }
                    .buttonStyle(.plain)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card()
            .onAppear {
                // Only for pictures of these windows (Demo).
                if Demo.opens == "my-event" { isAdding = true }
                if Demo.opens == "phone-calendar" { showsPhone = true }
            }
            .sheet(isPresented: $isAdding) {
                PersonalEventView(day: max(day, Dates.todayKey()), onDone: onNotice)
            }
            .sheet(isPresented: $showsPhone) {
                PhoneCalendarView(url: url)
            }
        }
    }

    private func row(_ item: PersonalItem) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: item.icon)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(.white)
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Theme.mine))
            VStack(alignment: .leading, spacing: 2) {
                if let link = item.link, link.hasPrefix("http"), let url = URL(string: link) {
                    Link(item.title, destination: url)
                        .font(.body.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.leading)
                } else {
                    Text(item.title)
                        .font(.body.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                }
                Text([item.time, item.place].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.subheadline)
                    .foregroundStyle(Theme.inkMuted)
                if !item.people.isEmpty {
                    Text(item.people.joined(separator: ", "))
                        .font(.caption)
                        .foregroundStyle(Theme.inkMuted)
                }
            }
            Spacer(minLength: 0)
            if let eventId = item.eventId {
                Button {
                    Task { await leave(eventId) }
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.title3)
                        .foregroundStyle(Theme.inkSoft)
                        .frame(width: 36, height: 36)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Odebrat z mého kalendáře: \(item.title)")
            }
        }
    }

    private func leave(_ eventId: Int) async {
        do {
            onNotice(try await model.change("DELETE", ["eventId": eventId]))
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Going to an event somebody added already, or adding another one.
struct PersonalEventView: View {
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var place = ""
    @State private var from: Date
    @State private var to: Date
    @State private var hasTime = false
    @State private var start = "10:00"
    @State private var end = "12:00"
    @State private var isSaving = false
    @State private var error: String?
    private var model: PersonalCalendarModel { PersonalCalendarModel.shared }

    init(day: String, onDone: @escaping (String) -> Void) {
        self.onDone = onDone
        let date = Dates.date(day) ?? Date()
        _from = State(initialValue: date)
        _to = State(initialValue: date)
    }

    private var isOneDay: Bool { Dates.key(from) == Dates.key(to) }

    var body: some View {
        let others = model.events.filter { !$0.mine }

        BrandSheet(
            title: "Přidat svoji akci",
            subtitle: "Do mého kalendáře",
            primaryTitle: "Přidat do mého kalendáře",
            primaryDisabled: title.trimmingCharacters(in: .whitespaces).isEmpty,
            isWorking: isSaving,
            onPrimary: { Task { await add() } }
        ) {
            if !others.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Už někdo přidal").font(.headline).foregroundStyle(Theme.ink)
                    ForEach(others) { event in
                        HStack(alignment: .top, spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(event.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                                Text(event.detail).font(.subheadline).foregroundStyle(Theme.inkMuted)
                                Text(event.people.joined(separator: ", ")).font(.caption).foregroundStyle(Theme.inkMuted)
                            }
                            Spacer(minLength: 4)
                            Button("Jdu taky") {
                                Task { await save(["eventId": event.id]) }
                            }
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(Theme.accent)
                            .buttonStyle(.plain)
                            .disabled(isSaving)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .card()
            }

            VStack(spacing: 14) {
                FieldBox(label: "Název") {
                    TextField("Soutěž, workshop…", text: $title)
                        .onChange(of: title) { _, value in
                            if value.count > 80 { title = String(value.prefix(80)) }
                        }
                }
                FieldBox(label: "Místo (nepovinné)") {
                    TextField("město nebo sál", text: $place)
                        .onChange(of: place) { _, value in
                            if value.count > 80 { place = String(value.prefix(80)) }
                        }
                }
                DateField(label: "Od", date: $from, from: Date())
                    .onChange(of: from) { old, value in
                        // A one-day event stays one; the end never comes first.
                        if Dates.key(old) == Dates.key(to) || to < value { to = value }
                    }
                DateField(label: "Do", date: $to, from: from)
                if isOneDay {
                    ToggleCard(title: "Zadat čas", detail: "Bez něj je akce na celý den.", isOn: $hasTime)
                    if hasTime {
                        HStack(spacing: 12) {
                            TimeField(label: "Začátek", selection: $start)
                            TimeField(label: "Konec", selection: $end)
                        }
                    }
                }
            }
            .card()

            FieldNote(text: "Akci i to, kdo na ni jde, uvidí členové klubu, aby se mohli přidat. Soutěže z ČSTS přidáš jedním klepnutím v Info → Soutěže.")

            if let error {
                ErrorBanner(text: error)
            }
        }
        .task { await model.loadEvents() }
    }

    private func add() async {
        var body: [String: Any] = [
            "dateFrom": Dates.key(from),
            "dateTo": Dates.key(to),
            "place": place.trimmingCharacters(in: .whitespaces),
            "title": title.trimmingCharacters(in: .whitespaces),
        ]
        if isOneDay && hasTime {
            body["start"] = start
            body["end"] = end
        }
        await save(body)
    }

    private func save(_ body: [String: Any]) async {
        isSaving = true
        defer { isSaving = false }

        do {
            onDone(try await model.change("POST", body))
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Subscribing to the person's calendar in the phone.
struct PhoneCalendarView: View {
    let url: URL
    @State private var isCopied = false

    private var subscription: URL {
        URL(string: url.absoluteString.replacingOccurrences(of: "https://", with: "webcal://")) ?? url
    }

    var body: some View {
        BrandSheet(title: "Kalendář v telefonu", subtitle: "Lekce, soustředění a soutěže") {
            VStack(alignment: .leading, spacing: 14) {
                Text("Tvoje lekce, soustředění, soutěže a přidané akce se ukážou v kalendáři telefonu a samy se obnovují.")
                    .font(.subheadline)
                    .foregroundStyle(Theme.ink)
                Link(destination: subscription) {
                    Label("Přidat do kalendáře", systemImage: "calendar.badge.plus")
                }
                .buttonStyle(PrimaryButtonStyle())
                Button {
                    UIPasteboard.general.string = url.absoluteString
                    isCopied = true
                } label: {
                    Label(isCopied ? "Zkopírováno" : "Zkopírovat odkaz", systemImage: isCopied ? "checkmark" : "doc.on.doc")
                }
                .buttonStyle(SecondaryButtonStyle())
                FieldNote(text: "Do Kalendáře Google vlož zkopírovaný odkaz na počítači: Nastavení → Přidat kalendář → Z adresy URL. Odkaz je jen tvůj, nikomu ho neposílej.")
            }
            .card()
        }
        .presentationDetents([.medium, .large])
    }
}

// In a training's detail: Přijdu / Nepřijdu and how many come. Trainers and
// managers also see who.
struct TrainingAttendanceCard: View {
    let booking: Booking
    let hasEnded: Bool
    @State private var isSending = false
    @State private var error: String?
    private var model: PersonalCalendarModel { PersonalCalendarModel.shared }

    var body: some View {
        let item = model.attendance[booking.id]
        let canAnswer = model.canAnswer && !hasEnded

        if canAnswer || item != nil {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(hasEnded ? "Docházka" : "Přijdeš?").font(.headline).foregroundStyle(Theme.ink)
                    Spacer()
                    if let item, item.coming + item.notComing > 0 {
                        Text("\(hasEnded ? "přišlo" : "přijde") \(item.coming)" + (item.notComing > 0 ? ", ne \(item.notComing)" : ""))
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.inkMuted)
                    }
                }
                if canAnswer {
                    HStack(spacing: 8) {
                        button("Přijdu", icon: "checkmark", coming: true, mine: item?.mine)
                        button("Nepřijdu", icon: "xmark", coming: false, mine: item?.mine)
                    }
                }
                if let names = item?.names {
                    if !names.coming.isEmpty {
                        Text("Přijde: \(names.coming.joined(separator: ", "))").font(.subheadline).foregroundStyle(Theme.inkMuted)
                    }
                    if !names.notComing.isEmpty {
                        Text("Nepřijde: \(names.notComing.joined(separator: ", "))").font(.subheadline).foregroundStyle(Theme.inkMuted)
                    }
                }
                if let error {
                    ErrorBanner(text: error)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card()
        }
    }

    private func button(_ title: String, icon: String, coming: Bool, mine: Bool?) -> some View {
        let isOn = mine == coming
        let style = coming ? Theme.free : Theme.busy

        return Button {
            Task { await answer(isOn ? nil : coming) }
        } label: {
            Label(title, systemImage: icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(isOn ? style.ink : Theme.ink)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(Capsule().fill(isOn ? style.background : Theme.subtle))
                .overlay(Capsule().stroke(isOn ? style.line : Theme.line, lineWidth: isOn ? 1.5 : 1))
        }
        .buttonStyle(.plain)
        .disabled(isSending)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private func answer(_ coming: Bool?) async {
        isSending = true
        defer { isSending = false }

        do {
            try await model.answer(booking.id, coming: coming)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Made-up data for the screenshots.
extension Demo {
    private static func item(_ id: String, _ kind: String, _ title: String, _ place: String, _ from: Int, _ to: Int, _ start: String? = nil, _ end: String? = nil, people: [String] = []) -> PersonalItem {
        PersonalItem(
            id: id, kind: kind, title: title, place: place,
            dateFrom: Dates.addDays(from, to: Dates.todayKey()), dateTo: Dates.addDays(to, to: Dates.todayKey()),
            start: start, end: end, eventId: people.isEmpty ? nil : 1, link: nil, people: people
        )
    }

    static var personalItems: [PersonalItem] {
        [
            item("l1", "lesson", "Lekce: Jirka", "Sál TK Koškovi", 0, 0, "16:00", "16:45"),
            item("e1", "event", "Workshop samby s Marií", "Praha", 0, 0, people: ["Tereza Nováková", "Petr Malý"]),
            item("l2", "lesson", "Lekce: Jirka", "Sál TK Koškovi", 1, 1, "17:00", "17:45"),
            item("s1", "competition", "Cena Plzně", "Plzeň", 7, 7),
            item("c1", "camp", "Zimní soustředění", "Penzion U Lesa", 20, 22),
        ]
    }

    static var sharedEvents: [SharedCalendarEvent] {
        let day = Dates.addDays(14, to: Dates.todayKey())
        return [SharedCalendarEvent(id: 2, title: "Ples v Brně", place: "Brno", dateFrom: day, dateTo: day, start: "19:00", mine: false, people: ["Jana Bílá", "Petr Malý"])]
    }

    static var attendance: [String: TrainingAttendance] {
        let names = TrainingAttendance.Names(coming: ["Jana Bílá", "Petr Malý", "Tereza Nováková"], notComing: ["Eva Žlutá"])
        let bookings = (availability.bookings + tourAvailability.bookings).filter(\.isTraining)
        return Dictionary(bookings.map {
            ($0.id, TrainingAttendance(coming: 3, notComing: 1, mine: true, names: names))
        }, uniquingKeysWith: { first, _ in first })
    }
}
