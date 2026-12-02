import Foundation

// The couple's training diary as the web sends it (diary.ts), for the iPhone
// and the Mac.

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
