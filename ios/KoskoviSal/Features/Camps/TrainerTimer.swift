import ActivityKit
import Observation
import SwiftUI
import UserNotifications

// What goes on in the trainer's day until when: a lesson, seminar or break, or
// the wait for the next one (the same as trainer-timer.ts on the web).
struct TimerStep: Hashable {
    let from: Date
    let until: Date
    let isRunning: Bool
    let kind: ScheduleRowKind
    let title: String
    // "09:00–09:45"
    let time: String

    static func of(_ day: ScheduleDay) -> [TimerStep] {
        guard let key = day.dateKey, let noon = Dates.date(key) else { return [] }
        var blocks: [(kind: ScheduleRowKind, title: String, start: String, end: String)] = []

        for row in day.rows where row.kind != .note {
            guard let start = row.start, let end = row.end else { continue }
            // Two lessons of the same couple in a row are one.
            if let last = blocks.last, row.kind == .lesson, last.kind == .lesson, last.title == row.label, last.end == start {
                blocks[blocks.count - 1].end = end
            } else {
                blocks.append((row.kind, row.label, start, end))
            }
        }

        func date(_ time: String) -> Date {
            let minutes = Dates.minutes(time)
            return Dates.calendar.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: noon) ?? noon
        }

        var steps: [TimerStep] = []
        for (index, block) in blocks.enumerated() {
            let from = date(block.start)
            let end = date(block.end)
            let until = index + 1 < blocks.count ? min(end, date(blocks[index + 1].start)) : end
            // The countdown to the first one starts an hour before.
            let before = index > 0 ? date(blocks[index - 1].end) : from.addingTimeInterval(-60 * 60)
            let time = "\(block.start)–\(block.end)"
            if before < from {
                steps.append(TimerStep(from: before, until: from, isRunning: false, kind: block.kind, title: block.title, time: time))
            }
            steps.append(TimerStep(from: from, until: until, isRunning: true, kind: block.kind, title: block.title, time: time))
        }
        return steps
    }

    // What the notification says when `last` ends and `next` starts.
    static func change(from last: TimerStep?, to next: TimerStep?) -> (title: String, body: String)? {
        let ended = last?.isRunning == true ? last : nil
        let wasLesson = ended?.kind == .lesson

        guard let next else {
            return wasLesson ? ("Konec lekce", "\(ended?.title ?? ""). Dnes už nic dalšího nemáš.") : nil
        }
        if !next.isRunning {
            // The countdown to the first one only.
            guard let ended else { return nil }
            return (wasLesson ? "Konec lekce" : "Konec: \(ended.title)", "Další v \(next.time.prefix(5)): \(next.title)")
        }
        if next.kind == .lesson {
            return wasLesson
                ? ("Konec lekce, další: \(next.title)", "\(next.time). Skončila lekce: \(ended?.title ?? "").")
                : ("Začíná lekce: \(next.title)", next.time)
        }
        return (wasLesson ? "Konec lekce, teď: \(next.title)" : "Začíná: \(next.title)", next.time)
    }
}

// The countdown and the notifications for a trainer at a camp. The phone plans
// the notifications itself, so they come without an account and offline.
@MainActor
@Observable
final class TrainerTimer {
    static let shared = TrainerTimer()

    private static let mutedKey = "trainer.muted"
    private static let prefix = "trainer|"
    // iOS keeps 64 planned notifications of one app.
    private static let maxPlanned = 50

    // The links whose countdown is switched off.
    private(set) var muted = Set(UserDefaults.standard.stringArray(forKey: TrainerTimer.mutedKey) ?? [])
    // Notifications are off in the phone's settings.
    private(set) var isDenied = false

    private var days: [String: (schedule: TrainerSchedule, days: [ScheduleDay])] = [:]
    // Every link of this person; the others are cleared. nil: not known yet.
    private var known: Set<String>?
    private var work: Task<Void, Never>?
    private var watched: Set<String> = []

    func isOn(_ token: String) -> Bool { !muted.contains(token) }

    func set(_ token: String, on: Bool) {
        if on { muted.remove(token) } else { muted.insert(token) }
        UserDefaults.standard.set(Array(muted), forKey: Self.mutedKey)
        if on { Task { await ask(); refresh() } } else { refresh() }
    }

    func show(_ token: String, _ schedule: TrainerSchedule) {
        guard !Demo.isOn, !TourModel.shared.isActive else { return }
        days[token] = (schedule, schedule.scheduleDays)
        refresh()
    }

    func keep(_ tokens: [String]) {
        known = Set(tokens)
        days = days.filter { tokens.contains($0.key) }
        refresh()
    }

    // Asked for when the trainer opens their lessons.
    func ask() async {
        let center = UNUserNotificationCenter.current()
        if await center.notificationSettings().authorizationStatus == .notDetermined {
            _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
        }
        isDenied = await center.notificationSettings().authorizationStatus == .denied
    }

    // Several changes at once are one job.
    private func refresh() {
        work?.cancel()
        work = Task {
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return }
            await plan()
            guard !Task.isCancelled else { return }
            await countDown()
        }
    }

    // What this app knows enough about to change it.
    private func isOurs(_ token: String) -> Bool {
        days[token] != nil || known?.contains(token) == false || muted.contains(token)
    }

    private func plan() async {
        let center = UNUserNotificationCenter.current()
        let planned = await center.pendingNotificationRequests()
            .map(\.identifier)
            .filter { $0.hasPrefix(Self.prefix) && isOurs(String($0.split(separator: "|")[1])) }
        let now = Date()
        var requests: [(date: Date, request: UNNotificationRequest)] = []

        for (token, item) in days where isOn(token) {
            for day in item.days {
                let steps = TimerStep.of(day)
                for index in 0...steps.count where !steps.isEmpty {
                    let last = index > 0 ? steps[index - 1] : nil
                    let next = index < steps.count ? steps[index] : nil
                    guard let date = next?.from ?? last?.until, date > now, let text = TimerStep.change(from: last, to: next) else { continue }
                    let content = UNMutableNotificationContent()
                    content.title = text.title
                    content.body = text.body
                    content.sound = .default
                    content.threadIdentifier = "trainer"
                    content.userInfo = ["url": "/soustredeni/trener/\(token)"]
                    var parts = Dates.calendar.dateComponents([.year, .month, .day, .hour, .minute], from: date)
                    parts.timeZone = Dates.prague
                    requests.append((date, UNNotificationRequest(
                        identifier: "\(Self.prefix)\(token)|\(Int(date.timeIntervalSince1970))",
                        content: content,
                        trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
                    )))
                }
            }
        }

        guard !Task.isCancelled else { return }
        center.removePendingNotificationRequests(withIdentifiers: planned)
        for item in requests.sorted(by: { $0.date < $1.date }).prefix(Self.maxPlanned) {
            // A newer plan does it all again.
            guard !Task.isCancelled else { return }
            try? await center.add(item.request)
        }
    }

    // --- The lock screen and the Dynamic Island ---

    private func countDown() async {
        let now = Date()
        var chosen: (token: String, schedule: TrainerSchedule, state: TrainerLessonAttributes.ContentState, until: Date)?

        for (token, item) in days.sorted(by: { $0.key < $1.key }) where isOn(token) && chosen == nil {
            let steps = item.days.first { $0.dateKey == Dates.todayKey() }.map(TimerStep.of) ?? []
            guard let index = steps.firstIndex(where: { $0.from <= now && now < $0.until }) else { continue }
            let step = steps[index]
            let next = index + 1 < steps.count ? steps[index + 1] : nil
            chosen = (token, item.schedule, TrainerLessonAttributes.ContentState(
                done: step.isRunning ? 1 : 0,
                headline: step.title,
                lines: [
                    step.time,
                    String(Int(step.until.timeIntervalSince1970)),
                    next?.title ?? "",
                    next.map { "\($0.isRunning ? 1 : 0)|\($0.time)|\(Int($0.until.timeIntervalSince1970))" } ?? "",
                ],
                total: 0
            ), step.until)
        }

        let isOpen = UIApplication.shared.applicationState == .active
        var isRunning = false

        for activity in Activity<TrainerLessonAttributes>.activities {
            let link = activity.attributes.link
            // iOS ends it after eight hours, so a new one takes over in time.
            let isOld = now.timeIntervalSince1970 - activity.attributes.startedAt > 4 * 60 * 60
            let isLive = activity.activityState == .active || activity.activityState == .stale

            if let chosen, chosen.token == link, isLive, !(isOld && isOpen), !isRunning {
                isRunning = true
                await activity.update(ActivityContent(state: chosen.state, staleDate: chosen.until))
                watch(activity)
            } else if chosen != nil || isOurs(link) {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }

        guard let chosen, !isRunning, isOpen, !Task.isCancelled, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let activity = try? Activity.request(
            attributes: TrainerLessonAttributes(
                trainer: chosen.schedule.trainer,
                camp: chosen.schedule.camp.title,
                link: chosen.token,
                startedAt: now.timeIntervalSince1970
            ),
            content: ActivityContent(state: chosen.state, staleDate: chosen.until),
            pushType: .token
        )
        if let activity { watch(activity) }
    }

    // Its token goes to the web, which moves it on to the next couple.
    private func watch(_ activity: Activity<TrainerLessonAttributes>) {
        guard watched.insert(activity.id).inserted else { return }
        let link = activity.attributes.link
        Task {
            for await data in activity.pushTokenUpdates {
                let hex = data.map { String(format: "%02x", $0) }.joined()
                _ = try? await API.send(
                    "POST",
                    "/api/soustredeni/trener/\(API.segment(link))/odpocet",
                    body: ["token": hex],
                    as: Empty.self
                )
            }
        }
    }
}

// The lesson under way in the trainer's plan, with the time left.
struct TrainerNowCard: View {
    let steps: [TimerStep]

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            if let index = steps.firstIndex(where: { $0.from <= context.date && context.date < $0.until }) {
                let step = steps[index]
                let next = index + 1 < steps.count ? steps[index + 1] : nil

                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(step.isRunning ? "Právě teď" : "Další")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.inkMuted)
                        Spacer()
                        Text(step.isRunning ? "končí za" : "začíná za")
                            .font(.subheadline)
                            .foregroundStyle(Theme.inkMuted)
                    }
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text(step.title).font(.title3.weight(.bold)).foregroundStyle(Theme.ink)
                        Spacer(minLength: 0)
                        Text(left(step.until.timeIntervalSince(context.date)))
                            .font(.title.weight(.heavy))
                            .monospacedDigit()
                            .foregroundStyle(Theme.accent)
                    }
                    Text(note(step, next)).font(.footnote).foregroundStyle(Theme.inkMuted)
                }
                .card()
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func note(_ step: TimerStep, _ next: TimerStep?) -> String {
        guard step.isRunning else { return step.time }
        return "\(step.time) · " + (next.map { "potom \($0.title)" } ?? "poslední na dnešek")
    }

    private func left(_ seconds: TimeInterval) -> String {
        let total = Int(seconds.rounded(.up))
        return total >= 3600
            ? String(format: "%d:%02d:%02d", total / 3600, total / 60 % 60, total % 60)
            : String(format: "%d:%02d", total / 60, total % 60)
    }
}

// The switch for one timetable.
struct TrainerTimerCard: View {
    let token: String
    private var timer: TrainerTimer { TrainerTimer.shared }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle(isOn: Binding(get: { timer.isOn(token) }, set: { timer.set(token, on: $0) })) {
                Text("Odpočet a upozornění na konec lekce").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
            }
            .tint(Theme.accent)
            FieldNote(text: timer.isOn(token) && timer.isDenied
                ? "Upozornění jsou pro aplikaci vypnutá. Zapni je v nastavení telefonu: Nastavení → TK Koškovi → Oznámení."
                : "Když lekce skončí, telefon tě upozorní, kdo jde další. Odpočet na zamčené obrazovce se spustí, když aplikaci v den lekcí otevřeš. Po změně rozpisu ji taky otevři, ať se načte nový.")
        }
        .card()
    }
}
