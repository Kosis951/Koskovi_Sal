import Observation
import SwiftUI

enum AppTab: Hashable {
    case calendar, lessons, info, admin, account
}

// Lekce holds the club's trainers, the visiting trainer's schedule and, when
// there are some, the training camps.
enum LessonsSection: String {
    case trainers, schedule, camps

    var label: String {
        switch self {
        case .trainers: return "Trenéři"
        case .schedule: return "Externí trenér"
        case .camps: return "Soustředění"
        }
    }
}

// Which tab is open, so notifications and links inside the app can switch it.
@MainActor
@Observable
final class AppNavigation {
    static let shared = AppNavigation()

    var tab: AppTab = Demo.tab ?? .calendar
    // nil until somebody chooses: the trainers for signed-in people, the
    // public schedule for the others.
    var lessonsSection: LessonsSection? = Demo.lessonsSection

    // The camp to open once the camps are on the screen.
    var pendingCamp: String?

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
        } else if path.hasPrefix("/soustredeni") {
            let rest = path.dropFirst("/soustredeni".count).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            pendingCamp = rest.isEmpty || rest.contains("/") ? nil : rest
            openLessons(.camps)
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
        switch LessonsSwitcher.current(for: session) {
        case .trainers: LessonsScreen()
        case .schedule: ScheduleScreen(model: schedule)
        case .camps: CampsScreen()
        }
    }
}

// Under the header of these screens, when there is something to switch (an
// account without lessons does not have the trainers).
struct LessonsSwitcher: View {
    @Environment(SessionModel.self) private var session

    static func sections(for session: SessionModel) -> [LessonsSection] {
        (session.seesLessons ? [.trainers] : []) + [.schedule] + (CampModel.shared.isVisible ? [.camps] : [])
    }

    static func current(for session: SessionModel) -> LessonsSection {
        let sections = sections(for: session)
        if let chosen = AppNavigation.shared.lessonsSection, sections.contains(chosen) { return chosen }
        return session.isSignedIn && session.seesLessons ? .trainers : .schedule
    }

    var body: some View {
        let sections = Self.sections(for: session)

        if sections.count > 1 {
            ChoicePills(
                options: sections.map { ($0.rawValue, $0.label) },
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
