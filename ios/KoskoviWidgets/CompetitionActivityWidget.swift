import ActivityKit
import SwiftUI
import WidgetKit

// The competition day of the couples a trainer follows (started by the web).
struct CompetitionActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CompetitionActivityAttributes.self) { context in
            CompetitionLockScreenView(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(Brand.background)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("Soutěž", systemImage: "trophy")
                        .font(.headline)
                        .foregroundStyle(Brand.soft)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(context.state.done)/\(context.state.total)")
                        .font(.title2.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(.white)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.headline)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.white)
                            .lineLimit(2)
                        Text(context.attributes.title)
                            .font(.caption)
                            .foregroundStyle(Brand.soft)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: "trophy.fill")
                    .foregroundStyle(Brand.accent)
            } compactTrailing: {
                Text("\(context.state.done)/\(context.state.total)")
                    .font(.caption.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(Brand.soft)
            } minimal: {
                Image(systemName: "trophy.fill")
                    .foregroundStyle(Brand.accent)
            }
            .keylineTint(Brand.accent)
        }
    }
}

private struct CompetitionLockScreenView: View {
    let attributes: CompetitionActivityAttributes
    let state: CompetitionActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Image(systemName: "trophy.fill")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(Brand.accent))
                VStack(alignment: .leading, spacing: 1) {
                    Text(attributes.title)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    Text(state.headline)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Brand.soft)
                        .lineLimit(2)
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 0) {
                    Text("\(state.done)/\(state.total)")
                        .font(.title2.weight(.heavy))
                        .monospacedDigit()
                        .foregroundStyle(.white)
                    Text("kategorií")
                        .font(.caption2)
                        .foregroundStyle(Brand.soft)
                }
            }
            if state.total > 0 {
                ProgressView(value: Double(state.done), total: Double(state.total))
                    .tint(Brand.accent)
            }
            ForEach(Array(state.lines.prefix(3).enumerated()), id: \.offset) { _, line in
                Text(line)
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.9))
                    .lineLimit(1)
            }
        }
        .padding(16)
    }
}
