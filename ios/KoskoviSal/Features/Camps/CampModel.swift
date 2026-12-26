import Foundation
import Observation

// Training camps ("soustředění") as on the web (src/lib/camps.ts).

struct CampDay: Decodable, Hashable, Identifiable {
    var date: String
    var lessons: Int
    var seminars: Int
    var note: String?

    var id: String { date }

    // "2 semináře a 6 lekcí"
    var program: String {
        [
            seminars > 0 ? "\(seminars) \(Camp.plural(seminars, "seminář", "semináře", "seminářů"))" : "",
            lessons > 0 ? "\(lessons) \(Camp.plural(lessons, "lekce", "lekce", "lekcí"))" : "",
        ]
        .filter { !$0.isEmpty }
        .joined(separator: " a ")
    }
}

struct CampTrainer: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var price: Int
    var days: [String]
    // "CZK" or "EUR".
    var currency: String?
    // For people outside the club (only for the camps' managers).
    var externalPrice: Int?
}

struct CampMeal: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    // How much less a person pays without it.
    var discount: Int?
}

// What people should know: what to bring, the conditions…
struct CampSection: Decodable, Hashable, Identifiable {
    var id: String
    var title: String
    var text: String
}

// Cancelling that many days before the camp (or later) costs that much.
struct CampCancelFee: Decodable, Hashable {
    var daysBefore: Int
    var percent: Int

    var text: String {
        let when = daysBefore == 0
            ? "v den začátku"
            : daysBefore == 1 ? "den předem a později" : "\(daysBefore) \(Camp.plural(daysBefore, "den", "dny", "dní")) předem a později"
        return "\(when) \(percent) %"
    }
}

struct Camp: Decodable, Identifiable, Hashable {
    var id = ""
    var title = ""
    // "lat", "stt" or "ten".
    var style = "ten"
    var place = ""
    var description = ""
    var days: [CampDay] = []
    var trainers: [CampTrainer] = []
    var meals: [CampMeal] = []
    var pricePerDay = 0
    // "person" or "couple".
    var pricePer = "person"
    // Without the accommodation; nil: the amount is agreed.
    var ownPricePerDay: Int?
    // "full", "always" or "never".
    var ownAccommodation = "full"
    // Places to sleep; 0: no limit.
    var places = 0
    // "club", "members" or "all".
    var audience = "club"
    var deadline: String?
    var cancelFees: [CampCancelFee]?
    var isOpen = false
    // Among the planned events before the registrations start.
    var isPlanned: Bool?
    // From this day everybody sees it, whatever the audience is.
    var publicFrom: String?
    // "camp": the price is for the whole camp (fewer days: in proportion), else
    // for a day.
    var pricePeriod: String?
    // Only for all the days.
    var wholeOnly: Bool?
    var arrivalInfo: String?
    var departureInfo: String?
    // Something important, shown highlighted.
    var notice: String?
    var sections: [CampSection]?
    // The last day to pay, and how else.
    var payBy: String?
    var payNote: String?
    // The phone has to be filled in.
    var phoneRequired: Bool?
    // People say how it is with their health certificate.
    var asksHealth: Bool?
    // Lessons one registration may ask one trainer for; 0: no limit.
    var maxLessons: Int?
    // CZK for 1 EUR.
    var eurRate: Double?
    // The prices are the higher ones, for people outside the club.
    var isExternal: Bool?
    // Whoever is not signed in chooses a login in the registration (nil: a
    // server that does not take it yet).
    var takesLogin: Bool?
    // Only for the camps' managers: "none", "price" or "surcharge", and the
    // prices or surcharges.
    var externalMode: String?
    var externalDay: Int?
    var externalOwnDay: Int?
    var externalLesson: Int?
    // Empty account: the one all camps share.
    var account: String?
    // What the variable symbols of its payments start with.
    var vsPrefix: String?
    var registrationCount: Int?
    var paidCount: Int?
    // Places left on each day.
    var freePlaces: [String: Int]?

    static let styles = [("lat", "Latina"), ("stt", "Standard"), ("ten", "10 tanců")]
    static let audiences = [("club", "Jen TK Koškovi"), ("members", "Všichni přihlášení"), ("all", "Úplně všichni")]
    static let arrivals = [("day", "Od začátku programu"), ("afternoon", "Až odpoledne"), ("evening", "Až večer")]
    static let departures = [("day", "Po skončení programu"), ("evening", "Už večer"), ("afternoon", "Už odpoledne"), ("morning", "Už dopoledne")]
    static let healthChoices = [("csts", "Mám platnou v evidenci ČSTS"), ("bring", "Doložím ji na místě")]
    static let externalModes = [("none", "Stejné pro všechny"), ("price", "Vlastní ceny"), ("surcharge", "Pevná přirážka")]
    static let ownModes = [("full", "Až když dojdou místa"), ("always", "Kdykoli"), ("never", "Ne, pak už je plno")]

    var sortedDays: [CampDay] { days.sorted { $0.date < $1.date } }
    var styleLabel: String { Self.styles.first { $0.0 == style }?.1 ?? "" }
    var audienceLabel: String {
        let label = Self.audiences.first { $0.0 == audience }?.1 ?? ""
        guard audience != "all", let publicFrom else { return label }
        return publicFrom <= Dates.todayKey() ? "Úplně všichni" : "\(label), od \(Dates.shortDay(publicFrom)) všichni"
    }
    var isWhole: Bool { pricePeriod == "camp" }
    // "za den a osobu", "za soustředění a pár"
    var priceUnit: String { "za \(isWhole ? "soustředění" : "den") a \(pricePer == "couple" ? "pár" : "osobu")" }

    var range: String {
        guard let first = sortedDays.first, let last = sortedDays.last else { return "" }
        return Self.range(first.date, last.date)
    }

    // The camp itself; lessons are paid on the spot. Nil: to be agreed.
    func amount(days: Int, isCouple: Bool, accommodation: String, meals chosen: Set<String>) -> Int? {
        guard let price = accommodation == "own" ? ownPricePerDay : pricePerDay else { return nil }
        let base = isWhole
            ? Int((Double(price * days) / Double(max(self.days.count, 1))).rounded())
            : price * days
        let discount = meals.filter { !chosen.contains($0.id) }.reduce(0) { $0 + ($1.discount ?? 0) }
        let total = base * (isCouple && pricePer == "person" ? 2 : 1)
        return max(total - (days > 0 ? discount * (isCouple ? 2 : 1) : 0), 0)
    }

    // How many lessons a trainer gives (on the given days).
    func lessons(of trainer: CampTrainer, on chosen: Set<String>? = nil) -> Int {
        days
            .filter { trainer.days.contains($0.date) && (chosen?.contains($0.date) ?? true) }
            .reduce(0) { $0 + $1.lessons }
    }

    // How many lessons one registration may ask the trainer for.
    func lessonLimit(_ trainer: CampTrainer, on chosen: Set<String>) -> Int {
        let given = lessons(of: trainer, on: chosen)
        guard let most = maxLessons, most > 0 else { return given }
        return min(given, most)
    }

    // "1 800 Kč + 120 € (asi 4 800 Kč)"; nil when there are none.
    func lessonsTotal(_ items: [(count: Int, price: Int, currency: String?)]) -> String? {
        let eur = items.filter { $0.currency == "EUR" }.reduce(0) { $0 + $1.count * $1.price }
        let czk = items.filter { $0.currency != "EUR" }.reduce(0) { $0 + $1.count * $1.price }
        let parts = [czk > 0 ? Self.czk(czk) : nil, eur > 0 ? Self.money(eur, "EUR") : nil].compactMap { $0 }
        guard !parts.isEmpty else { return nil }
        let text = parts.joined(separator: " + ")
        guard eur > 0, let eurRate else { return text }
        return text + " (asi \(Self.czk(czk + Int((Double(eur) * eurRate).rounded()))))"
    }

    static func money(_ price: Int, _ currency: String?) -> String {
        currency == "EUR" ? "\(czk(price).dropLast(3)) €" : czk(price)
    }

    // Places left for the whole stay; nil: no limit.
    func free(on chosen: [String]) -> Int? {
        chosen.compactMap { freePlaces?[$0] }.min().map { max($0, 0) }
    }

    // How somebody may come: "camp" while there are places, "own" as the camp says.
    func accommodations(on chosen: [String], people: Int) -> [String] {
        let left = free(on: chosen)
        let hasPlace = left == nil || left! >= people
        let canOwn = ownAccommodation == "always" || (ownAccommodation == "full" && !hasPlace)
        return (hasPlace ? ["camp"] : []) + (canOwn ? ["own"] : [])
    }

    // What the web's PUT and POST take.
    var payload: [String: Any] {
        var result: [String: Any] = [
            "account": account ?? "",
            "audience": audience,
            "cancelFees": (cancelFees ?? []).map { ["daysBefore": $0.daysBefore, "percent": $0.percent] },
            "days": days.map { ["date": $0.date, "lessons": $0.lessons, "note": $0.note ?? "", "seminars": $0.seminars] as [String: Any] },
            "description": description,
            "eurRate": eurRate ?? NSNull(),
            "externalDay": externalDay ?? NSNull(),
            "externalLesson": externalLesson ?? NSNull(),
            "externalMode": externalMode ?? "none",
            "externalOwnDay": externalOwnDay ?? NSNull(),
            "maxLessons": maxLessons ?? 5,
            "isOpen": isOpen,
            "isPlanned": isPlanned ?? false,
            "arrivalInfo": arrivalInfo ?? "",
            "asksHealth": asksHealth ?? false,
            "departureInfo": departureInfo ?? "",
            "notice": notice ?? "",
            "payBy": payBy ?? NSNull(),
            "payNote": payNote ?? "",
            "phoneRequired": phoneRequired ?? true,
            "pricePeriod": pricePeriod ?? "day",
            "sections": (sections ?? []).map { ["id": $0.id, "text": $0.text, "title": $0.title] },
            "wholeOnly": wholeOnly ?? false,
            "meals": meals.map { ["discount": $0.discount ?? NSNull(), "id": $0.id, "name": $0.name] as [String: Any] },
            "ownAccommodation": ownAccommodation,
            "place": place,
            "places": places,
            "pricePer": pricePer,
            "pricePerDay": pricePerDay,
            "publicFrom": publicFrom ?? NSNull(),
            "style": style,
            "title": title,
            "trainers": trainers.map { [
                "currency": $0.currency ?? "CZK", "days": $0.days, "externalPrice": $0.externalPrice ?? NSNull(),
                "id": $0.id, "name": $0.name, "price": $0.price,
            ] as [String: Any] },
            "vsPrefix": vsPrefix ?? "",
        ]
        if let deadline { result["deadline"] = deadline }
        if let ownPricePerDay { result["ownPricePerDay"] = ownPricePerDay }
        return result
    }

    static func range(_ from: String, _ to: String) -> String {
        from == to ? Dates.shortDay(from) : "\(Dates.shortDay(from)) – \(Dates.shortDay(to))"
    }

    static func plural(_ count: Int, _ one: String, _ few: String, _ many: String) -> String {
        count == 1 ? one : (2...4).contains(count) ? few : many
    }

    static func czk(_ amount: Int) -> String {
        let formatter = NumberFormatter()
        formatter.locale = Dates.czech
        formatter.numberStyle = .decimal
        return "\(formatter.string(from: NSNumber(value: amount)) ?? String(amount)) Kč"
    }
}

struct CampLesson: Decodable, Hashable {
    let count: Int
    let name: String
    let price: Int
    let trainerId: String
    var currency: String?
}

struct CampRegistration: Decodable, Identifiable, Hashable {
    let id: Int
    let firstName: String
    let lastName: String
    let email: String
    let phone: String
    let club: String
    let partnerName: String
    let isCouple: Bool
    let days: [String]
    let lessons: [CampLesson]
    let meals: [CampMeal]
    // "camp" or "own".
    let accommodation: String
    let note: String
    let amount: Int
    let isAmountOpen: Bool
    let variableSymbol: String
    let paidAt: String?
    let cancelledAt: String?
    // Allergies and what they do not eat.
    var diet: String?
    // "csts" or "bring".
    var health: String?
    // Coming later on the first day, leaving earlier on the last one.
    var arrival: String?
    var departure: String?
    // What the person pays after cancelling it themselves.
    var cancelFee: Int?
    var cancelPercent: Int?
    // For the camps' managers: a member of the club; paying the external price.
    var isClub: Bool?
    var isExternal: Bool?

    // What is still to be paid (0: to be agreed); nil: nothing.
    var owes: Int? {
        if paidAt != nil { return nil }
        if cancelledAt != nil { return (cancelFee ?? 0) > 0 ? cancelFee : nil }
        return isAmountOpen || amount > 0 ? amount : nil
    }

    var arrivalText: String {
        let parts = [
            Camp.arrivals.first { $0.0 == arrival && arrival != "day" }.map { "příjezd: \($0.1.lowercased())" },
            Camp.departures.first { $0.0 == departure && departure != "day" }.map { "odjezd: \($0.1.lowercased())" },
        ]
        return parts.compactMap { $0 }.joined(separator: ", ")
    }

    var people: Int { isCouple ? 2 : 1 }
    var name: String { isCouple ? "\(firstName) \(lastName) a \(partnerName)" : "\(firstName) \(lastName)" }
}

struct CampPayment: Decodable, Hashable {
    let account: String
    let amount: Int
    let qrText: String
    let variableSymbol: String
    var message: String?
    var payBy: String?
    var payNote: String?
}

// When the person has a lesson, once the organizer publishes it.
struct CampPlanLesson: Decodable, Hashable {
    let date: String
    let start: String
    let end: String
    let trainer: String
}

// One's own registration with its payment; the token is its secret address.
struct CampPaymentResponse: Decodable {
    struct Cancellation: Decodable, Hashable {
        let fee: Int
        let percent: Int
    }

    let camp: Camp
    let payment: CampPayment?
    let registration: CampRegistration
    // What cancelling it costs today; nil: it cannot be cancelled.
    var cancellation: Cancellation?
    var lessonPlan: [CampPlanLesson]?
}

struct MyCamp: Decodable, Identifiable, Hashable {
    let token: String
    let title: String
    let from: String
    let to: String
    let amount: Int
    let isAmountOpen: Bool
    let paidAt: String?
    let cancelledAt: String?
    // Whose it is: one account may have sent it for more people.
    var name: String?

    var id: String { token }

    var state: String {
        if cancelledAt != nil { return "Zrušená" }
        if paidAt != nil { return "Zaplaceno" }
        if isAmountOpen { return "Částka dohodou" }
        return amount > 0 ? "K zaplacení \(Camp.czk(amount))" : "Přihlášeno"
    }
}

struct CampsResponse: Decodable {
    let camps: [Camp]
    var mine: [MyCamp]?
    // Those the person does not want in Moje přihlášky.
    var hiddenMine: [MyCamp]?
    // Where the account teaches.
    var teaching: [CampTeaching]?
    // The timetables that are out, for everybody.
    var timetables: [CampTimetableLink]?
    // The account all camps share (for their managers).
    var defaultAccount: String?
}

struct CampResponse: Decodable {
    let camp: Camp
    let freePlaces: [String: Int]?
}

struct CampRegisterResponse: Decodable {
    let message: String?
    let token: String?
}

// A sheet about a registration, by its token.
struct CampToken: Identifiable, Hashable {
    let id: String
}

@MainActor
@Observable
final class CampModel {
    static let shared = CampModel()

    // Registrations sent without an account are found only by their tokens.
    private static let tokensKey = "camps.tokens"

    private(set) var camps: [Camp] = []
    private(set) var mine: [MyCamp] = []
    private(set) var hiddenMine: [MyCamp] = []
    // The registrations of the account; only those can be hidden.
    private(set) var ownTokens: Set<String> = []
    private(set) var teaching: [CampTeaching] = []
    private(set) var timetables: [CampTimetableLink] = []
    private(set) var isLoaded = false
    var error: String?

    func load() async {
        if Demo.isOn {
            camps = [Demo.camp]
            mine = Demo.myCamps
            return
        }
        if TourModel.shared.isActive { return }

        do {
            let response = try await API.get("/api/soustredeni", as: CampsResponse.self)
            camps = response.camps
            timetables = response.timetables ?? []
            let hidden = response.hiddenMine ?? []
            let own = response.mine ?? []
            // An older web cannot hide them.
            ownTokens = response.hiddenMine == nil ? [] : Set((own + hidden).map(\.token))
            hiddenMine = hidden
            mine = await withSaved(own, except: hidden)
            teaching = await withLinks(response.teaching ?? [])
            error = nil
            isLoaded = true
        } catch {
            // A web without camps yet: nothing to show.
            if !isLoaded { camps = [] }
            self.error = error.localizedDescription
        }
    }

    // Hides one's own registration (nil: all of them), or shows it again; the
    // registration stays.
    func hide(_ isHidden: Bool, token: String? = nil) async throws {
        var body: [String: Any] = ["hidden": isHidden]
        if let token { body["token"] = token }
        _ = try await API.send("PATCH", "/api/soustredeni/moje", body: body, as: MessageResponse.self)
        await load()
    }

    static var savedTokens: [String] { UserDefaults.standard.stringArray(forKey: tokensKey) ?? [] }

    func remember(_ token: String) {
        var tokens = Self.savedTokens
        tokens.removeAll { $0 == token }
        tokens.insert(token, at: 0)
        UserDefaults.standard.set(Array(tokens.prefix(8)), forKey: Self.tokensKey)
    }

    // "tkkoskovi://par/<camp>/<token>", the link of a couple without an account:
    // the camp's timetable with their lessons, until the camp is over.
    func openGuest(_ url: URL) -> Bool {
        let parts = url.pathComponents.filter { $0 != "/" }
        guard url.host == "par", parts.count == 2 else { return false }
        remember(parts[1])
        TrainerAccess.shared.isOnly = false
        AppNavigation.shared.open("/soustredeni/\(parts[0])/rozpis")
        return true
    }

    // The lessons opened from a trainer's link belong here too.
    private func withLinks(_ own: [CampTeaching]) async -> [CampTeaching] {
        var result = own
        let soon = Dates.addDays(2, to: Dates.todayKey())

        // The countdown and the notifications of the next days (TrainerTimer).
        for item in own where item.from <= soon {
            if let found = try? await API.get("/api/soustredeni/trener/\(API.segment(item.token))", as: TrainerSchedule.self) {
                TrainerTimer.shared.show(item.token, found)
            }
        }

        for token in TrainerAccess.shared.tokens where !own.contains(where: { $0.token == token }) {
            guard let found = try? await API.get("/api/soustredeni/trener/\(API.segment(token))", as: TrainerSchedule.self),
                  found.camp.to >= Dates.todayKey()
            else { continue }
            TrainerTimer.shared.show(token, found)
            result.append(CampTeaching(token: token, title: found.camp.title, from: found.camp.from, to: found.camp.to, trainer: found.trainer))
        }

        TrainerTimer.shared.keep(own.map(\.token) + TrainerAccess.shared.tokens)
        return result
    }

    private func withSaved(_ own: [MyCamp], except hidden: [MyCamp]) async -> [MyCamp] {
        var result = own
        let today = Dates.todayKey()

        for token in Self.savedTokens where !(own + hidden).contains(where: { $0.token == token }) {
            guard let found = try? await API.get("/api/soustredeni/platba/\(API.segment(token))", as: CampPaymentResponse.self),
                  let first = found.camp.sortedDays.first, let last = found.camp.sortedDays.last, last.date >= today
            else { continue }
            result.append(MyCamp(
                token: token,
                title: found.camp.title,
                from: first.date,
                to: last.date,
                amount: found.registration.amount,
                isAmountOpen: found.registration.isAmountOpen,
                paidAt: found.registration.paidAt,
                cancelledAt: found.registration.cancelledAt
            ))
        }

        return result
    }
}
