import Observation
import SwiftUI

enum AppTab: Hashable {
    case calendar, lessons, info, admin, account
}

// Lekce holds the club's trainers and the visiting trainer's schedule.
enum LessonsSection: String {
    case trainers, schedule
}

// Which tab is open, so notifications and links inside the app can switch it.
@MainActor
@Observable
final class AppNavigation {
    static let shared = AppNavigation()

    var tab: AppTab = Demo.tab ?? .calendar
    // nil until somebody chooses: the trainers for signed-in people, the
    // public schedule for the others.
    var lessonsSection: LessonsSection? = Demo.opensSchedule ? .schedule : nil

    func openLessons(_ section: LessonsSection) {
        lessonsSection = section
        tab = .lessons
    }

    // A web address from a notification ("/rozpis", "/info"…).
    func open(_ path: String) {
        if path.hasPrefix("/rozpis") {
            openLessons(.schedule)
        } else if path.hasPrefix("/lekce") {
            openLessons(.trainers)
        } else if path.hasPrefix("/info") {
            tab = .info
        } else if path.hasPrefix("/profil") {
            tab = .account
        } else {
            tab = .calendar
        }
    }
}

// The Lekce tab.
struct LessonsHub: View {
    let schedule: ScheduleModel
    @Environment(SessionModel.self) private var session

    var body: some View {
        if LessonsSwitcher.current(for: session) == .trainers {
            LessonsScreen()
        } else {
            ScheduleScreen(model: schedule)
        }
    }
}

// Under the header of both screens; an account without lessons has only the
// schedule, so there is nothing to switch.
struct LessonsSwitcher: View {
    @Environment(SessionModel.self) private var session

    static func current(for session: SessionModel) -> LessonsSection {
        guard session.seesLessons else { return .schedule }
        return AppNavigation.shared.lessonsSection ?? (session.isSignedIn ? .trainers : .schedule)
    }

    var body: some View {
        if session.seesLessons {
            ChoicePills(
                options: [(LessonsSection.trainers.rawValue, "Trenéři"), (LessonsSection.schedule.rawValue, "Externí trenér")],
                selection: Binding(
                    get: { Self.current(for: session).rawValue },
                    set: { AppNavigation.shared.lessonsSection = LessonsSection(rawValue: $0) }
                )
            )
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(Theme.page.opacity(0.97))
        }
    }
}
