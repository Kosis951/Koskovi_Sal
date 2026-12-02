import AppKit
import SwiftUI

@main
struct KoskoviMacApp: App {
    @NSApplicationDelegateAdaptor(SnapshotDelegate.self) private var snapshots
    @State private var store = MacStore()

    var body: some Scene {
        WindowGroup("TK Koškovi") {
            MacRoot()
                .environment(store)
                .frame(minWidth: 980, minHeight: 640)
                .task { await store.loadAll() }
        }
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width: 1280, height: 800)
        .commands {
            CommandGroup(after: .sidebar) {
                ForEach(Array(MacSection.allCases.enumerated()), id: \.element) { index, section in
                    Button(section.title) { store.section = section }
                        .keyboardShortcut(KeyEquivalent(Character(String(index + 1))), modifiers: .command)
                }
            }
            CommandGroup(after: .newItem) {
                Button("Obnovit") { Task { await store.loadAll() } }
                    .keyboardShortcut("r", modifiers: .command)
            }
        }
    }
}

// The window: the club's coloured sidebar and the chosen section.
struct MacRoot: View {
    @Environment(MacStore.self) private var store

    var body: some View {
        HStack(spacing: 0) {
            Sidebar()
                .frame(width: 232)
            Group {
                switch store.section {
                case .hall: HallView()
                case .schedule: ScheduleView()
                case .info: InfoView()
                case .diary: DiaryView()
                case .account: AccountView()
                case .lessons, .camps, .admin: WebSectionView(section: store.section)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Theme.page)
        }
        .ignoresSafeArea()
    }
}

private struct Sidebar: View {
    @Environment(MacStore.self) private var store

    private let main: [MacSection] = [.hall, .schedule, .lessons, .info, .diary]
    private let manage: [MacSection] = [.camps, .admin]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 10) {
                Image("LogoMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 34, height: 30)
                VStack(alignment: .leading, spacing: 0) {
                    Text("TK Koškovi").font(.system(size: 16, weight: .heavy)).foregroundStyle(.white)
                    Text("Taneční sál").font(.system(size: 11, weight: .medium)).foregroundStyle(Theme.accentSoft)
                }
            }
            .padding(.horizontal, 14)
            .padding(.top, 44)
            .padding(.bottom, 18)

            ForEach(main) { item(for: $0) }
            Text("Správa")
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(Theme.accentSoft.opacity(0.8))
                .padding(.horizontal, 14)
                .padding(.top, 16)
                .padding(.bottom, 2)
            ForEach(manage) { item(for: $0) }

            Spacer()

            Button { store.section = .account } label: {
                HStack(spacing: 10) {
                    Text(String(store.displayName.prefix(1)).uppercased().ifEmptyMac("?"))
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(Theme.ink)
                        .frame(width: 30, height: 30)
                        .background(Circle().fill(Theme.accentSoft))
                    VStack(alignment: .leading, spacing: 0) {
                        Text(store.isSignedIn ? store.displayName : "Přihlásit se")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        Text(store.isSignedIn ? "Účet" : "S účtem uvidíš víc")
                            .font(.system(size: 11))
                            .foregroundStyle(Theme.accentSoft)
                    }
                    Spacer(minLength: 0)
                }
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(store.section == .account ? 0.18 : 0.08)))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(10)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Theme.sidebar)
    }

    private func item(for section: MacSection) -> some View {
        let isOn = store.section == section

        return Button { store.section = section } label: {
            HStack(spacing: 10) {
                Image(systemName: section.icon)
                    .font(.system(size: 14, weight: .semibold))
                    .frame(width: 20)
                Text(section.title).font(.system(size: 14, weight: isOn ? .bold : .medium))
                Spacer(minLength: 0)
            }
            .foregroundStyle(isOn ? Color.white : Theme.accentSoft)
            .padding(.horizontal, 12)
            .frame(height: 34)
            .background(RoundedRectangle(cornerRadius: 9).fill(.white.opacity(isOn ? 0.18 : 0)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 10)
    }
}

extension String {
    func ifEmptyMac(_ other: String) -> String { isEmpty ? other : self }
}

// What the Mac does not do yet: opens the web.
struct WebSectionView: View {
    let section: MacSection
    @Environment(\.openURL) private var openURL

    private var path: String {
        switch section {
        case .lessons: return "/lekce"
        case .camps: return "/admin/soustredeni"
        default: return "/admin"
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            SectionHeader(title: section.title)
            VStack(spacing: 14) {
                Image(systemName: section.icon).font(.system(size: 40)).foregroundStyle(Theme.accent)
                Text("Tahle část je zatím na webu").font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.ink)
                Text("V aplikaci pro Mac přibude v další verzi.").foregroundStyle(Theme.inkMuted)
                Button("Otevřít na webu") { openURL(AppConfig.webURL(path)) }
                    .buttonStyle(PrimaryButtonStyle())
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

// For the previews on GitHub (-snapshot <file>): the app draws the section
// into a window of its own off the screen, saves the picture and quits. The
// machine there may not show (or record) windows on its screen.
final class SnapshotDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let path = MacStore.argument("-snapshot") else { return }
        Snapshot.log("start \(path)")
        Task { @MainActor in await Snapshot.take(to: path) }
    }
}

enum Snapshot {
    static func log(_ text: String) {
        FileHandle.standardError.write(Data("snapshot: \(text)\n".utf8))
    }

    @MainActor
    static func take(to path: String) async {
        // -dark: the dark look (the machine there keeps the light one).
        if ProcessInfo.processInfo.arguments.contains("-dark") {
            NSApp.appearance = NSAppearance(named: .darkAqua)
        }
        let store = MacStore()
        await store.loadAll()
        let size = NSSize(width: 1280, height: 800)
        let view = NSHostingView(rootView: MacRoot().environment(store).frame(width: size.width, height: size.height))
        view.frame = NSRect(origin: .zero, size: size)
        let window = NSWindow(
            contentRect: NSRect(origin: NSPoint(x: -20_000, y: -20_000), size: size),
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.contentView = view
        window.orderBack(nil)
        try? await Task.sleep(for: .seconds(3))
        view.layoutSubtreeIfNeeded()
        view.display()

        guard let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds) else {
            log("obrázek se nepodařilo připravit")
            exit(1)
        }
        view.cacheDisplay(in: view.bounds, to: bitmap)
        guard let data = bitmap.representation(using: .png, properties: [:]) else {
            log("obrázek se nepodařilo vytvořit")
            exit(1)
        }
        do {
            try data.write(to: URL(fileURLWithPath: path))
            log("uloženo")
        } catch {
            log("zápis selhal: \(error)")
        }
        exit(0)
    }
}
