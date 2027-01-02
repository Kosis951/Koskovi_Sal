import SwiftUI

@main
struct KoskoviSalApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var session = SessionModel()
    @State private var push = PushModel.shared
    @AppStorage(Appearance.storageKey) private var appearance = Appearance.system.rawValue

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(session)
                .environment(push)
                .tint(Theme.accent)
                .preferredColorScheme(Appearance(rawValue: appearance)?.scheme)
                .onAppear { Appearance.apply(Appearance(rawValue: appearance) ?? .system) }
                .onChange(of: appearance) { _, value in Appearance.apply(Appearance(rawValue: value) ?? .system) }
                .task { await session.refresh() }
                // The link of a couple without an account, or a trainer's one,
                // from the web.
                .onOpenURL { url in
                    if CampModel.shared.openGuest(url) { return }
                    guard let token = TrainerAccess.token(in: url.absoluteString) else { return }
                    Task { await TrainerAccess.shared.open(token, session: session) }
                }
        }
    }
}

struct RootView: View {
    @Environment(SessionModel.self) private var session
    @Environment(PushModel.self) private var push
    @Environment(\.scenePhase) private var scenePhase
    @State private var schedule = ScheduleModel()
    @State private var info = InfoModel.shared
    @State private var navigation = AppNavigation.shared
    @State private var trainer = TrainerAccess.shared
    @State private var tickets = TicketsModel.shared

    var body: some View {
        // A trainer with a link and no account has only their lessons here.
        if trainer.isOnly, !session.isSignedIn, let token = trainer.tokens.first {
            TrainerOnlyView(token: token)
        } else {
            tabs
        }
    }

    private var tabs: some View {
        TabView(selection: $navigation.tab) {
            CalendarScreen()
                .tabItem { Label("Kalendář", systemImage: "calendar") }
                .tag(AppTab.calendar)

            // The club's trainers and the visiting trainer's schedule.
            LessonsHub(schedule: schedule)
                .tabItem { Label("Lekce", systemImage: "figure.dance") }
                .tag(AppTab.lessons)

            InfoScreen()
                .tabItem {
                    Label(session.seesNews ? "Info" : "Soustředění", systemImage: session.seesNews ? "megaphone" : "tent")
                }
                .badge(info.unread)
                .tag(AppTab.info)

            if session.canAdminister {
                AdminScreen()
                    .tabItem { Label("Správa", systemImage: "gearshape.2") }
                    .badge(tickets.staffUnread)
                    .tag(AppTab.admin)
            }

            AccountScreen()
                .tabItem { Label("Účet", systemImage: "person.crop.circle") }
                .badge(tickets.unread)
                .tag(AppTab.account)
        }
        .task { await schedule.load() }
        .task { await info.load() }
        .task { await CampModel.shared.load() }
        .task { await AppUpdate.shared.check() }
        .task { await tickets.load() }
        .task {
            // For the previews: the guide at the step about Demo.part.
            if Demo.opens == "tour" { TourModel.shared.start(at: Demo.part.flatMap { TourTarget(rawValue: $0) }) }
        }
        .overlay(alignment: .bottom) { AppUpdateBar().ignoresSafeArea(.keyboard) }
        // What's new, once after an update.
        .modifier(HelpOnUpdate())
        .sheet(item: $trainer.opened) { TrainerPlanSheet(token: $0.id) }
        .sheet(item: $navigation.openedTicket, onDismiss: { Task { await tickets.load() } }) { TicketChatView(id: $0.id).id($0.id) }
        .sheet(isPresented: $navigation.isShowingMails) {
            NavigationStack {
                AdminMailsView()
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Hotovo") { navigation.isShowingMails = false }
                        }
                    }
            }
        }
        // Pulling any screen down also checks the account and whether the
        // visiting trainer's schedule was published.
        .environment(\.refreshApp, refreshApp)
        .onAppear(perform: Keyboard.installTapToHide)
        .onChange(of: navigation.tab) { Keyboard.hide() }
        // The phone's notifications follow the signed-in account (own lessons).
        .onChange(of: session.username) {
            Task { await push.accountChanged() }
            // Announcements and camps for members only.
            Task { await info.load() }
            Task { await CampModel.shared.load() }
            Task { await PersonalCalendarModel.shared.load(isSignedIn: session.isSignedIn) }
            Task { await tickets.load() }
        }
        // The guide switches the tabs as it goes.
        .onChange(of: TourModel.shared.index) {
            if let step = TourModel.shared.step {
                navigation.lessonsSection = step.lessons ?? navigation.lessonsSection
                navigation.tab = step.tab
            }
        }
        // It shows a made-up schedule and info, then the real ones again.
        .onChange(of: TourModel.shared.isActive) {
            if !TourModel.shared.isActive {
                navigation.lessonsSection = nil
            }
            Task { await schedule.load() }
            Task { await info.load() }
        }
        // A schedule published while the app was away shows up without a restart.
        .onChange(of: scenePhase) {
            if scenePhase == .active {
                Keyboard.installTapToHide()
                Task { await schedule.load() }
                Task { await info.load() }
                Task { await CampModel.shared.load() }
                Task { await AppUpdate.shared.check() }
                Task { await tickets.load() }
            }
        }
    }

    private func refreshApp() async {
        async let account: Void = session.refresh()
        async let published: Void = schedule.load()
        async let news: Void = info.load()
        async let camps: Void = CampModel.shared.load()
        async let chats: Void = tickets.load()
        _ = await (account, published, news, camps, chats)
    }
}

extension EnvironmentValues {
    @Entry var refreshApp: @MainActor () async -> Void = {}
}
