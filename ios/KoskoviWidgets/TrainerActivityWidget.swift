import ActivityKit
import SwiftUI
import WidgetKit

// A camp trainer's lesson: the time left, and who comes next. When it ends
// (the content is stale), the next one shows by itself.
struct TrainerActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TrainerLessonAttributes.self) { context in
            TrainerLockScreenView(state: context.state, isOver: context.isStale)
                .activityBackgroundTint(Brand.background)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let step = context.isStale ? context.state.next : context.state.current

            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(step?.isRunning == false ? "Začíná za" : "Končí za", systemImage: "figure.dance")
                        .font(.headline)
                        .foregroundStyle(Brand.soft)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if let step {
                        TimeLeft(until: step.until)
                            .font(.title2.weight(.bold))
                            .foregroundStyle(.white)
                            .multilineTextAlignment(.trailing)
                            .frame(maxWidth: 110, alignment: .trailing)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(step.map { "\($0.time) · \($0.title)" } ?? "Konec lekcí")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.white)
                        if !context.isStale, step?.isRunning == true, let next = context.state.next {
                            Text("Potom: \(next.title)").font(.caption).foregroundStyle(Brand.soft)
                        }
                    }
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: "figure.dance")
                    .foregroundStyle(Brand.accent)
            } compactTrailing: {
                if let step {
                    TimeLeft(until: step.until)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Brand.soft)
                        .frame(maxWidth: 48)
                }
            } minimal: {
                Image(systemName: "figure.dance")
                    .foregroundStyle(Brand.accent)
            }
            .keylineTint(Brand.accent)
        }
    }
}

private struct TimeLeft: View {
    let until: Date

    var body: some View {
        Text(timerInterval: until.addingTimeInterval(-24 * 60 * 60)...until, countsDown: true)
            .monospacedDigit()
    }
}

private struct TrainerLockScreenView: View {
    let state: TrainerLessonAttributes.ContentState
    let isOver: Bool

    var body: some View {
        if let step = isOver ? state.next : state.current {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(step.time)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Brand.soft)
                    Text(step.title)
                        .font(.title3.weight(.bold))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                    if !isOver, step.isRunning {
                        Text(state.next.map { "Potom: \($0.title)" } ?? "Poslední na dnešek")
                            .font(.caption)
                            .foregroundStyle(Brand.soft)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(step.isRunning ? "končí za" : "začíná za")
                        .font(.caption)
                        .foregroundStyle(Brand.soft)
                    TimeLeft(until: step.until)
                        .font(.title.weight(.heavy))
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 120, alignment: .trailing)
                }
            }
            .padding(16)
        } else {
            Text("Konec lekcí, dnes už nic dalšího nemáš.")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
        }
    }
}
