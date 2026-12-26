import Foundation
import Observation

@MainActor
@Observable
final class SessionModel {
    private(set) var info: SessionInfo?
    private(set) var isChecking = false

    var isSignedIn: Bool { info?.authenticated == true }
    var role: Role? { info?.role.flatMap(Role.init(rawValue:)) }
    var permissions: Permissions { info?.permissions ?? Permissions.preset(role) }
    var hasTrainerRequest: Bool { info?.trainerRequest == "pending" }

    // What the account may do (permissions.ts on the web; the server checks it).
    var canManageHall: Bool { isSignedIn && permissions.hall == "all" }
    var canAddHallEvents: Bool { isSignedIn && permissions.hall != "view" }
    var seesLessons: Bool { !isSignedIn || permissions.lessons != "none" }
    // Those here only for a camp see the camps instead of Info.
    var seesNews: Bool { !isSignedIn || permissions.news != "none" }
    var canEditSchedule: Bool { isSignedIn && permissions.schedule == "edit" }
    var canEditNews: Bool { isSignedIn && permissions.news == "edit" }
    var canManageCamps: Bool { isSignedIn && permissions.camps == "manage" }
    var canManageUsers: Bool { isSignedIn && permissions.users == "manage" }
    var canSeeStats: Bool { isSignedIn && permissions.stats == "view" }
    var canAdminister: Bool { canManageHall || canEditSchedule || canManageCamps || canManageUsers || canSeeStats }
    var username: String? { info?.username }
    var displayName: String { info?.displayName ?? info?.username ?? "" }
    var scheduleName: String? {
        guard let name = info?.scheduleName?.trimmingCharacters(in: .whitespaces), !name.isEmpty else { return nil }
        return name
    }

    func refresh() async {
        if Demo.isOn {
            info = Demo.session
            return
        }

        isChecking = true
        defer { isChecking = false }

        if let info = try? await API.get("/api/auth/session", as: SessionInfo.self) {
            self.info = info
        }
    }

    func signIn(username: String, password: String) async throws {
        _ = try await API.send(
            "POST",
            "/api/auth/login",
            body: ["password": password, "username": username],
            as: Empty.self
        )
        await refresh()
    }

    func signOut() async {
        _ = try? await API.send("POST", "/api/auth/logout", as: Empty.self)

        // The cookie goes away even when the server could not be reached.
        let storage = HTTPCookieStorage.shared
        for cookie in storage.cookies(for: AppConfig.baseURL) ?? [] {
            storage.deleteCookie(cookie)
        }

        info = SessionInfo(authenticated: false, displayName: nil, role: nil, username: nil)
    }

    // Trainers may change only what they added themselves; trainings are
    // changed by hall managers only.
    func canEdit(_ booking: Booking) -> Bool {
        guard canAddHallEvents else { return false }
        if canManageHall { return true }
        guard !booking.isTraining, let createdBy = booking.createdBy, let username else { return false }
        return createdBy.compare(username, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame
    }
}
