import Foundation
import Observation

enum MacSection: String, CaseIterable, Identifiable {
    case hall, schedule, info, diary, lessons, camps, admin, account

    var id: String { rawValue }

    var title: String {
        switch self {
        case .hall: return "Kalendář sálu"
        case .schedule: return "Rozpis"
        case .info: return "Info"
        case .diary: return "Deník"
        case .lessons: return "Lekce s trenéry"
        case .camps: return "Soustředění"
        case .admin: return "Správa"
        case .account: return "Účet"
        }
    }

    var icon: String {
        switch self {
        case .hall: return "calendar"
        case .schedule: return "list.bullet.rectangle"
        case .info: return "megaphone"
        case .diary: return "book.closed"
        case .lessons: return "figure.dance"
        case .camps: return "tent"
        case .admin: return "gearshape.2"
        case .account: return "person.crop.circle"
        }
    }
}

// Everything the Mac app shows, from the web's API (as the iPhone app), or
// made-up data for the screenshots (-demo).
@MainActor
@Observable
final class MacStore {
    static let isDemo = ProcessInfo.processInfo.arguments.contains("-demo")

    var section: MacSection = .hall
    private(set) var session: SessionInfo?
    private(set) var bookings: [Booking] = []
    private(set) var openingHours: [OpeningHours] = []
    private(set) var cancellations: [CancellationNotice] = []
    private(set) var info: InfoOverview?
    private(set) var schedule: PublicScheduleResponse?
    // The published schedules, one per trainer, and their days.
    private(set) var scheduleEntries: [ScheduleEntry] = []
    private var scheduleParsed: [Int: [ScheduleDay]] = [:]
    var scheduleID: Int?
    var selectedSchedule: ScheduleEntry? { scheduleEntries.first { $0.id == scheduleID } ?? scheduleEntries.first }
    var scheduleDays: [ScheduleDay] { selectedSchedule.flatMap { scheduleParsed[$0.id] } ?? [] }
    private(set) var diary: Diary?
    var diaryError: String?
    var error: String?

    var isSignedIn: Bool { session?.authenticated == true }
    var displayName: String { session?.displayName ?? session?.username ?? "" }

    init() {
        if let value = Self.argument("-section"), let section = MacSection(rawValue: value) {
            self.section = section
        }
    }

    static func argument(_ name: String) -> String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: name), index + 1 < arguments.count else { return nil }
        return arguments[index + 1]
    }

    func loadAll() async {
        if Self.isDemo {
            session = MacDemo.session
            bookings = MacDemo.bookings
            openingHours = MacDemo.openingHours
            info = MacDemo.info
            setSchedules([ScheduleEntry(id: 0, title: "Externí trenér – Massimo", body: MacDemo.scheduleText, published: true)])
            schedule = nil
            diary = MacDemo.diary
            return
        }

        session = try? await API.get("/api/auth/session", as: SessionInfo.self)
        async let hall: Void = loadHall()
        async let news: Void = loadInfo()
        async let plan: Void = loadSchedule()
        async let book: Void = loadDiary()
        _ = await (hall, news, plan, book)
    }

    func loadHall() async {
        guard !Self.isDemo else { return }
        do {
            let response = try await API.get("/api/availability", as: AvailabilityResponse.self)
            bookings = response.bookings
            openingHours = response.hall?.openingHours ?? []
            cancellations = response.recurringCancellations ?? []
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func loadInfo() async {
        guard !Self.isDemo else { return }
        info = try? await API.get("/api/info", as: InfoOverview.self)
    }

    func loadSchedule() async {
        guard !Self.isDemo else { return }
        if let response = try? await API.get("/api/rozpis", as: PublicScheduleResponse.self) {
            schedule = response
            let published = (response.schedules ?? []).filter(\.published)
            setSchedules(
                !published.isEmpty
                    ? published
                    : response.published ? [ScheduleEntry(id: 0, title: response.title, body: response.body, published: true)] : []
            )
        }
    }

    private func setSchedules(_ entries: [ScheduleEntry]) {
        let today = Dates.todayKey()
        scheduleEntries = entries
        scheduleParsed = Dictionary(uniqueKeysWithValues: entries.map { ($0.id, ScheduleParser.parse($0.body, todayKey: today)) })
        if !entries.contains(where: { $0.id == scheduleID }) {
            scheduleID = entries.first?.id
        }
    }

    func loadDiary() async {
        guard !Self.isDemo else { return }
        guard isSignedIn else {
            diary = nil
            return
        }
        do {
            diary = try await API.get("/api/denik", as: Diary.self)
            diaryError = nil
        } catch {
            diary = nil
            diaryError = error.localizedDescription
        }
    }

    // Changes in the diary; the answer is the whole diary again.
    @discardableResult
    func sendDiary(_ method: String, _ path: String, _ body: [String: Any]?) async -> Bool {
        guard !Self.isDemo else { return true }
        do {
            diary = try await API.send(method, path, body: body, as: Diary.self)
            diaryError = nil
            return true
        } catch {
            diaryError = error.localizedDescription
            return false
        }
    }

    func signIn(username: String, password: String) async throws {
        struct Empty: Decodable {}
        _ = try await API.send("POST", "/api/auth/login", body: ["password": password, "username": username], as: Empty.self)
        await loadAll()
    }

    func signOut() async {
        struct Empty: Decodable {}
        _ = try? await API.send("POST", "/api/auth/logout", as: Empty.self)
        for cookie in HTTPCookieStorage.shared.cookies(for: AppConfig.baseURL) ?? [] {
            HTTPCookieStorage.shared.deleteCookie(cookie)
        }
        session = nil
        diary = nil
        await loadAll()
    }

    func bookings(on day: String) -> [Booking] {
        bookings.filter { $0.date == day }.sorted { $0.start < $1.start }
    }

    func hours(on day: String) -> OpeningHours? {
        openingHours.first { $0.day == Dates.jsWeekday(day) }
    }
}
