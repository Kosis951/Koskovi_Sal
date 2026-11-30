import SwiftUI
import UIKit

// A newer version in the App Store: the store itself says which one is there
// (nothing about the person is sent). TestFlight versions are newer, so their
// testers see nothing.
@MainActor
@Observable
final class AppUpdate {
    static let shared = AppUpdate()
    static let storeURL = URL(string: "https://apps.apple.com/cz/app/id6839238048")!

    // The offered version; nil: the app is up to date, or it was put off.
    private(set) var version: String?
    @ObservationIgnored private var checkedAt: Date?

    private static let putOffKey = "update.putOff"
    private static let putOffUntilKey = "update.putOffUntil"

    static var installed: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    }

    private struct Lookup: Decodable {
        struct Entry: Decodable {
            let version: String
            let minimumOsVersion: String?
        }

        let results: [Entry]
    }

    func check() async {
        if Demo.isOn {
            version = Demo.opens == "update" ? "9.9.9" : nil
            return
        }
        // Every few hours is enough.
        if let checkedAt, checkedAt.timeIntervalSinceNow > -4 * 3600 { return }
        // The number keeps old answers out of the caches on the way.
        let hour = Int(Date().timeIntervalSince1970 / 3600)
        guard let url = URL(string: "https://itunes.apple.com/lookup?bundleId=cz.tkkoskovi.sal&country=cz&h=\(hour)"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let entry = try? JSONDecoder().decode(Lookup.self, from: data).results.first else { return }

        checkedAt = Date()
        let isNewer = Self.isNewer(entry.version, than: Self.installed)
        let canInstall = entry.minimumOsVersion.map { !Self.isNewer($0, than: UIDevice.current.systemVersion) } ?? true
        let defaults = UserDefaults.standard
        let isPutOff = defaults.string(forKey: Self.putOffKey) == entry.version
            && defaults.double(forKey: Self.putOffUntilKey) > Date().timeIntervalSince1970

        version = isNewer && canInstall && !isPutOff ? entry.version : nil
    }

    // Offered again in three days.
    func putOff() {
        UserDefaults.standard.set(version, forKey: Self.putOffKey)
        UserDefaults.standard.set(Date().timeIntervalSince1970 + 3 * 86_400, forKey: Self.putOffUntilKey)
        version = nil
        checkedAt = nil
    }

    // "1.0.10" is newer than "1.0.9".
    static func isNewer(_ left: String, than right: String) -> Bool {
        let a = left.split(separator: ".").map { Int($0) ?? 0 }
        let b = right.split(separator: ".").map { Int($0) ?? 0 }

        for index in 0..<max(a.count, b.count) {
            let x = index < a.count ? a[index] : 0
            let y = index < b.count ? b[index] : 0
            if x != y { return x > y }
        }
        return false
    }
}

// "Nová verze aplikace" above the tabs.
struct AppUpdateBar: View {
    @State private var update = AppUpdate.shared
    @Environment(\.openURL) private var openURL

    var body: some View {
        if let version = update.version, !TourModel.shared.isActive {
            HStack(spacing: 12) {
                Image(systemName: "arrow.down.app")
                    .font(.title3)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Nová verze aplikace").font(.subheadline.weight(.semibold))
                    Text(version).font(.caption).opacity(0.8)
                }
                Spacer(minLength: 4)
                Button { openURL(AppUpdate.storeURL) } label: {
                    Text("Aktualizovat")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color(light: 0x003758, dark: 0x003758))
                        .padding(.horizontal, 14)
                        .frame(minHeight: 36)
                        .background(Capsule().fill(.white))
                }
                Button {
                    withAnimation { update.putOff() }
                } label: {
                    Image(systemName: "xmark")
                        .font(.footnote.weight(.semibold))
                        .frame(width: 32, height: 36)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Zavřít")
            }
            .buttonStyle(.plain)
            .foregroundStyle(.white)
            .padding(.leading, 14)
            .padding(.trailing, 6)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 16).fill(Theme.gradient))
            .shadow(color: .black.opacity(0.2), radius: 10, y: 4)
            .padding(.horizontal, 12)
            // Above the tab bar.
            .padding(.bottom, 62)
            .frame(maxWidth: 560)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }
}
