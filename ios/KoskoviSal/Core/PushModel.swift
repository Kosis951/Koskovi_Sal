import ActivityKit
import Foundation
import Observation
import UIKit
import UserNotifications

// What the device is subscribed to, as on the web: "hall" (the hall is taken
// today, trainings cancelled), "cleanup" (the hall waits for cleanup) and
// "lessons" (an hour before the account's own lesson in the schedule, with a
// countdown on the lock screen and in the Dynamic Island), "news" (the club's
// announcements in Info).
enum PushTopic: String, CaseIterable, Identifiable {
    case news, lessons, hall, cleanup, market, results

    var id: String { rawValue }

    var title: String {
        switch self {
        case .news: return "Oznámení klubu"
        case .lessons: return "Moje lekce a společné bloky (hodinu předem)"
        case .hall: return "Obsazený sál a zrušené tréninky"
        case .cleanup: return "Sál čeká na úklid"
        case .market: return "Burza lekcí"
        case .results: return "Výsledky soutěží (páry z klubu)"
        }
    }
}

@MainActor
@Observable
final class PushModel {
    static let shared = PushModel()

    private struct Status: Decodable {
        let available: Bool?
        let subscribed: Bool
        let topics: [String]
    }

    private static let topicsKey = "push.topics"
    private static let newsAddedKey = "push.newsAdded"

    private(set) var token: String?
    // Apple's token for starting the lesson countdown from the server.
    private(set) var liveToken: String?
    private var isWatchingLiveToken = false
    // The same for the competition day of the couples a trainer follows.
    private(set) var competitionLiveToken: String?
    private(set) var topics: Set<PushTopic>
    private(set) var isAuthorized = false
    private(set) var isBusy = false
    private(set) var isAvailable = true
    var message: String?

    private init() {
        let saved = UserDefaults.standard.stringArray(forKey: Self.topicsKey) ?? []
        var chosen = Set(saved.compactMap(PushTopic.init(rawValue:)))

        // Whoever had notifications on before announcements existed gets them
        // too (once; they can be switched off).
        if !UserDefaults.standard.bool(forKey: Self.newsAddedKey) {
            if !chosen.isEmpty && !Demo.isOn {
                chosen.insert(.news)
                UserDefaults.standard.set(chosen.map(\.rawValue).sorted(), forKey: Self.topicsKey)
            }
            UserDefaults.standard.set(true, forKey: Self.newsAddedKey)
        }

        topics = Demo.isOn ? [.hall] : chosen
    }

    // On launch: when notifications are allowed, get a fresh token (Apple may
    // change it) and keep the server's topics in step.
    func registerIfAllowed() async {
        if Demo.isOn { return }

        let settings = await UNUserNotificationCenter.current().notificationSettings()
        isAuthorized = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional

        if isAuthorized && !topics.isEmpty {
            UIApplication.shared.registerForRemoteNotifications()
        }

        watchLiveToken()
    }

    // The signed-in account changed: the server links the phone to it (for
    // reminders of the account's own lessons).
    func accountChanged() async {
        if token != nil && !topics.isEmpty {
            await sync(test: false)
        }
    }

    private func watchLiveToken() {
        guard #available(iOS 17.2, *), !isWatchingLiveToken else { return }
        isWatchingLiveToken = true

        Task {
            for await data in Activity<CompetitionActivityAttributes>.pushToStartTokenUpdates {
                let hex = data.map { String(format: "%02x", $0) }.joined()
                guard hex != competitionLiveToken else { continue }
                competitionLiveToken = hex
                if token != nil && !topics.isEmpty {
                    await sync(test: false)
                }
            }
        }

        // Each competition day the web starts: its token, so the web can
        // update it with results and end it.
        Task {
            for activity in Activity<CompetitionActivityAttributes>.activities {
                watchCompetitionActivity(activity)
            }
            for await activity in Activity<CompetitionActivityAttributes>.activityUpdates {
                watchCompetitionActivity(activity)
            }
        }

        Task {
            for await data in Activity<LessonActivityAttributes>.pushToStartTokenUpdates {
                let hex = data.map { String(format: "%02x", $0) }.joined()
                guard hex != liveToken else { continue }
                liveToken = hex
                if token != nil && topics.contains(.lessons) {
                    await sync(test: false)
                }
            }
        }
    }

    private func watchCompetitionActivity(_ activity: Activity<CompetitionActivityAttributes>) {
        let eventId = activity.attributes.eventId
        Task {
            for await data in activity.pushTokenUpdates {
                let hex = data.map { String(format: "%02x", $0) }.joined()
                _ = try? await API.send(
                    "POST",
                    "/api/souteze/aktivita",
                    body: ["eventId": eventId, "token": hex],
                    as: Empty.self
                )
            }
        }
    }

    func didReceive(token: String) async {
        self.token = token
        await sync(test: false)
    }

    func set(_ topic: PushTopic, enabled: Bool) async {
        if enabled {
            topics.insert(topic)
        } else {
            topics.remove(topic)
        }

        UserDefaults.standard.set(topics.map(\.rawValue).sorted(), forKey: Self.topicsKey)

        if enabled && !isAuthorized {
            let granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
            isAuthorized = granted

            if !granted {
                topics.remove(topic)
                UserDefaults.standard.set(topics.map(\.rawValue).sorted(), forKey: Self.topicsKey)
                message = "Upozornění jsou pro aplikaci vypnutá. Zapni je v nastavení telefonu: Nastavení → TK Koškovi → Oznámení."
                return
            }
        }

        if token == nil {
            if !topics.isEmpty {
                UIApplication.shared.registerForRemoteNotifications()
            }
            return
        }

        await sync(test: false)
    }

    func sendTest() async {
        await sync(test: true)
    }

    private func sync(test: Bool) async {
        guard let token else { return }

        isBusy = true
        defer { isBusy = false }

        var body: [String: Any] = [
            "known": PushTopic.allCases.map(\.rawValue),
            "platform": "ios",
            "test": test,
            "token": token,
            "topics": topics.map(\.rawValue),
        ]
        if let liveToken {
            body["liveToken"] = liveToken
        }
        if let competitionLiveToken {
            body["cstsLiveToken"] = competitionLiveToken
        }

        do {
            _ = try await API.send("POST", "/api/push/native", body: body, as: Empty.self)
            isAvailable = true
            message = test ? "Zkušební upozornění je na cestě." : nil
        } catch {
            if case APIError.server(let text) = error, text.contains("nejsou na serveru zapnutá") {
                isAvailable = false
            }
            message = error.localizedDescription
        }
    }
}
