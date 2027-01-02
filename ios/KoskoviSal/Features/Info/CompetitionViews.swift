import Observation
import SwiftUI

// The club's couples at this weekend's ČSTS competitions (GET /api/souteze):
// a card in Info, and a screen with every category, the club's people in it
// and, once it has finished, everybody's placing.

struct CompetitionWeekend: Decodable {
    let events: [CompetitionEvent]
    let from: String
    let to: String
    let updatedAt: String?
    // Later competitions with somebody from the club entered.
    let upcoming: [CompetitionEvent]?
    // Signed in, so it may follow couples.
    let canFollow: Bool?
    // A trainer: may also look up and watch couples of other clubs.
    let canWatch: Bool?
    // The account's link to a ČSTS member (by IDT).
    let me: CompetitionMe?
    // Where that member is a judge or another official.
    let judging: [CompetitionJudging]?
    // Couples the account keeps an eye on.
    let favourites: [CompetitionFavourite]?
    // The account's competitions as a calendar to subscribe to.
    let calendarUrl: String?
    // The club's couples at international (WDSF) competitions.
    let international: [InternationalEvent]?
    // Where the entries close within a week, for a couple linked by its IDT,
    // and those not entered yet in one line.
    let closing: [ClosingCompetition]?
    let closingText: String?
}

struct ClosingCompetition: Decodable, Identifiable, Hashable {
    let id: Int
    let title: String
    let city: String
    let dateFrom: String
    let dateTo: String
    let deadline: String
    let link: String
    let entered: Bool
    // Those entered in, otherwise those of the couple's age and class.
    let categories: [String]

    var place: String {
        let dates = dateFrom == dateTo ? Dates.shortDay(dateFrom) : "\(Dates.shortDay(dateFrom)) – \(Dates.shortDay(dateTo))"
        return city.isEmpty ? dates : "\(city) · \(dates)"
    }
}

// An international competition (worlddancesport.org) with the club's couples:
// their categories and, once danced, the rank (nil: entered).
struct InternationalEvent: Decodable, Identifiable, Hashable {
    struct Category: Decodable, Hashable {
        let date: String
        let label: String
        let link: String
        let rank: String?
    }

    struct Couple: Decodable, Identifiable, Hashable {
        let id: Int
        let names: String
        let link: String
        let categories: [Category]
    }

    let id: String
    let title: String
    let city: String
    let dateFrom: String
    let dateTo: String
    let link: String
    let couples: [Couple]

    var dates: String {
        dateFrom == dateTo ? Dates.shortDay(dateFrom) : "\(Dates.shortDay(dateFrom)) – \(Dates.shortDay(dateTo))"
    }
}

struct CompetitionFavourite: Decodable, Identifiable, Hashable {
    struct Next: Decodable, Hashable {
        let id: Int
        let title: String
        let date: String
    }

    let id: Int
    let names: String
    let next: Next?
    // Of another club; nil: the club's couple.
    let club: String?
}

struct CompetitionMe: Decodable, Hashable {
    // The member's couples (and as a soloist).
    let competitorIds: [Int]?
    // The trainers chosen in the couple's diary; nil: no couple.
    let trainers: [String]?
    let idt: Int
    let name: String?
    // "pending" (being looked up), "linked" or "notFound"
    let state: String
}

struct CompetitionJudging: Decodable, Identifiable, Hashable {
    let id: Int
    let title: String
    let city: String
    let date: String
    let roles: [String]
    let link: String
}

struct CompetitionCouple: Decodable, Identifiable, Hashable {
    let id: Int
    let names: String
    let categories: [String]

    // A couple's names are joined with " & "; a soloist has just one.
    var isSolo: Bool { !names.isEmpty && !names.contains(" & ") }
}

struct CompetitionEvent: Decodable, Identifiable, Hashable {
    let id: Int
    let title: String
    let city: String
    let dateFrom: String
    let dateTo: String
    let link: String
    let categories: [CompetitionCategory]
    // The club's people entered, each with its categories.
    let couples: [CompetitionCouple]?
    // When entries close (ISO), while they are open.
    let deadline: String?
    // Of `couples`, those followed (notified of their results).
    let following: [Int]?
    // The account's own couple (linked by IDT) is entered.
    let mine: Bool?
    // In the club's shared calendar: who goes (nil: nobody added it).
    let going: CompetitionGoing?

    var isUpcoming: Bool { categories.allSatisfy { $0.status == "upcoming" } }

    var place: String { [city, dates].filter { !$0.isEmpty }.joined(separator: " · ") }

    var dates: String {
        dateFrom == dateTo ? Dates.dayTitle(dateFrom) : "\(Dates.shortDay(dateFrom)) – \(Dates.shortDay(dateTo))"
    }
}

struct CompetitionGoing: Decodable, Hashable {
    let eventId: Int
    let mine: Bool
    let people: [String]
}

struct CompetitionCategory: Decodable, Identifiable, Hashable {
    let id: Int
    let label: String
    let date: String
    let checkInEnd: String?
    let completedAt: String?
    // "upcoming", "running", "finished" (results on their way) or "done"
    let status: String
    let total: Int
    let link: String
    let entries: [CompetitionEntry]
    let results: [CompetitionResultRow]?
}

struct CompetitionEntry: Decodable, Identifiable, Hashable {
    let id: Int
    let names: String
    // "Finále · 2. místo", "Semifinále · 7. místo", "Prezence do 9:25"
    let summary: String
    // "medal", "final", "advanced", "out", "waiting" or "excused"
    let tone: String
    let excused: Bool
}

struct CompetitionResultRow: Decodable, Identifiable, Hashable {
    let id: Int
    let rank: String
    let names: String
    let club: String
    let final: Bool
    let lastRound: String
    let ours: Bool
}

@MainActor
@Observable
final class CompetitionModel {
    static let shared = CompetitionModel()

    private(set) var weekend: CompetitionWeekend?
    // Followed couples by competition (changed right away, then saved).
    private(set) var following: [Int: Set<Int>] = [:]

    var canFollow: Bool { weekend?.canFollow ?? false }

    func load() async {
        if Demo.isOn || TourModel.shared.isActive {
            weekend = nil
            return
        }

        // An older web without competitions: nothing to show.
        if let loaded = try? await API.get("/api/souteze", as: CompetitionWeekend.self) {
            apply(loaded)
        }
    }

    private func apply(_ loaded: CompetitionWeekend) {
        weekend = loaded
        following = Dictionary(
            (loaded.events + (loaded.upcoming ?? [])).map { ($0.id, Set($0.following ?? [])) },
            uniquingKeysWith: { first, _ in first }
        )
    }

    var favouriteIds: Set<Int> { Set((weekend?.favourites ?? []).map(\.id)) }

    // A couple of the club the account keeps an eye on.
    func setFavourite(_ competitorId: Int, _ favourite: Bool) async throws {
        apply(try await API.send(
            "POST",
            "/api/souteze/oblibene",
            body: ["competitorId": competitorId, "favourite": favourite],
            as: CompetitionWeekend.self
        ))
    }

    // Looks up a couple of any club by a dancer's name, or the couples of a
    // person found.
    func search(name: String? = nil, idt: Int? = nil) async throws -> CoupleSearch {
        let body: [String: Any] = idt.map { ["idt": $0] } ?? ["name": name ?? ""]
        return try await API.send("POST", "/api/souteze/hledat", body: body, as: CoupleSearch.self)
    }

    // Links the account to the ČSTS member with this IDT (nil unlinks).
    func link(_ idt: Int?) async throws {
        let body: [String: Any] = ["idt": idt.map { $0 as Any } ?? NSNull()]
        apply(try await API.send("POST", "/api/souteze/ucet", body: body, as: CompetitionWeekend.self))
    }

    private struct Followed: Decodable { let following: [Int] }

    // Whom of the club's couples at the competition the account follows.
    func setFollowing(_ eventId: Int, _ ids: Set<Int>) async throws {
        let previous = following[eventId] ?? []
        following[eventId] = ids
        do {
            let saved = try await API.send(
                "POST",
                "/api/souteze/sledovat",
                body: ["eventId": eventId, "competitorIds": Array(ids)],
                as: Followed.self
            )
            following[eventId] = Set(saved.following)
        } catch {
            following[eventId] = previous
            throw error
        }
    }

    func event(_ id: Int) -> CompetitionEvent? {
        weekend?.events.first { $0.id == id } ?? weekend?.upcoming?.first { $0.id == id }
    }
}

// Adding the competition to one's calendar, or taking it out, and who else
// from the club goes. Who competes there has it in the calendar anyway.
private struct CompetitionGoingCard: View {
    let event: CompetitionEvent
    @State private var isSaving = false
    @State private var error: String?

    var body: some View {
        let isMine = event.going?.mine == true

        VStack(alignment: .leading, spacing: 10) {
            if event.mine == true, !isMine {
                Label("Máš ji v kalendáři, tancuješ tam.", systemImage: "calendar.badge.checkmark")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Theme.ink)
            } else {
                Button {
                    Task { await change() }
                } label: {
                    Label(
                        isMine ? "Odebrat z kalendáře" : event.going == nil ? "Přidat do kalendáře" : "Jdu taky",
                        systemImage: isMine ? "calendar.badge.minus" : "calendar.badge.plus"
                    )
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(isSaving)
            }
            if let going = event.going {
                Text("V kalendáři ji má: \(going.people.joined(separator: ", "))")
                    .font(.footnote)
                    .foregroundStyle(Theme.inkMuted)
            }
            if let error {
                ErrorBanner(text: error)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 14)
    }

    private func change() async {
        isSaving = true
        defer { isSaving = false }

        do {
            if let going = event.going, going.mine {
                try await PersonalCalendarModel.shared.change("DELETE", ["eventId": going.eventId])
            } else {
                try await PersonalCalendarModel.shared.change("POST", ["competitionId": event.id])
            }
            error = nil
            await CompetitionModel.shared.load()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// In Info, when somebody from the club competes this weekend.
struct CompetitionsSection: View {
    private var model: CompetitionModel { CompetitionModel.shared }

    var body: some View {
        if let weekend = model.weekend {
            if !weekend.events.isEmpty {
                SectionTitle(text: "Soutěže tento víkend", systemImage: "trophy")
                    .padding(.top, 4)
                    .id("souteze")
                ForEach(weekend.events) { event in
                    link(event) { CompetitionEventCard(event: event) }
                }
            }
            if let upcoming = weekend.upcoming, !upcoming.isEmpty {
                SectionTitle(text: "Další soutěže", systemImage: "calendar.badge.clock")
                    .padding(.top, 4)
                ForEach(upcoming) { event in
                    link(event) { UpcomingCompetitionCard(event: event) }
                }
            }
            if let international = weekend.international, !international.isEmpty {
                SectionTitle(text: "Zahraniční soutěže (WDSF)", systemImage: "globe")
                    .padding(.top, 4)
                ForEach(international) { event in
                    InternationalEventCard(event: event)
                }
            }
        }
    }

    private func link<Content: View>(_ event: CompetitionEvent, @ViewBuilder label: () -> Content) -> some View {
        NavigationLink {
            CompetitionEventScreen(eventId: event.id)
                .toolbar(.visible, for: .navigationBar)
        } label: {
            label()
        }
        .buttonStyle(.plain)
    }
}

private struct CompetitionEventCard: View {
    let event: CompetitionEvent

    private var entries: [CompetitionEntry] {
        event.categories.flatMap(\.entries).filter { !$0.excused }
    }

    private struct Highlight: Identifiable {
        let category: String
        let entry: CompetitionEntry
        // A soloist can dance more categories.
        var id: String { "\(category)-\(entry.id)" }
    }

    // The best results first, at most three.
    private var highlights: [Highlight] {
        let order = ["medal", "final", "advanced"]
        let items = event.categories.flatMap { category in
            category.entries.filter { order.contains($0.tone) }.map { Highlight(category: category.label, entry: $0) }
        }
        let rank = { (item: Highlight) in order.firstIndex(of: item.entry.tone) ?? order.count }
        return Array(items.sorted { rank($0) < rank($1) }.prefix(3))
    }

    private var summary: String {
        let finals = entries.filter { $0.tone == "medal" || $0.tone == "final" }.count
        let medals = entries.filter { $0.tone == "medal" }.count
        let done = entries.filter { $0.tone != "waiting" }.count
        var parts = event.mine == true ? ["Můj pár"] : []
        parts.append(CompetitionText.starts(entries.count))
        if done > 0 && done < entries.count { parts.append("dotančeno \(done)") }
        if finals > 0 { parts.append("\(finals)× finále") }
        if medals > 0 { parts.append("\(medals)× medaile") }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                Image(systemName: "trophy")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Theme.gradient))
                VStack(alignment: .leading, spacing: 2) {
                    Text(event.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text([event.city, event.dates].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.footnote)
                        .foregroundStyle(Theme.inkMuted)
                    Text(summary).font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
            }

            if !highlights.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(highlights) { item in
                        CompetitionEntryRow(entry: item.entry, category: item.category)
                    }
                }
            }
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }
}

// An international competition: the club's couples, their categories and
// ranks; the names open the pages on worlddancesport.org.
private struct InternationalEventCard: View {
    let event: InternationalEvent

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Link(destination: URL(string: event.link) ?? URL(string: "https://www.worlddancesport.org")!) {
                HStack(spacing: 14) {
                    Image(systemName: "globe")
                        .font(.headline)
                        .foregroundStyle(Theme.accent)
                        .frame(width: 40, height: 40)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(event.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                        Text([event.city, event.dates].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.footnote)
                            .foregroundStyle(Theme.inkMuted)
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 4)
                    Image(systemName: "arrow.up.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
                }
            }
            .buttonStyle(.plain)
            ForEach(event.couples) { couple in
                VStack(alignment: .leading, spacing: 6) {
                    Link(destination: URL(string: couple.link) ?? URL(string: "https://www.worlddancesport.org")!) {
                        Text(couple.names).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                    }
                    .buttonStyle(.plain)
                    ForEach(couple.categories, id: \.self) { category in
                        HStack {
                            Text("\(category.label) · \(Dates.shortDay(category.date))")
                                .font(.footnote)
                                .foregroundStyle(Theme.inkMuted)
                            Spacer(minLength: 8)
                            CompetitionChip(text: CompetitionText.internationalRank(category.rank), tone: CompetitionText.internationalTone(category.rank))
                        }
                    }
                }
            }
        }
        .card(padding: 14)
    }
}

// A later competition in Info: how many of the club go, until when entries are open.
private struct UpcomingCompetitionCard: View {
    let event: CompetitionEvent

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "calendar.badge.clock")
                .font(.headline)
                .foregroundStyle(Theme.accent)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
            VStack(alignment: .leading, spacing: 2) {
                Text(event.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                Text(event.place).font(.footnote).foregroundStyle(Theme.inkMuted)
                Text(CompetitionText.upcomingSummary(event)).font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 4)
            if !(CompetitionModel.shared.following[event.id] ?? []).isEmpty {
                Image(systemName: "bell.fill").font(.caption).foregroundStyle(Theme.accent)
                    .accessibilityLabel("Upozornění zapnuté")
            }
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }
}

struct CompetitionEventScreen: View {
    let eventId: Int
    @State private var opened: Set<Int> = []
    @State private var saving = false
    @State private var error: String?
    private var model: CompetitionModel { CompetitionModel.shared }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if let event = model.event(eventId) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(event.place)
                            .font(.subheadline)
                            .foregroundStyle(Theme.inkMuted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 4)

                    if event.isUpcoming, let couples = event.couples, !couples.isEmpty {
                        couplesCard(event, couples, title: "Přihlášení z klubu")
                    } else {
                        ForEach(event.categories) { category in
                            categoryCard(category)
                        }
                        if let me = model.weekend?.me, let trainers = me.trainers, event.mine == true,
                           event.categories.contains(where: { category in
                               category.status == "done" && category.entries.contains { (me.competitorIds ?? []).contains($0.id) }
                           }) {
                            SendToTrainerCard(eventId: event.id, trainers: trainers)
                        }
                        if model.canFollow, let couples = event.couples, !couples.isEmpty {
                            couplesCard(event, couples, title: "Upozornění na výsledky")
                        }
                    }

                    if PersonalCalendarModel.shared.canAdd {
                        CompetitionGoingCard(event: event)
                    }

                    if let url = URL(string: event.link) {
                        Link(destination: url) {
                            Label(event.isUpcoming ? "Seznam přihlášených na webu ČSTS" : "Celá soutěž na webu ČSTS", systemImage: "safari")
                        }
                        .buttonStyle(SecondaryButtonStyle())
                    }
                    FieldNote(text: model.canFollow
                        ? "Výsledky jsou z webu ČSTS, obvykle pár minut po skončení kategorie. Zvonečkem u páru si zapneš upozornění jen na jeho výsledky z této soutěže, na všechny páry z klubu v Účtu → Nastavení aplikace."
                        : "Výsledky jsou z webu ČSTS, obvykle pár minut po skončení kategorie. Po přihlášení si můžeš zapnout upozornění na vybrané páry.")
                } else {
                    EmptyCard(icon: "trophy", title: "Soutěž už tu není", text: "Výsledky jsou jen pro aktuální víkend.")
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
        }
        .pageBackground()
        .navigationTitle(model.event(eventId)?.title ?? "Soutěž")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await model.load() }
    }

    // Who of the club is entered, each with its categories.
    private func couplesCard(_ event: CompetitionEvent, _ couples: [CompetitionCouple], title: String) -> some View {
        let followed = model.following[event.id] ?? []
        let allIds = Set(couples.map(\.id))
        let pairs = couples.filter { !$0.isSolo }
        let solos = couples.filter(\.isSolo)

        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(title).font(.headline).foregroundStyle(Theme.ink)
                Spacer(minLength: 8)
                if model.canFollow && couples.count > 1 {
                    Button(followed == allIds ? "Vypnout u všech" : "Zapnout u všech") {
                        save(event.id, followed == allIds ? [] : allIds)
                    }
                    .font(.caption.weight(.semibold))
                    .disabled(saving)
                } else {
                    Text(CompetitionText.entered(couples)).font(.caption).foregroundStyle(Theme.inkSoft)
                }
            }
            // Headings only when there are both couples and soloists.
            if !pairs.isEmpty && !solos.isEmpty { groupTitle("Páry (\(pairs.count))") }
            ForEach(pairs) { coupleRow(event, $0, followed: followed) }
            if !pairs.isEmpty && !solos.isEmpty { groupTitle("Sólo (\(solos.count))") }
            ForEach(solos) { coupleRow(event, $0, followed: followed) }
            if let error {
                Text(error).font(.caption.weight(.semibold)).foregroundStyle(.red)
            }
            if let deadline = event.deadline {
                FieldNote(text: "Přihlášky jsou otevřené do \(Dates.dateTime(deadline)).")
            }
        }
        .card(padding: 14)
    }

    private func groupTitle(_ text: String) -> some View {
        Text(text).font(.caption.weight(.bold)).foregroundStyle(Theme.inkMuted)
    }

    private func coupleRow(_ event: CompetitionEvent, _ couple: CompetitionCouple, followed: Set<Int>) -> some View {
        let on = followed.contains(couple.id)
        return HStack(alignment: .center, spacing: 10) {
            NavigationLink {
                CoupleScreen(competitorId: couple.id).toolbar(.visible, for: .navigationBar)
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: model.favouriteIds.contains(couple.id) ? "star.fill" : couple.isSolo ? "person" : "person.2")
                        .font(.footnote)
                        .foregroundStyle(model.favouriteIds.contains(couple.id) ? Theme.accent : Theme.inkSoft)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(couple.names.isEmpty ? "Bez jména" : couple.names)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.ink)
                        Text(couple.categories.joined(separator: " · "))
                            .font(.caption)
                            .foregroundStyle(Theme.inkMuted)
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if model.canFollow {
                Button {
                    save(event.id, on ? followed.subtracting([couple.id]) : followed.union([couple.id]))
                } label: {
                    Image(systemName: on ? "bell.fill" : "bell.slash")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(on ? Color.white : Theme.inkSoft)
                        .frame(width: 36, height: 36)
                        .background(Circle().fill(on ? Theme.accent : Theme.subtle))
                }
                .buttonStyle(.plain)
                .disabled(saving)
                .accessibilityLabel(on ? "Vypnout upozornění: \(couple.names)" : "Zapnout upozornění: \(couple.names)")
            }
        }
    }

    private func save(_ eventId: Int, _ ids: Set<Int>) {
        saving = true
        error = nil
        Task {
            do {
                try await model.setFollowing(eventId, ids)
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }

    private func categoryCard(_ category: CompetitionCategory) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(category.label).font(.headline).foregroundStyle(Theme.ink)
                Spacer(minLength: 8)
                Text(CompetitionText.status(category)).font(.caption).foregroundStyle(Theme.inkSoft)
            }

            ForEach(category.entries) { entry in
                CompetitionEntryRow(entry: entry, category: nil)
            }

            if let results = category.results, !results.isEmpty {
                Button {
                    withAnimation(.snappy) {
                        if opened.contains(category.id) { opened.remove(category.id) } else { opened.insert(category.id) }
                    }
                } label: {
                    Label(
                        opened.contains(category.id) ? "Skrýt výsledky" : "Celé výsledky (\(results.count))",
                        systemImage: opened.contains(category.id) ? "chevron.up" : "list.number"
                    )
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Theme.accent)
                }
                .buttonStyle(.plain)

                if opened.contains(category.id) {
                    VStack(spacing: 0) {
                        ForEach(results) { row in
                            ResultRowView(row: row)
                        }
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Theme.line))
                }
            }
        }
        .card(padding: 14)
    }
}

struct CompetitionEntryRow: View {
    let entry: CompetitionEntry
    let category: String?

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.names)
                    .font(.subheadline)
                    .strikethrough(entry.excused)
                    .foregroundStyle(entry.excused ? Theme.inkSoft : Theme.ink)
                if let category {
                    Text(category).font(.caption).foregroundStyle(Theme.inkSoft)
                }
            }
            Spacer(minLength: 6)
            CompetitionChip(text: entry.summary, tone: entry.tone)
        }
    }
}

struct CompetitionChip: View {
    let text: String
    let tone: String

    private var style: KindStyle {
        switch tone {
        case "medal": return Theme.cleanup
        case "final": return Theme.free
        case "advanced": return Theme.training
        default: return Theme.closed
        }
    }

    var body: some View {
        HStack(spacing: 4) {
            if tone == "medal" {
                Image(systemName: "medal")
            }
            Text(text)
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(style.ink)
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(Capsule().fill(style.background))
        .overlay(Capsule().stroke(style.line))
        .fixedSize()
    }
}

private struct ResultRowView: View {
    let row: CompetitionResultRow

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(row.rank)
                .font(.subheadline.weight(.semibold).monospacedDigit())
                .frame(minWidth: 44, alignment: .leading)
            VStack(alignment: .leading, spacing: 1) {
                Text(row.names).font(.subheadline.weight(row.ours ? .semibold : .regular))
                Text(row.club).font(.caption).foregroundStyle(row.ours ? Theme.free.ink : Theme.inkSoft)
            }
            Spacer(minLength: 6)
            Text(row.final ? "finále" : row.lastRound.lowercased()).font(.caption).foregroundStyle(row.ours ? Theme.free.ink : Theme.inkSoft)
        }
        .foregroundStyle(row.ours ? Theme.free.ink : Theme.ink)
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(row.ours ? Theme.free.background : Theme.surface)
    }
}

enum CompetitionText {
    // 1 start, 2 starty, 5 startů
    static func starts(_ count: Int) -> String {
        switch count {
        case 1: return "1 start"
        case 2...4: return "\(count) starty"
        default: return "\(count) startů"
        }
    }

    // "2 páry · 3 sóla"; only what is there.
    static func entered(_ entered: [CompetitionCouple]) -> String {
        let solo = entered.filter(\.isSolo).count
        let pairs = entered.count - solo
        return [pairs > 0 ? couples(pairs) : "", solo > 0 ? solos(solo) : ""]
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    // 1 sólo, 2 sóla, 5 sól
    static func solos(_ count: Int) -> String {
        switch count {
        case 1: return "1 sólo"
        case 2...4: return "\(count) sóla"
        default: return "\(count) sól"
        }
    }

    // 1 pár, 2 páry, 5 párů
    static func couples(_ count: Int) -> String {
        switch count {
        case 1: return "1 pár"
        case 2...4: return "\(count) páry"
        default: return "\(count) párů"
        }
    }

    // "2. z 12 · finále · +19 b."
    static func historyResult(_ item: CoupleProfile.HistoryItem) -> String {
        // Abroad the number of couples is not known.
        var parts = [item.rank.isEmpty ? "–" : item.count > 0 ? "\(item.rank) z \(item.count)" : "\(item.rank) místo"]
        if item.isFinal { parts.append("finále") }
        if item.points > 0 { parts.append("+\(item.points) b.") }
        return parts.joined(separator: " · ")
    }

    // "2 tento víkend · 3 další · porotuješ 1"
    static func entrySummary(_ weekend: CompetitionWeekend) -> String {
        var parts: [String] = []
        if !weekend.events.isEmpty { parts.append("\(weekend.events.count) tento víkend") }
        let later = weekend.upcoming?.count ?? 0
        if later > 0 { parts.append("\(later) \(later == 1 ? "další" : "dalších")") }
        let mine = (weekend.events + (weekend.upcoming ?? [])).filter { $0.mine == true }.count
        if mine > 0 { parts.append("můj pár \(mine)×") }
        let judging = weekend.judging?.count ?? 0
        if judging > 0 { parts.append("porotuješ \(judging)×") }
        let abroad = weekend.international?.count ?? 0
        if abroad > 0 { parts.append("v zahraničí \(abroad)") }
        return parts.isEmpty ? "Přihlášky a výsledky párů z klubu" : parts.joined(separator: " · ")
    }

    // "přihlášení", "4. místo", "bez umístění"
    static func internationalRank(_ rank: String?) -> String {
        guard let rank else { return "přihlášení" }
        return rank == "–" ? "bez umístění" : "\(rank) místo"
    }

    static func internationalTone(_ rank: String?) -> String {
        guard let rank else { return "waiting" }
        guard let place = Int(rank.prefix { $0.isNumber }) else { return "out" }
        return place <= 3 ? "medal" : place <= 6 ? "final" : "advanced"
    }

    static func upcomingSummary(_ event: CompetitionEvent) -> String {
        var parts = event.mine == true ? ["Můj pár"] : []
        parts.append(entered(event.couples ?? []))
        if let deadline = event.deadline, let date = Dates.isoDate(deadline) {
            parts.append("přihlášky do \(Dates.shortDay(Dates.key(date)))")
        }
        return parts.joined(separator: " · ")
    }

    static func status(_ category: CompetitionCategory) -> String {
        switch category.status {
        case "done": return "\(category.total) \(category.total < 5 ? "soutěžící" : "soutěžících")"
        case "running": return "probíhá"
        case "finished": return "dotančeno"
        default:
            if let checkIn = category.checkInEnd {
                return "\(Dates.shortDay(category.date)), prezence do \(checkIn)"
            }
            return Dates.shortDay(category.date)
        }
    }
}

// In Info under the announcements: what the competitions screen holds.
struct CompetitionsEntryCard: View {
    private var model: CompetitionModel { CompetitionModel.shared }

    var body: some View {
        if let weekend = model.weekend {
            NavigationLink {
                CompetitionsScreen().toolbar(.visible, for: .navigationBar)
            } label: {
                HStack(spacing: 14) {
                    Image(systemName: "trophy.fill")
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(width: 40, height: 40)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Theme.gradient))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Soutěže").font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                        Text(CompetitionText.entrySummary(weekend)).font(.footnote).foregroundStyle(Theme.inkMuted)
                        if let closing = weekend.closingText {
                            Text("Končí přihlášky: \(closing)")
                                .font(.footnote.weight(.semibold)).foregroundStyle(Theme.cleanup.ink)
                        }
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
}

// Every competition with the club's couples, the account's own (linked to
// ČSTS) and where it judges.
struct CompetitionsScreen: View {
    private var model: CompetitionModel { CompetitionModel.shared }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let weekend = model.weekend {
                    if weekend.canFollow == true {
                        CstsLinkCard(me: weekend.me)
                    }
                    if let closing = weekend.closing, !closing.isEmpty {
                        ClosingCard(events: closing)
                    }
                    if let favourites = weekend.favourites, !favourites.isEmpty {
                        SectionTitle(text: "Oblíbené páry", systemImage: "star")
                            .padding(.top, 4)
                        ForEach(favourites) { favourite in
                            NavigationLink {
                                CoupleScreen(competitorId: favourite.id).toolbar(.visible, for: .navigationBar)
                            } label: {
                                FavouriteRow(favourite: favourite)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    if weekend.canWatch == true {
                        WatchCoupleCard()
                    }
                    if let judging = weekend.judging, !judging.isEmpty {
                        SectionTitle(text: "Porotuješ", systemImage: "person.badge.shield.checkmark")
                            .padding(.top, 4)
                        ForEach(judging) { item in
                            JudgingRow(item: item)
                        }
                    }
                    CompetitionsSection()
                    if weekend.events.isEmpty && (weekend.upcoming ?? []).isEmpty && (weekend.international ?? []).isEmpty {
                        EmptyCard(icon: "trophy", title: "Zatím žádné soutěže", text: "Na příštích 6 týdnů není nikdo z klubu přihlášený.")
                    }
                    if let calendar = weekend.calendarUrl,
                       let url = URL(string: calendar.replacingOccurrences(of: "https://", with: "webcal://")) {
                        Link(destination: url) {
                            Label("Moje soutěže do kalendáře v telefonu", systemImage: "calendar.badge.plus")
                        }
                        .buttonStyle(SecondaryButtonStyle())
                    }
                    FieldNote(text: "Data z webu ČSTS: přihlášky na 6 týdnů dopředu, výsledky obvykle pár minut po skončení kategorie. Hvězdičkou na stránce páru si ho přidáš do oblíbených: upozornění na jeho výsledky a konec přihlášek dostaneš ze všech soutěží. Zahraniční soutěže a výsledky jsou z webu WDSF.")
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
        }
        .pageBackground()
        .navigationTitle("Soutěže")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await model.load() }
        .task { await model.load() }
        // A just linked IDT is looked up in ČSTS in a minute or two.
        .task(id: model.weekend?.me?.state) {
            guard model.weekend?.me?.state == "pending" else { return }
            for _ in 0..<4 {
                try? await Task.sleep(for: .seconds(45))
                if Task.isCancelled { return }
                await model.load()
                if model.weekend?.me?.state != "pending" { return }
            }
        }
    }
}

// The reminder of entries closing soon; a tap opens the competition at ČSTS.
private struct ClosingCard: View {
    let events: [ClosingCompetition]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "alarm").foregroundStyle(Theme.accent)
                Text("Blíží se konec přihlášek").font(.headline).foregroundStyle(Theme.ink)
            }
            ForEach(events) { event in
                if event.id != events.first?.id { Divider() }
                Link(destination: URL(string: event.link) ?? URL(string: "https://www.csts.cz")!) {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(event.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                            Text(event.place).font(.footnote).foregroundStyle(Theme.inkMuted)
                            if !event.categories.isEmpty {
                                Text("\(event.entered ? "Přihlášeno" : "Tvoje kategorie"): \(event.categories.joined(separator: ", "))")
                                    .font(.footnote).foregroundStyle(Theme.inkMuted)
                            }
                            CompetitionChip(
                                text: event.entered ? "máš přihlášku" : "přihlášky do \(Dates.dateTime(event.deadline))",
                                tone: event.entered ? "final" : "medal"
                            )
                            .padding(.top, 4)
                        }
                        .multilineTextAlignment(.leading)
                        Spacer(minLength: 4)
                        Image(systemName: "arrow.up.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 14)
    }
}

private struct JudgingRow: View {
    let item: CompetitionJudging

    var body: some View {
        Link(destination: URL(string: item.link) ?? URL(string: "https://www.csts.cz")!) {
            HStack(spacing: 14) {
                Image(systemName: "person.badge.shield.checkmark")
                    .font(.headline)
                    .foregroundStyle(Theme.accent)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text([item.city, Dates.dayTitle(item.date)].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.footnote).foregroundStyle(Theme.inkMuted)
                    Text(item.roles.joined(separator: ", ")).font(.footnote.weight(.semibold)).foregroundStyle(Theme.accent)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 4)
                Image(systemName: "arrow.up.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
            }
            .card(padding: 14)
        }
        .buttonStyle(.plain)
    }
}

// Links the account to its ČSTS member by IDT.
private struct CstsLinkCard: View {
    let me: CompetitionMe?
    @State private var idt = ""
    @State private var saving = false
    @State private var error: String?
    private var model: CompetitionModel { CompetitionModel.shared }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "link").foregroundStyle(Theme.accent)
                Text("Můj ČSTS").font(.headline).foregroundStyle(Theme.ink)
            }
            if let me {
                switch me.state {
                case "linked":
                    Text("\(me.name ?? "") · IDT \(me.idt)").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text("Tvoje soutěže jsou označené „Můj pár“, výsledky tvého páru ti přijdou samy a uvidíš, kde porotuješ.")
                        .font(.footnote).foregroundStyle(Theme.inkMuted)
                    if let own = me.competitorIds?.first {
                        NavigationLink {
                            CoupleScreen(competitorId: own).toolbar(.visible, for: .navigationBar)
                        } label: {
                            Label("Body a výsledky mého páru", systemImage: "chart.bar")
                                .font(.footnote.weight(.semibold))
                        }
                    }
                case "notFound":
                    Text("IDT \(me.idt) v ČSTS nenacházím. Zkontroluj číslo a zkus to znovu.")
                        .font(.footnote).foregroundStyle(Theme.busy.ink)
                default:
                    HStack(spacing: 8) {
                        ProgressView()
                        Text("Hledám IDT \(me.idt) v ČSTS, chvilku to trvá…").font(.footnote).foregroundStyle(Theme.inkMuted)
                    }
                }
                Button(me.state == "linked" ? "Zrušit propojení" : "Zadat jiné IDT") { save(nil) }
                    .font(.footnote.weight(.semibold))
                    .disabled(saving)
            } else {
                Text("Propoj účet se svým číslem IDT z ČSTS: uvidíš svoje soutěže, výsledky tvého páru ti přijdou samy a trenéři uvidí, kde porotují.")
                    .font(.footnote).foregroundStyle(Theme.inkMuted)
                HStack(spacing: 10) {
                    FieldBox(label: "IDT") {
                        TextField("např. 10512345", text: $idt)
                            .keyboardType(.numberPad)
                    }
                    Button("Propojit") { save(Int(idt.trimmingCharacters(in: .whitespaces))) }
                        .buttonStyle(PrimaryButtonStyle())
                        .frame(width: 120)
                        .disabled(saving || Int(idt.trimmingCharacters(in: .whitespaces)) == nil)
                }
                if let url = URL(string: "https://www.csts.cz/dancesport/evidence/lide") {
                    Link("Najít svoje IDT na webu ČSTS", destination: url).font(.footnote.weight(.semibold))
                }
            }
            if let error {
                Text(error).font(.caption.weight(.semibold)).foregroundStyle(Theme.busy.ink)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 14)
    }

    private func save(_ value: Int?) {
        saving = true
        error = nil
        Task {
            do {
                try await model.link(value)
                idt = ""
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }
}

struct CoupleSearch: Decodable {
    struct Couple: Decodable, Identifiable, Hashable {
        let id: Int
        let names: String
        let club: String
        let detail: String
        let favourite: Bool
    }

    struct Person: Decodable, Identifiable, Hashable {
        let idt: Int
        let name: String
        let club: String

        var id: Int { idt }
    }

    // done, pending (ČSTS has not answered yet) or failed
    let state: String
    let couples: [Couple]
    let people: [Person]
}

// A trainer looks up a couple of any club by the name of one of the two and
// adds it to the favourites. ČSTS confirms that the dancer exists; it takes
// about one question a minute, so the answer may have to be waited for.
private struct WatchCoupleCard: View {
    @State private var query = ""
    @State private var person: CoupleSearch.Person?
    // The address of a page at WDSF was written instead of a name.
    @State private var isLink = false
    @State private var found: CoupleSearch?
    @State private var error: String?
    @State private var saving = false
    @State private var search: Task<Void, Never>?
    @State private var searching = false
    private var model: CompetitionModel { CompetitionModel.shared }
    private var name: String { query.trimmingCharacters(in: .whitespaces) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Hlídat pár z jiného klubu", systemImage: "person.crop.circle.badge.plus")
                .font(.headline).foregroundStyle(Theme.ink)
            Text("Napiš jméno jednoho z páru. Ověříme v ČSTS, že existuje, a výsledky páru z ČSTS i WDSF pak uvidíš jen ty.")
                .font(.footnote).foregroundStyle(Theme.inkMuted)
            Text("Tančí za jinou zemi a pár tu není? Najdi tanečníka na webu WDSF a místo jména vlož odkaz na jeho stránku.")
                .font(.footnote).foregroundStyle(Theme.inkMuted)
            if let url = URL(string: "https://www.worlddancesport.org/Athletes") {
                Link("Najít na webu WDSF", destination: url).font(.footnote.weight(.semibold))
            }
            FieldBox(label: "Jméno a příjmení, nebo odkaz z WDSF") {
                TextField("tanečníka nebo tanečnice", text: $query)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.words)
                    .submitLabel(.search)
                    .onSubmit { if name.count >= 3 { look(nil) } }
            }
            Button {
                look(nil)
            } label: {
                Label("Hledat", systemImage: "magnifyingglass")
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(name.count < 3)
            if let person {
                Text(person.name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
            }
            ForEach(found?.couples ?? []) { couple in
                row(couple.names, [couple.club, couple.detail].filter { !$0.isEmpty }.joined(separator: " · ")) {
                    if couple.favourite {
                        Label("hlídáš", systemImage: "star.fill").font(.caption.weight(.semibold)).foregroundStyle(Theme.accent)
                    } else {
                        action("Hlídat") { watch(couple) }
                    }
                }
            }
            ForEach(found?.people ?? []) { item in
                row(item.name, "\(item.club.isEmpty ? "bez klubu" : item.club) · IDT \(item.idt)") {
                    action("Ukázat páry") { look(item) }
                }
            }
            if searching {
                HStack(spacing: 8) {
                    ProgressView()
                    Text(isLink
                        ? "Načítám páry z WDSF, může to trvat půl minuty…"
                        : person == nil ? "Hledám v ČSTS, může to trvat minutu až dvě…" : "Načítám páry z ČSTS, může to trvat minutu až dvě…")
                        .font(.footnote).foregroundStyle(Theme.inkMuted)
                }
            } else if let found, found.state == "failed" {
                Text(isLink ? "WDSF teď neodpovídá. Zkus to za pár minut." : "ČSTS teď neodpovídá. Zkus to za pár minut.")
                    .font(.footnote).foregroundStyle(Theme.busy.ink)
            } else if let found, found.couples.isEmpty, found.people.isEmpty {
                FieldNote(text: isLink
                    ? "Na téhle stránce WDSF není žádný pár, který spolu teď tančí."
                    : person == nil
                        ? "Takového tanečníka v ČSTS nenacházím. Zkontroluj, jak se jméno píše."
                        : "V ČSTS zatím nemá žádný pár ani sólové body.")
            }
            if let error {
                Text(error).font(.caption.weight(.semibold)).foregroundStyle(Theme.busy.ink)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 14)
        .onDisappear { search?.cancel() }
    }

    private func row<Trailing: View>(_ title: String, _ detail: String, @ViewBuilder trailing: () -> Trailing) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                if !detail.isEmpty {
                    Text(detail).font(.caption).foregroundStyle(Theme.inkMuted)
                }
            }
            Spacer(minLength: 8)
            trailing()
        }
    }

    private func action(_ title: String, perform: @escaping () -> Void) -> some View {
        Button(title, action: perform)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(Theme.accent)
            .buttonStyle(.plain)
            .frame(minHeight: 44)
            .disabled(saving)
    }

    // By the name written, or the couples of a person found; asks again until
    // ČSTS has answered.
    private func look(_ chosen: CoupleSearch.Person?) {
        search?.cancel()
        person = chosen
        found = nil
        error = nil
        searching = true
        let wanted = name
        isLink = chosen == nil && wanted.lowercased().contains("worlddancesport.org")
        search = Task {
            do {
                while !Task.isCancelled {
                    let answer = try await model.search(name: wanted, idt: chosen?.idt)
                    if Task.isCancelled { return }
                    found = answer
                    if answer.state != "pending" { break }
                    try await Task.sleep(for: .seconds(5))
                }
            } catch {
                if Task.isCancelled { return }
                self.error = error.localizedDescription
            }
            searching = false
        }
    }

    private func watch(_ couple: CoupleSearch.Couple) {
        saving = true
        error = nil
        Task {
            do {
                try await model.setFavourite(couple.id, true)
                search?.cancel()
                searching = false
                query = ""
                person = nil
                found = nil
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }
}

private struct FavouriteRow: View {
    let favourite: CompetitionFavourite

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "star.fill")
                .font(.headline)
                .foregroundStyle(Theme.accent)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
            VStack(alignment: .leading, spacing: 2) {
                Text(favourite.names).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                if let club = favourite.club, !club.isEmpty {
                    Text(club).font(.caption).foregroundStyle(Theme.inkSoft)
                }
                Text(favourite.next.map { "\($0.title) · \(Dates.dayTitle($0.date))" } ?? "Teď nikam přihlášení")
                    .font(.footnote)
                    .foregroundStyle(Theme.inkMuted)
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 4)
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }
}

// A couple of the club (GET /api/souteze/par/{id}): class and points, next
// competitions, results of the last year; a star makes it a favourite.
struct CoupleProfile: Decodable {
    struct Ranking: Decodable, Hashable {
        let competitorId: Int
        let discipline: String
        let className: String
        let points: Int
        let finals: Int
        let partner: String
        let series: String

        enum CodingKeys: String, CodingKey {
            case competitorId, discipline, points, finals, partner, series
            case className = "class"
        }
    }

    struct Upcoming: Decodable, Identifiable, Hashable {
        let id: Int
        let title: String
        let city: String
        let date: String
        let categories: [String]
    }

    struct HistoryItem: Decodable, Hashable {
        let label: String
        let rank: String
        let isFinal: Bool
        let count: Int
        let points: Int

        enum CodingKeys: String, CodingKey {
            case label, rank, count, points
            case isFinal = "final"
        }
    }

    struct HistoryEvent: Decodable, Identifiable, Hashable {
        let id: Int
        let title: String
        let city: String
        let date: String
        let items: [HistoryItem]
    }

    let id: Int
    let names: String
    let favourite: Bool
    let mine: Bool
    let ranking: [Ranking]?
    let history: [HistoryEvent]?
    // Class and points are being loaded from ČSTS again (after pulling down).
    let refreshing: Bool?
    let upcoming: [Upcoming]
}

struct CoupleScreen: View {
    let competitorId: Int
    @State private var profile: CoupleProfile?
    @State private var error: String?
    @State private var saving = false
    private var model: CompetitionModel { CompetitionModel.shared }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let error {
                    ErrorBanner(text: error)
                }
                if let profile {
                    header(profile)
                    rankingCard(profile)
                    if !profile.upcoming.isEmpty {
                        SectionTitle(text: "Přihlášky", systemImage: "calendar.badge.clock").padding(.top, 4)
                        ForEach(profile.upcoming) { item in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                                Text([item.city, Dates.dayTitle(item.date)].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .font(.footnote).foregroundStyle(Theme.inkMuted)
                                Text(item.categories.joined(separator: " · ")).font(.caption).foregroundStyle(Theme.inkSoft)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .card(padding: 14)
                        }
                    }
                    if let history = profile.history, !history.isEmpty {
                        SectionTitle(text: "Výsledky za poslední rok", systemImage: "trophy").padding(.top, 4)
                        ForEach(history) { event in
                            VStack(alignment: .leading, spacing: 6) {
                                Text(event.title).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                                Text([event.city, Dates.dayTitle(event.date)].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .font(.caption).foregroundStyle(Theme.inkMuted)
                                ForEach(Array(event.items.enumerated()), id: \.offset) { _, item in
                                    HStack {
                                        Text(item.label).font(.footnote).foregroundStyle(Theme.ink)
                                        Spacer(minLength: 8)
                                        Text(CompetitionText.historyResult(item))
                                            .font(.footnote.weight(item.isFinal ? .bold : .regular))
                                            .foregroundStyle(item.isFinal ? Theme.accent : Theme.inkMuted)
                                    }
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .card(padding: 14)
                        }
                    }
                    FieldNote(text: profile.id < 0
                        ? "Soutěže a výsledky z webu WDSF. Obnovují se dvakrát denně, v den soutěže každou půlhodinu."
                        : profile.refreshing == true
                        ? "Třídu a body načítám z ČSTS znovu. Za pár minut stáhni stránku dolů a uvidíš nové."
                        : profile.favourite || profile.mine
                        ? "Třída, body a výsledky z webu ČSTS. Obnovují se jednou denně, stažením stránky dolů hned."
                        : "Body a výsledky se načtou, až si pár přidáš do oblíbených.")
                } else if error == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
        }
        .pageBackground()
        .navigationTitle(profile?.names ?? "Pár")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load(fromCsts: true) }
        .task { await load() }
    }

    private func header(_ profile: CoupleProfile) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(profile.names).font(.title3.weight(.bold)).foregroundStyle(Theme.ink)
                if profile.mine {
                    Text("Můj pár").font(.footnote.weight(.semibold)).foregroundStyle(Theme.accent)
                }
            }
            Spacer(minLength: 8)
            if model.canFollow && !profile.mine {
                Button {
                    toggleFavourite(profile)
                } label: {
                    Label(profile.favourite ? "Oblíbený" : "Do oblíbených", systemImage: profile.favourite ? "star.fill" : "star")
                        .font(.footnote.weight(.semibold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .foregroundStyle(profile.favourite ? Color.white : Theme.accent)
                        .background(Capsule().fill(profile.favourite ? Theme.accent : Theme.subtle))
                }
                .buttonStyle(.plain)
                .disabled(saving)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 14)
    }

    @ViewBuilder
    private func rankingCard(_ profile: CoupleProfile) -> some View {
        if let ranking = profile.ranking, !ranking.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("Třída a body").font(.headline).foregroundStyle(Theme.ink)
                ForEach(Array(ranking.enumerated()), id: \.offset) { _, item in
                    HStack(alignment: .firstTextBaseline) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text([item.discipline, item.series].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(.subheadline).foregroundStyle(Theme.ink)
                            if !item.partner.isEmpty {
                                Text("s \(item.partner)").font(.caption).foregroundStyle(Theme.inkSoft)
                            }
                        }
                        Spacer(minLength: 8)
                        Text("\(item.className.isEmpty ? "–" : item.className) · \(item.points) b. · \(item.finals)× finále")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card(padding: 14)
        }
    }

    // fromCsts: class and points from ČSTS again (the page pulled down).
    private func load(fromCsts: Bool = false) async {
        do {
            profile = try await API.get("/api/souteze/par/\(competitorId)\(fromCsts ? "?nacist=1" : "")", as: CoupleProfile.self)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func toggleFavourite(_ current: CoupleProfile) {
        saving = true
        Task {
            do {
                try await model.setFavourite(current.id, !current.favourite)
                await load()
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }
}

// The own couple's results at the competition to the trainers chosen in the
// diary, with an optional message.
private struct SendToTrainerCard: View {
    let eventId: Int
    let trainers: [String]
    @State private var note = ""
    @State private var sending = false
    @State private var message: String?
    @State private var isError = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Výsledek trenérovi", systemImage: "paperplane").font(.headline).foregroundStyle(Theme.ink)
            if trainers.isEmpty {
                FieldNote(text: "Výsledek můžeš poslat trenérovi, až si ho vybereš v Deníku (Účet).")
            } else {
                FieldBox(label: "Vzkaz (nepovinné)") {
                    TextField("jak se ti tančilo", text: $note, axis: .vertical)
                        .lineLimit(1...4)
                        .onChange(of: note) { _, value in
                            if value.count > 300 { note = String(value.prefix(300)) }
                        }
                }
                Button {
                    Task { await send() }
                } label: {
                    Label("Poslat výsledek trenérovi", systemImage: "paperplane.fill")
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(sending)
                Text(message ?? "Dostane: \(trainers.joined(separator: ", ")). Soutěž se ti sama zapíše do deníku.")
                    .font(.caption)
                    .foregroundStyle(isError ? Theme.busy.ink : Theme.inkSoft)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 14)
    }

    private func send() async {
        sending = true
        defer { sending = false }
        do {
            let response = try await API.send(
                "POST",
                "/api/souteze/trenerum",
                body: ["eventId": eventId, "note": note],
                as: MessageResponse.self
            )
            isError = false
            message = response.message ?? "Posláno."
            note = ""
        } catch {
            isError = true
            message = error.localizedDescription
        }
    }
}
