import Foundation

// --- Session ---

struct SessionInfo: Decodable {
    let authenticated: Bool
    let displayName: String?
    let role: String?
    let username: String?
    // How the dancer is written in the visiting trainer's schedule.
    var scheduleName: String?
    // What the account may do (an older web sends only the role).
    var permissions: Permissions?
    // "pending" while the trainer request from the registration waits.
    var trainerRequest: String?
    // Labelled "TK Koškovi": a member of the club.
    var clubMember: Bool?
    // From a camp's registration: the last day before it is deleted.
    var temporaryUntil: String?
}

// What an account may do, section by section (as permissions.ts on the web).
struct Permissions: Codable, Hashable {
    var hall: String
    var lessons: String
    var schedule: String
    // Announcements in Info ("none": only the camps there).
    var news: String
    var users: String
    var stats: String
    // Training camps and the registrations for them.
    var camps = "none"

    enum CodingKeys: String, CodingKey {
        case hall, lessons, schedule, news, users, stats, camps
    }

    static func preset(_ role: Role?) -> Permissions {
        switch role {
        case .admin: return Permissions(hall: "all", lessons: "all", schedule: "edit", news: "edit", users: "manage", stats: "view", camps: "manage")
        case .manager: return Permissions(hall: "all", lessons: "view", schedule: "edit", news: "edit", users: "none", stats: "view", camps: "manage")
        case .trainer: return Permissions(hall: "own", lessons: "trainer", schedule: "view", news: "view", users: "none", stats: "none")
        default: return Permissions(hall: "view", lessons: "view", schedule: "view", news: "view", users: "none", stats: "none")
        }
    }

    struct Section: Identifiable {
        let key: WritableKeyPath<Permissions, String>
        let label: String
        let options: [(String, String)]
        var id: String { label }
    }

    static let sections: [Section] = [
        Section(key: \.hall, label: "Kalendář sálu", options: [("view", "Vidí"), ("own", "Přidává své akce"), ("all", "Upravuje vše")]),
        Section(key: \.lessons, label: "Lekce", options: [("none", "Nevidí"), ("view", "Vidí trenéry"), ("trainer", "Vlastní kalendář"), ("all", "Spravuje všechny")]),
        Section(key: \.schedule, label: "Rozpis", options: [("view", "Vidí"), ("edit", "Upravuje")]),
        Section(key: \.news, label: "Info (oznámení)", options: [("none", "Jen soustředění"), ("view", "Vidí"), ("edit", "Přidává a upravuje")]),
        Section(key: \.camps, label: "Soustředění", options: [("none", "Nespravuje"), ("manage", "Spravuje přihlášky")]),
        Section(key: \.users, label: "Uživatelé", options: [("none", "Nevidí"), ("manage", "Spravuje")]),
        Section(key: \.stats, label: "Přehled a historie", options: [("none", "Nevidí"), ("view", "Vidí")]),
    ]
}

extension Permissions {
    // An older web does not send every section.
    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            hall: try values.decode(String.self, forKey: .hall),
            lessons: try values.decode(String.self, forKey: .lessons),
            schedule: try values.decode(String.self, forKey: .schedule),
            news: try values.decodeIfPresent(String.self, forKey: .news) ?? "view",
            users: try values.decode(String.self, forKey: .users),
            stats: try values.decode(String.self, forKey: .stats),
            camps: try values.decodeIfPresent(String.self, forKey: .camps) ?? "none"
        )
    }
}

enum Role: String {
    case admin, manager, trainer, viewer

    var label: String {
        switch self {
        case .admin: return "Hlavní správce"
        case .manager: return "Správa sálu"
        case .trainer: return "Trenér"
        case .viewer: return "Tanečník"
        }
    }

}

// --- Hall calendar ---

struct Booking: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let organizer: String?
    let date: String
    let start: String
    let end: String
    let status: String
    let eventType: String?
    let bookingKind: String?
    let note: String?
    let trainer: String?
    let cleanupRequired: Bool?
    let cleanedAt: String?
    let createdBy: String?

    var isTraining: Bool { id.hasPrefix("recurring-") }
    var isBusy: Bool { status == "maintenance" }
    // "Zavřeno": the hall is closed, not taken.
    var isClosed: Bool { isBusy && eventType == "zavreno" }
    var waitsForCleanup: Bool { cleanupRequired == true && cleanedAt == nil }

    var kindLabel: String {
        if isTraining { return "Trénink" }
        // A block of a visiting trainer's schedule (its seminars stay seminars).
        if id.hasPrefix("rozpis-") { return id.contains("-seminar-") ? "Seminář" : "Externí trenér" }
        if isBusy { return isClosed ? "Zavřeno" : "Obsazeno" }
        switch eventType {
        case "akce": return "Klubová akce"
        case "soustredeni": return "Soustředění"
        case "seminar": return "Seminář"
        default: return bookingKind == "individual-lesson" ? "Lekce" : "Akce"
        }
    }
}

struct CancellationNotice: Decodable, Identifiable, Hashable {
    let id: String
    let date: String
    let start: String
    let end: String
    let title: String
}

struct OpeningHours: Decodable, Hashable {
    let day: Int
    let label: String
    let start: String
    let end: String
}

struct HallSettings: Decodable {
    let openingHours: [OpeningHours]
}

struct AvailabilityResponse: Decodable {
    let bookings: [Booking]
    let hall: HallSettings?
    let recurringCancellations: [CancellationNotice]?
}

// --- Lessons with trainers ---

struct TrainerInfo: Decodable, Identifiable, Hashable {
    let name: String
    let trainer: String
    var id: String { trainer }
}

struct TrainersResponse: Decodable {
    let trainers: [TrainerInfo]
}

struct TrainerLesson: Decodable, Identifiable, Hashable {
    let id: String
    let date: String
    let start: String
    let end: String
    let requester: String
    let status: String
    let note: String?
    let partner: String?
    let guest: String?
    let phone: String?
    // Moved to fill a gap before it: the time before ("16:15–17:00"), until
    // when the dancer may confirm, "asked" | "confirmed" | "declined" | "expired".
    var movedFrom: String? = nil
    var moveState: String? = nil
    var moveUntil: String? = nil
    // Where the own lesson moves if the time before it stays free.
    var shiftTo: LessonTime? = nil

    struct LessonTime: Decodable, Hashable {
        let start: String
        let end: String
    }

    var isAskingMove: Bool {
        guard moveState == "asked", let until = moveUntil.flatMap(Dates.isoDate) else { return false }
        return until > Date()
    }

    // Lessons follow each other from the start of the trainer's time: one with
    // free time before it moves there 24 hours ahead; the dancer confirms it
    // within an hour.
    func moveText(isTrainer: Bool) -> String? {
        if !isTrainer, let shift = shiftTo {
            return "Vaše lekce bude posunuta na \(shift.start)–\(shift.end), pokud se dřívější časy nezaplní (rozhodne se 24 h předem)."
        }
        if moveState == "kept" {
            return isTrainer ? "Potvrzeno bez posunu." : "Trenér ti potvrdil tenhle čas, lekce se posouvat nebude."
        }
        if isTrainer, let shift = shiftTo {
            return "Před lekcí je volno – 24 h předem se posune na \(shift.start)–\(shift.end), pokud se dřívější časy nezaplní."
        }
        guard let from = movedFrom, moveState != "declined" else { return nil }
        if isAskingMove {
            return isTrainer
                ? "Posunuto z \(from), čeká na potvrzení."
                : "Lekce se posunula z \(from). Potvrď to do hodiny, jinak se domluv přímo s trenérem."
        }
        if moveState == "confirmed" { return "Posunuto z \(from)." }
        return isTrainer
            ? "Posunuto z \(from), nepotvrzeno – domluvte se."
            : "Lekce se posunula z \(from) a nestihl/a jsi to potvrdit. Domluv se přímo s trenérem."
    }

    var statusLabel: String {
        switch status {
        case "confirmed": return "Potvrzená"
        case "pending": return "Čeká na trenéra"
        case "declined": return "Odmítnutá"
        default: return "Zrušená"
        }
    }
}

struct LessonSlot: Decodable, Hashable {
    let date: String
    let start: String
    let end: String
    let state: String
    let lessonId: String?
    let requester: String?
    // Free time before the lesson in it: it moves there 24 hours ahead.
    var gap: Bool? = nil
    // A free time with free time before it: a lesson booked here moves there
    // 24 hours ahead, if nobody takes the earlier time.
    var shiftTo: TrainerLesson.LessonTime? = nil
}

// A time the trainer teaches: every week (weekday 1 = Monday … 7) or one day.
struct TrainerWindow: Decodable, Identifiable, Hashable {
    let id: String
    let start: String
    let end: String
    let lessonMinutes: Int
    let weekday: Int?
    let date: String?
    let validFrom: String?
    let validUntil: String?
}

struct TrainerCalendar: Decodable {
    // Only for the trainer (and whoever manages all calendars).
    var windows: [TrainerWindow]?
    let canManage: Bool
    // The viewer is this trainer (an administrator who manages it may sign up).
    var isOwnCalendar: Bool?
    let lessons: [TrainerLesson]
    let mine: [TrainerLesson]
    let requests: [TrainerLesson]
    let slots: [LessonSlot]
    let trainer: String
    let trainerName: String
    let viewerPartner: String?
}

// --- The visiting trainer's public schedule ---

struct PublicScheduleResponse: Decodable {
    let body: String
    let published: Bool
    let publishedAt: String?
    let title: String
    // For a signed-in dancer: their lessons ("date|start", partner's too) and,
    // until they answer, a row found by their name to confirm.
    var mine: [String]? = nil
    var linkSuggestion: String? = nil
    // Swaps of lessons between couples (schedule-swaps-db.ts on the web).
    var swaps: [ScheduleSwap]? = nil
    // Every trainer's schedule (more can come at once); nil: an older web,
    // then the fields above are the only one.
    var schedules: [ScheduleEntry]? = nil
    // The account's lessons it can still sign off from by itself ("date|start")
    // and whom it can sign up: the couple, one of them, children.
    var signOff: [String]? = nil
    var signupNames: [String]? = nil
}

struct ScheduleEntry: Codable, Identifiable, Hashable {
    let id: Int
    var title: String
    var body: String
    var published: Bool
    var cancelTrainings: Bool? = nil
    // People sign up for the free times by themselves, for at most so many
    // lessons; the others' names are hidden until the first day. nil: an older web.
    var signup: Bool? = nil
    var signupLimit: Int? = nil
    var hideNames: Bool? = nil
    // Who waits for a free time; nil: an older web.
    var waitlist: ScheduleWaitlist? = nil
}

struct ScheduleWaitlist: Codable, Hashable {
    struct Offer: Codable, Hashable {
        let date: String
        let start: String
        let end: String
        // ISO: until then the time is held for the viewer.
        let until: String
    }

    struct Mine: Codable, Hashable {
        let name: String
        let position: Int
        let offer: Offer?
    }

    let count: Int
    // Times held for somebody else ("date|start").
    let held: [String]
    let mine: Mine?
}

struct ScheduleSwap: Decodable, Identifiable, Hashable {
    struct Side: Decodable, Hashable {
        let date: String
        let end: String
        let start: String
        let text: String
    }

    struct Person: Decodable, Hashable {
        let isConfirmed: Bool
        let name: String
    }

    let a: Side
    let b: Side
    let canAnswer: Bool
    let id: String
    let isRequester: Bool
    let people: [Person]
    let requesterName: String
    // "pending" | "done" | "declined" | "cancelled"
    let status: String
}
