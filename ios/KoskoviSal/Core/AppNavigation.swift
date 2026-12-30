import Observation
import SwiftUI

enum AppTab: Hashable {
    case calendar, lessons, info, admin, account
}

// Lekce holds the club's trainers and the visiting trainer's schedule.
enum LessonsSection: String {
    case trainers, schedule, market

    var label: String {
        switch self {
        case .trainers: return "Trenéři"
        case .schedule: return "Externí trenér"
        case .market: return "Burza"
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

    // The camp whose registration Info should open, or one's own registration
    // (by its token).
    var pendingCamp: String?
    var pendingRegistration: String?
    // The camp whose published timetable Info should open.
    var pendingTimetable: String?

    // The trainer whose lessons Lekce should open.
    var pendingTrainer: String?

    // The problem or idea whose chat is open over the app.
    var openedTicket: TicketLink?
    // Správa → Maily over the app, from a notification.
    var isShowingMails = false

    func openTrainer(_ trainer: String) {
        pendingTrainer = trainer
        openLessons(.trainers)
    }

    func openLessons(_ section: LessonsSection) {
        lessonsSection = section
        tab = .lessons
    }

    // A web address from a notification ("/rozpis", "/info"…).
    func open(_ path: String) {
        // "/profil?zprava=<id>" for its sender, "/admin/napady?zprava=<id>" for
        // the managers.
        if let id = URLComponents(string: path)?.queryItems?.first(where: { $0.name == "zprava" })?.value, !id.isEmpty {
            openedTicket = TicketLink(id: id)
        }
        if path.hasPrefix("/burza-lekci") {
            openLessons(.market)
        } else if path.hasPrefix("/rozpis") {
            openLessons(.schedule)
        } else if path.hasPrefix("/lekce") {
            // "/lekce/<trainer>"
            let parts = path.split(separator: "/").map(String.init)
            if parts.count == 2 { pendingTrainer = parts[1].removingPercentEncoding }
            openLessons(.trainers)
        } else if path.hasPrefix("/soustredeni") {
            // "/soustredeni/<id>", "/soustredeni/<id>/rozpis",
            // "/soustredeni/platba/<token>" or "/soustredeni/trener/<token>"
            let parts = path.split(separator: "/").map(String.init)
            if parts.count == 2 { pendingCamp = parts[1] }
            if parts.count == 3, parts[2] == "rozpis" { pendingTimetable = parts[1] }
            if parts.count == 3, parts[1] == "platba" { pendingRegistration = parts[2] }
            if parts.count == 3, parts[1] == "trener" { TrainerAccess.shared.opened = TrainerToken(id: parts[2]) }
            tab = .info
        } else if path.hasPrefix("/info") {
            tab = .info
        } else if path.hasPrefix("/profil") {
            tab = .account
        } else if path.hasPrefix("/admin") {
            // They open over whatever is there; Správa may not be loaded yet.
            if path.hasPrefix("/admin/maily") { isShowingMails = true }
            return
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
        case .market: LessonMarketScreen()
        }
    }
}

// Under the header of these screens, when there is something to switch (an
// account without lessons does not have the trainers).
struct LessonsSwitcher: View {
    @Environment(SessionModel.self) private var session

    static func sections(for session: SessionModel) -> [LessonsSection] {
        (session.seesLessons ? [.trainers] : []) + [.schedule] +
            (session.isSignedIn && session.seesLessons ? [.market] : [])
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
