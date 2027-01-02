import Foundation

// What GET /api/info sends, for the iPhone and the Mac.

struct Announcement: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let body: String
    // "info", "schedule", "lessons", "hall" or "camp".
    let kind: String
    // "all" or "members" (signed-in people only).
    let audience: String
    let pinned: Bool
    let createdAt: String
    // A vote under it ("Přijdu / Nepřijdu"…).
    var poll: AnnouncementPoll? = nil
    // A button under it that opens a web page.
    var link: AnnouncementLink? = nil
    // With the kind "lessons": whose lessons it opens (`nil`: the trainers).
    var trainer: TrainerInfo? = nil
}

struct AnnouncementLink: Decodable, Hashable {
    let label: String
    let url: String
}

// counts: how many chose each option; mine: the person's own answer;
// voters: who answered what (only for those who write announcements).
struct AnnouncementPoll: Decodable, Hashable {
    let options: [String]
    let counts: [Int]
    let mine: Int?
    let voters: [PollVoter]?
    // Interest in lessons: the most one may want (answer index + 1 lessons),
    // and all of them together.
    var lessons: Int? = nil
    var totalLessons: Int? = nil
    // Partners share one interest: how many people have it (a couple is two),
    // and the name of the viewer's partner.
    var people: Int? = nil
    var partner: String? = nil
    // No more answers.
    var closed: Bool? = nil
    // With `lessons`: the days the trainer comes ("2027-01-15") and when the
    // viewer can come ("2027-01-15:am", ":pm"; empty: any time).
    var days: [String]? = nil
    var myTimes: [String]? = nil

    // "1 lekce", "3 lekce", "5 lekcí"
    static func lessonsText(_ count: Int) -> String {
        "\(count) \(count >= 5 || count == 0 ? "lekcí" : "lekce")"
    }
}

struct PollVoter: Decodable, Hashable {
    let choice: Int
    let name: String
    var times: [String]? = nil
}

struct PollResponse: Decodable {
    let message: String?
    let poll: AnnouncementPoll?
}


struct InfoSchedule: Decodable, Hashable {
    let title: String
    let from: String
    let to: String
    // People can sign up for its free times.
    var signup: Bool? = nil
}

struct InfoToday: Decodable, Hashable {
    let title: String
    // "block" or "cancelled" (a regular training).
    let kind: String
    let start: String
    let end: String
}

struct InfoEvent: Decodable, Hashable {
    let title: String
    let eventType: String
    let from: String
    let to: String
}

// A camp, a seminar… that is coming.
struct PlannedItem: Decodable, Hashable {
    let title: String
    let from: String
    let to: String
    // "Přihlášky jsou spuštěné", "Seminář"…
    let label: String
    var isWarning = false
    // Where it leads ("/soustredeni/<id>", "/soustredeni/<id>/rozpis"), if
    // anywhere.
    var link: String?
}

struct InfoOverview: Decodable {
    var announcements: [Announcement]
    var canEdit: Bool
    var schedule: InfoSchedule?
    var today: [InfoToday]
    var upcoming: [InfoEvent]
    // `nil`: an older web, which has only `upcoming`.
    var planned: [PlannedItem]?
    // This web takes links in announcements (`nil`: an older one).
    var links: Bool? = nil
    // Whose lessons an announcement can open; only for those who write them.
    var trainers: [TrainerInfo]? = nil

    var plannedItems: [PlannedItem] {
        planned ?? upcoming.map {
            PlannedItem(title: $0.title, from: $0.from, to: $0.to, label: $0.eventType == "seminar" ? "Seminář" : "Soustředění")
        }
    }
}
