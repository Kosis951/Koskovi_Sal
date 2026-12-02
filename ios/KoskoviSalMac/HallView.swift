import SwiftUI

// Kalendář sálu: the week side by side, the chosen day on the right.
struct HallView: View {
    @Environment(MacStore.self) private var store
    @State private var weekStart = Dates.weekStart(Dates.todayKey())
    @State private var selected = Dates.todayKey()

    private let firstHour = 9
    private let lastHour = 22
    private let hourHeight: CGFloat = 46

    private var days: [String] { (0..<7).map { Dates.addDays($0, to: weekStart) } }

    var body: some View {
        VStack(spacing: 0) {
            SectionHeader(title: "Kalendář sálu", subtitle: Dates.monthTitle(weekStart).capitalized) {
                HStack(spacing: 8) {
                    Button { weekStart = Dates.addDays(-7, to: weekStart) } label: { Image(systemName: "chevron.left") }
                        .buttonStyle(HeaderButtonStyle())
                    Button("Dnes") {
                        weekStart = Dates.weekStart(Dates.todayKey())
                        selected = Dates.todayKey()
                    }
                    .buttonStyle(HeaderButtonStyle())
                    Button { weekStart = Dates.addDays(7, to: weekStart) } label: { Image(systemName: "chevron.right") }
                        .buttonStyle(HeaderButtonStyle())
                }
            }
            HStack(spacing: 0) {
                week
                Divider()
                dayDetail
                    .frame(width: 280)
                    .background(Theme.surface)
            }
        }
    }

    private var week: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                Color.clear.frame(width: 50)
                ForEach(days, id: \.self) { day in
                    let isToday = day == Dates.todayKey()

                    Button { selected = day } label: {
                        VStack(spacing: 2) {
                            Text(Dates.shortWeekday(day).uppercased()).font(.system(size: 11, weight: .bold))
                            Text(Dates.dayNumber(day))
                                .font(.system(size: 17, weight: .heavy))
                                .frame(width: 32, height: 32)
                                .background(Circle().fill(isToday ? Theme.accent : .clear))
                                .foregroundStyle(isToday ? Color.white : Theme.ink)
                        }
                        .foregroundStyle(day == selected ? Theme.accent : Theme.inkMuted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(day == selected ? Theme.training.background : .clear)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            // Only as high as the day names; the hours take the rest.
            .fixedSize(horizontal: false, vertical: true)
            .background(Theme.surface)
            Divider()
            ScrollView {
                HStack(alignment: .top, spacing: 0) {
                    VStack(spacing: 0) {
                        ForEach(firstHour..<lastHour, id: \.self) { hour in
                            Text("\(hour):00")
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(Theme.inkSoft)
                                .frame(width: 50, height: hourHeight, alignment: .topTrailing)
                                .padding(.trailing, 6)
                        }
                    }
                    ForEach(days, id: \.self) { day in column(day) }
                }
                .padding(.bottom, 10)
            }
            .frame(maxHeight: .infinity)
        }
    }

    private func y(_ time: String) -> CGFloat {
        CGFloat(Dates.minutes(time) - firstHour * 60) / 60 * hourHeight
    }

    private func column(_ day: String) -> some View {
        let height = CGFloat(lastHour - firstHour) * hourHeight

        return ZStack(alignment: .topLeading) {
            VStack(spacing: 0) {
                ForEach(firstHour..<lastHour, id: \.self) { _ in
                    Rectangle().fill(Theme.line.opacity(0.6)).frame(height: 1).frame(height: hourHeight, alignment: .top)
                }
            }
            if let hours = store.hours(on: day) {
                // Before and after the opening hours.
                Rectangle().fill(Theme.subtle.opacity(0.8)).frame(height: max(y(hours.start), 0))
                Rectangle().fill(Theme.subtle.opacity(0.8)).frame(height: max(height - y(hours.end), 0)).offset(y: y(hours.end))
            }
            ForEach(store.bookings(on: day)) { booking in
                let style = Theme.style(for: booking)

                Button { selected = day } label: {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(booking.title).font(.system(size: 11, weight: .bold)).lineLimit(2)
                        Text("\(booking.start)–\(booking.end)").font(.system(size: 10))
                    }
                    .foregroundStyle(style.ink)
                    .padding(5)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(RoundedRectangle(cornerRadius: 6).fill(style.background))
                    .overlay(alignment: .leading) { Rectangle().fill(style.line).frame(width: 3) }
                    .clipShape(RoundedRectangle(cornerRadius: 6))
                }
                .buttonStyle(.plain)
                .frame(height: max(y(booking.end) - y(booking.start) - 2, 18))
                .offset(y: y(booking.start) + 1)
                .padding(.horizontal, 3)
            }
            if day == Dates.todayKey() {
                let now = Dates.nowTime()
                if Dates.minutes(now) >= firstHour * 60 && Dates.minutes(now) < lastHour * 60 {
                    Rectangle().fill(Theme.now).frame(height: 2).offset(y: y(now))
                }
            }
        }
        .frame(maxWidth: .infinity, minHeight: height, maxHeight: height, alignment: .topLeading)
        .overlay(alignment: .leading) { Rectangle().fill(Theme.line).frame(width: 1) }
        .background(day == selected ? Theme.training.background.opacity(0.35) : .clear)
    }

    private var dayDetail: some View {
        let bookings = store.bookings(on: selected)

        return ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text(Dates.dayTitle(selected).capitalized).font(.system(size: 17, weight: .heavy)).foregroundStyle(Theme.ink)
                if let hours = store.hours(on: selected) {
                    Hint(text: "Otevřeno \(hours.start)–\(hours.end)")
                }
                if bookings.isEmpty {
                    Text("Sál je celý den volný.").font(.system(size: 13)).foregroundStyle(Theme.free.ink)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Theme.free.background))
                }
                ForEach(bookings) { booking in
                    let style = Theme.style(for: booking)

                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text("\(booking.start)–\(booking.end)").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.inkMuted)
                            Spacer()
                            Pill(text: booking.kindLabel, style: style)
                        }
                        Text(booking.title).font(.system(size: 14, weight: .bold)).foregroundStyle(Theme.ink)
                        if let trainer = booking.trainer, !trainer.isEmpty {
                            Text(trainer).font(.system(size: 12)).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .card(padding: 12)
                }
            }
            .padding(16)
        }
    }
}
