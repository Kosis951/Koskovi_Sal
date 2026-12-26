import ActivityKit
import Foundation

// The competition day of the couples a trainer follows, on the lock screen
// and in the Dynamic Island. The web starts, updates and ends it through
// Apple (push-to-start), so the names here must stay as the relay sends them
// (nas/push-relay/relay/server.mjs: cleanActivity).
struct CompetitionActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        // Categories over / all of the followed couples' today.
        var done: Int
        var total: Int
        // The latest result, or what is on.
        var headline: String
        // "STT Junioři II C · Jan & Eva: Finále · 2. místo"
        var lines: [String]
    }

    // ČSTS event id.
    var eventId: Int
    var title: String
    var city: String
}
