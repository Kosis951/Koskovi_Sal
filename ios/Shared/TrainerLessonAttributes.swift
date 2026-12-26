import ActivityKit
import Foundation

// The countdown of a camp trainer's lessons on the lock screen and in the
// Dynamic Island: whose lesson it is, how long it lasts and who comes next.
// The app starts it (TrainerTimer.swift), the web moves it on
// (src/lib/trainer-timer.ts) through the relay, which passes only these four
// fields.
struct TrainerLessonAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        // 1: under way, 0: the wait for it.
        var done: Int
        var headline: String
        // Time, until (Unix seconds), the next title, "under way|time|until"
        // of the next.
        var lines: [String]
        var total: Int
    }

    var trainer: String
    var camp: String
    // The trainer's link, for the server.
    var link: String
    var startedAt: Double
}

extension TrainerLessonAttributes.ContentState {
    struct Step {
        let isRunning: Bool
        let time: String
        let title: String
        let until: Date
    }

    var current: Step? {
        guard lines.count > 1, let until = Double(lines[1]), !headline.isEmpty else { return nil }
        return Step(isRunning: done == 1, time: lines[0], title: headline, until: Date(timeIntervalSince1970: until))
    }

    var next: Step? {
        guard lines.count > 3, !lines[2].isEmpty else { return nil }
        let parts = lines[3].split(separator: "|").map(String.init)
        guard parts.count == 3, let until = Double(parts[2]) else { return nil }
        return Step(isRunning: parts[0] == "1", time: parts[1], title: lines[2], until: Date(timeIntervalSince1970: until))
    }
}
