import SwiftUI

// A block in the trainer's week: an offered slot or a lesson.
struct LessonBlock: Identifiable, Hashable {
    let id: String
    let date: String
    let start: String
    let end: String
    let label: String
    // "free" | "pending" | "confirmed" | "taken" …
    let state: String
    let lesson: TrainerLesson?
    // Free time before the lesson: it moves there 24 hours ahead.
    var warn = false
}

extension TrainerCalendar {
    // As on the web: every offered slot, plus lessons whose offer was removed
    // later (they still take place).
    var weekBlocks: [LessonBlock] {
        let all = requests + lessons
        var blocks = slots.map { slot in
            LessonBlock(
                id: "\(slot.date)-\(slot.start)",
                date: slot.date,
                start: slot.start,
                end: slot.end,
                label: slot.requester ?? (slot.state == "free" ? "Volno" : slot.state == "taken" ? "Obsazeno" : ""),
                state: slot.state,
                lesson: slot.lessonId.flatMap { id in all.first { $0.id == id } },
                warn: slot.gap == true
            )
        }
        let known = Set(slots.compactMap(\.lessonId))

        for lesson in all where !known.contains(lesson.id) && (lesson.status == "pending" || lesson.status == "confirmed") {
            blocks.append(LessonBlock(
                id: lesson.id,
                date: lesson.date,
                start: lesson.start,
                end: lesson.end,
                label: lesson.requester,
                state: lesson.status,
                lesson: lesson,
                warn: lesson.shiftTo != nil
            ))
        }
        return blocks
    }
}

// The trainer's lessons as a week time grid, like the hall calendar: days side
// by side (wider than the phone, scrolls sideways), each slot or lesson a
// block at its time. Weeks ahead as far as slots are offered.
struct LessonsWeekView: View {
    let blocks: [LessonBlock]
    let onTap: (LessonBlock) -> Void
    @State private var weekOffset = 0

    private let weeks = 6
    private let hourHeight: CGFloat = 56
    private let columnWidth: CGFloat = 96
    private let timeWidth: CGFloat = 40

    private var hourRange: (Int, Int) {
        guard !blocks.isEmpty else { return (9 * 60, 18 * 60) }
        let first = blocks.map { Dates.minutes($0.start) }.min() ?? 9 * 60
        let last = blocks.map { Dates.minutes($0.end) }.max() ?? 18 * 60
        return (first / 60 * 60, Int((Double(last) / 60).rounded(.up)) * 60)
    }

    var body: some View {
        let today = Dates.todayKey()
        let monday = Dates.addDays(weekOffset * 7, to: Dates.weekStart(today))
        let days = (0..<7).map { Dates.addDays($0, to: monday) }
        let (rangeStart, rangeEnd) = hourRange
        let height = CGFloat(rangeEnd - rangeStart) / 60 * hourHeight
        let top = { (minutes: Int) in CGFloat(minutes - rangeStart) / 60 * hourHeight }

        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                weekButton("chevron.left", disabled: weekOffset == 0) { weekOffset -= 1 }
                weekButton("chevron.right", disabled: weekOffset >= weeks) { weekOffset += 1 }
                Text("\(Dates.dayNumber(days[0])). – \(Dates.shortDay(days[6]).split(separator: " ").dropFirst().joined(separator: " "))")
                    .font(.headline.weight(.heavy))
                    .foregroundStyle(Theme.ink)
                Spacer()
                if weekOffset != 0 {
                    Button("Tento týden") { withAnimation(.snappy) { weekOffset = 0 } }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Theme.accent)
                }
            }

            legend

            ScrollView(.horizontal, showsIndicators: false) {
                VStack(spacing: 0) {
                    HStack(spacing: 0) {
                        Color.clear.frame(width: timeWidth, height: 1)
                        ForEach(days, id: \.self) { day in
                            VStack(spacing: 2) {
                                Text(Dates.shortWeekday(day).uppercased())
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(Theme.inkMuted)
                                Text(Dates.dayNumber(day))
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(day == today ? Color.white : Theme.ink)
                                    .frame(minWidth: 28, minHeight: 28)
                                    .background(Circle().fill(day == today ? Theme.brand : Color.clear))
                            }
                            .frame(width: columnWidth)
                            .padding(.vertical, 6)
                            .opacity(day < today ? 0.5 : 1)
                        }
                    }
                    Rectangle().fill(Theme.line).frame(height: 1)

                    HStack(alignment: .top, spacing: 0) {
                        ZStack(alignment: .topTrailing) {
                            ForEach(Array(stride(from: rangeStart, through: rangeEnd, by: 60)), id: \.self) { minutes in
                                Text(Dates.time(minutes))
                                    .font(.system(size: 10).monospacedDigit())
                                    .foregroundStyle(Theme.inkSoft)
                                    .padding(.trailing, 6)
                                    .offset(y: max(0, top(minutes) - 6))
                            }
                        }
                        .frame(width: timeWidth, height: height, alignment: .topTrailing)

                        ForEach(days, id: \.self) { day in
                            ZStack(alignment: .top) {
                                ForEach(Array(stride(from: rangeStart + 60, to: rangeEnd, by: 60)), id: \.self) { minutes in
                                    Rectangle()
                                        .fill(Theme.line.opacity(0.7))
                                        .frame(height: 1)
                                        .offset(y: top(minutes))
                                        .frame(maxHeight: .infinity, alignment: .top)
                                }
                                ForEach(blocks.filter { $0.date == day }) { block in
                                    blockView(block)
                                        .frame(height: max(18, top(Dates.minutes(block.end)) - top(Dates.minutes(block.start)) - 2))
                                        .padding(.horizontal, 2)
                                        .offset(y: top(Dates.minutes(block.start)) + 1)
                                        .frame(maxHeight: .infinity, alignment: .top)
                                }
                            }
                            .frame(width: columnWidth, height: height)
                            .background(day < today ? Theme.subtle.opacity(0.6) : Color.clear)
                            .overlay(alignment: .leading) { Rectangle().fill(Theme.line).frame(width: 1) }
                        }
                    }
                    .padding(.bottom, 4)
                }
            }
        }
        .card(padding: 12)
    }

    private func style(_ state: String) -> (background: Color, ink: Color, line: Color) {
        switch state {
        case "free": (Theme.surface, Theme.ink, Theme.accent)
        case "pending", "mine-pending": (Theme.cleanup.background, Theme.cleanup.ink, Theme.cleanup.line)
        case "mine-confirmed": (Theme.free.background, Theme.free.ink, Theme.free.line)
        case "confirmed": (Theme.training.background, Theme.training.ink, Theme.training.line)
        default: (Theme.subtle, Theme.inkSoft, Theme.line)
        }
    }

    @ViewBuilder
    private func blockView(_ block: LessonBlock) -> some View {
        let look = style(block.state)
        let shape = RoundedRectangle(cornerRadius: 6, style: .continuous)
        let content = VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 2) {
                if block.warn {
                    Image(systemName: "exclamationmark.circle.fill")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(Theme.busy.ink)
                }
                Text("\(block.start)–\(block.end)")
                    .font(.system(size: 10, weight: .semibold).monospacedDigit())
            }
            if !block.label.isEmpty {
                Text(block.label).font(.system(size: 11, weight: .semibold)).lineLimit(2)
            }
        }
        .foregroundStyle(look.ink)
        .padding(.horizontal, 5)
        .padding(.vertical, 2)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(shape.fill(look.background))
        .overlay(shape.stroke(look.line, lineWidth: 1))
        .clipShape(shape)

        if block.state == "taken" {
            content
        } else {
            Button { onTap(block) } label: { content }
                .buttonStyle(.plain)
                .accessibilityLabel("\(Dates.dayTitle(block.date)) \(block.start)–\(block.end) \(block.label)")
        }
    }

    private var legend: some View {
        HStack(spacing: 12) {
            legendItem("Volno", Theme.surface, Theme.accent)
            legendItem("Čeká", Theme.cleanup.background, Theme.cleanup.line)
            legendItem("Potvrzeno", Theme.training.background, Theme.training.line)
        }
        .font(.caption)
        .foregroundStyle(Theme.inkMuted)
    }

    private func legendItem(_ text: String, _ fill: Color, _ line: Color) -> some View {
        HStack(spacing: 5) {
            RoundedRectangle(cornerRadius: 3).fill(fill).overlay(RoundedRectangle(cornerRadius: 3).stroke(line, lineWidth: 1)).frame(width: 12, height: 12)
            Text(text)
        }
    }

    private func weekButton(_ icon: String, disabled: Bool, action: @escaping () -> Void) -> some View {
        Button { withAnimation(.snappy) { action() } } label: {
            Image(systemName: icon)
                .font(.subheadline.weight(.bold))
                .frame(width: 34, height: 34)
                .background(Circle().fill(Theme.subtle))
        }
        .buttonStyle(.plain)
        .foregroundStyle(Theme.ink)
        .disabled(disabled)
        .opacity(disabled ? 0.4 : 1)
    }
}
