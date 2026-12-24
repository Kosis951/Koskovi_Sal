import AppKit
import SwiftUI

// The club's colours as in the iPhone app (Theme.swift) and on the web
// (globals.css), light and dark.
extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(nsColor: NSColor(name: nil) { appearance in
            let isDark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            let hex = isDark ? dark : light
            return NSColor(
                srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
                green: CGFloat((hex >> 8) & 0xFF) / 255,
                blue: CGFloat(hex & 0xFF) / 255,
                alpha: 1
            )
        })
    }
}

struct KindStyle {
    let background: Color
    let ink: Color
    let line: Color
}

enum Theme {
    static let page = Color(light: 0xF3F7FA, dark: 0x071621)
    static let surface = Color(light: 0xFFFFFF, dark: 0x0E2230)
    static let subtle = Color(light: 0xEEF4F8, dark: 0x142B3B)
    static let line = Color(light: 0xDBE6EE, dark: 0x1E3A4E)
    static let ink = Color(light: 0x003758, dark: 0xEAF4FA)
    static let inkMuted = Color(light: 0x4F6B7E, dark: 0xA8C1D1)
    static let inkSoft = Color(light: 0x8198A8, dark: 0x7893A6)
    static let accent = Color(light: 0x008FCC, dark: 0x1C9AD6)
    static let accentSoft = Color(light: 0xAFDFF9, dark: 0xAFDFF9)
    static let now = Color(light: 0xD64534, dark: 0xFF7A66)

    // The club's gradient (dark blue to bright blue), as the app's headers.
    static let gradient = LinearGradient(
        colors: [
            Color(light: 0x003758, dark: 0x021520),
            Color(light: 0x014D76, dark: 0x06314D),
            Color(light: 0x008FCC, dark: 0x0A5A85),
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static let sidebar = LinearGradient(
        colors: [Color(light: 0x003758, dark: 0x021520), Color(light: 0x014D76, dark: 0x06314D)],
        startPoint: .top,
        endPoint: .bottom
    )

    static let training = KindStyle(
        background: Color(light: 0xE2F3FD, dark: 0x113A55),
        ink: Color(light: 0x003758, dark: 0xD5EEFC),
        line: Color(light: 0x8FCDEF, dark: 0x2F6F98)
    )
    static let event = KindStyle(
        background: Color(light: 0xEEECFB, dark: 0x2A2650),
        ink: Color(light: 0x3C3489, dark: 0xDCD8FF),
        line: Color(light: 0xB8B2EC, dark: 0x4F47A0)
    )
    static let busy = KindStyle(
        background: Color(light: 0xFDEBE5, dark: 0x3D2420),
        ink: Color(light: 0x8C2F20, dark: 0xFFCFC2),
        line: Color(light: 0xEFB3A3, dark: 0x8A4535)
    )
    static let cleanup = KindStyle(
        background: Color(light: 0xFFF3D1, dark: 0x3A2F12),
        ink: Color(light: 0x6A4B00, dark: 0xF7DC97),
        line: Color(light: 0xE1B554, dark: 0x8A6A1F)
    )
    static let free = KindStyle(
        background: Color(light: 0xEAF6EE, dark: 0x1A2E22),
        ink: Color(light: 0x1F6040, dark: 0x9FDCB6),
        line: Color(light: 0xA9D8B9, dark: 0x2F6B47)
    )

    static let closed = KindStyle(
        background: Color(light: 0xE7EDF2, dark: 0x0A1A25),
        ink: Color(light: 0x4F6B7E, dark: 0xA8C1D1),
        line: Color(light: 0xD2DDE6, dark: 0x1B3448)
    )

    static func style(for booking: Booking) -> KindStyle {
        if booking.isTraining { return training }
        if booking.isClosed { return closed }
        return booking.isBusy ? busy : event
    }
}

// --- Shared pieces ---

extension View {
    // A white card on the page colour, as in the app.
    func card(padding: CGFloat = 16) -> some View {
        self
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Theme.surface))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }
}

// The coloured band on top of each section, like the app's header.
struct SectionHeader<Trailing: View>: View {
    let title: String
    var subtitle: String?
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 24, weight: .heavy)).foregroundStyle(.white)
                if let subtitle {
                    Text(subtitle).font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.accentSoft)
                }
            }
            Spacer(minLength: 8)
            trailing()
        }
        .padding(.horizontal, 24)
        .padding(.top, 26)
        .padding(.bottom, 18)
        .frame(maxWidth: .infinity)
        .background(Theme.gradient)
    }
}

extension SectionHeader where Trailing == EmptyView {
    init(title: String, subtitle: String? = nil) {
        self.init(title: title, subtitle: subtitle, trailing: { EmptyView() })
    }
}

// White pill buttons on the gradient.
struct HeaderButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 12)
            .frame(height: 30)
            .background(Capsule().fill(.white.opacity(configuration.isPressed ? 0.28 : 0.16)))
            .contentShape(Capsule())
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .frame(height: 32)
            .background(Capsule().fill(Theme.accent.opacity(configuration.isPressed ? 0.8 : 1)))
            .contentShape(Capsule())
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(Theme.accent)
            .padding(.horizontal, 14)
            .frame(height: 30)
            .background(Capsule().stroke(Theme.accent, lineWidth: 1.2))
            .opacity(configuration.isPressed ? 0.7 : 1)
            .contentShape(Capsule())
    }
}

struct Pill: View {
    let text: String
    let style: KindStyle

    var body: some View {
        Text(text)
            .font(.system(size: 11, weight: .bold))
            .foregroundStyle(style.ink)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Capsule().fill(style.background))
            .overlay(Capsule().stroke(style.line, lineWidth: 1))
    }
}

struct Hint: View {
    let text: String

    var body: some View {
        Text(text).font(.system(size: 12)).foregroundStyle(Theme.inkMuted).frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct CardTitle: View {
    let text: String
    var systemImage: String?

    var body: some View {
        Label {
            Text(text).font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.ink)
        } icon: {
            if let systemImage { Image(systemName: systemImage).foregroundStyle(Theme.accent) }
        }
    }
}
