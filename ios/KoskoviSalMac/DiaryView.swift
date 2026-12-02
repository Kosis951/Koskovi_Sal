import SwiftUI

// Deník: the couple's training diary (as on the web and in the iPhone app).
struct DiaryView: View {
    @Environment(MacStore.self) private var store
    @State private var editing: MacDiaryDraft?
    @State private var deleting: DiaryEntry?

    var body: some View {
        VStack(spacing: 0) {
            SectionHeader(title: "Tréninkový deník", subtitle: store.diary?.couple.name) {
                if let diary = store.diary {
                    HStack(spacing: 8) {
                        Button {
                            editing = MacDiaryDraft(kind: diary.couple.isMember ? "trenink" : "plan", minutes: diary.couple.isMember ? 90 : 0)
                        } label: { Label("Zapsat trénink", systemImage: "plus") }
                            .buttonStyle(HeaderButtonStyle())
                            .keyboardShortcut("n", modifiers: .command)
                        Button { editing = MacDiaryDraft(kind: "plan", minutes: 0) } label: {
                            Label("Plán", systemImage: "list.bullet.clipboard")
                        }
                        .buttonStyle(HeaderButtonStyle())
                    }
                }
            }
            if !store.isSignedIn {
                message("person.crop.circle", "Deník je pro přihlášené", "Přihlas se v Účtu. Deník je společný pro pár.")
            } else if let diary = store.diary {
                HStack(alignment: .top, spacing: 0) {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            if let error = store.diaryError {
                                Text(error).font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.busy.ink)
                            }
                            stats(diary.stats)
                            fromTrainers(diary.entries)
                            entries(diary)
                        }
                        .padding(24)
                    }
                    Divider()
                    side(diary)
                        .frame(width: 290)
                        .background(Theme.surface)
                }
            } else {
                message("person.2", "Deník je pro pár", store.diaryError ?? "Načítám…")
            }
        }
        .sheet(item: $editing) { draft in
            MacEntryEditor(draft: draft, isMember: store.diary?.couple.isMember ?? true) { body, id in
                await store.sendDiary(id == nil ? "POST" : "PUT", id.map { "/api/denik/\($0)" } ?? "/api/denik", body)
            }
        }
        .alert("Smazat záznam?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting) { entry in
            Button("Smazat", role: .destructive) { Task { await store.sendDiary("DELETE", "/api/denik/\(entry.id)", nil) } }
            Button("Zpět", role: .cancel) {}
        } message: { _ in
            Text("Nejde to vrátit.")
        }
    }

    private func message(_ icon: String, _ title: String, _ text: String) -> some View {
        VStack(spacing: 10) {
            Image(systemName: icon).font(.system(size: 36)).foregroundStyle(Theme.accent)
            Text(title).font(.system(size: 17, weight: .bold)).foregroundStyle(Theme.ink)
            Text(text).foregroundStyle(Theme.inkMuted)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func stats(_ stats: DiaryStats) -> some View {
        let weeks = stats.weeks ?? []
        let most = max(weeks.map(\.minutes).max() ?? 1, 1)

        return VStack(alignment: .leading, spacing: 14) {
            CardTitle(text: "Poslední 4 týdny", systemImage: "chart.bar.fill")
            HStack(spacing: 12) {
                metric("Jednotek", "\(stats.units)")
                metric("Čas", DiaryText.hours(stats.minutes))
                metric("Náročnost", stats.averageIntensity > 0 ? String(format: "%.1f / 10", stats.averageIntensity).replacingOccurrences(of: ".", with: ",") : "–")
                metric("Zátěž", (stats.load ?? 0) > 0 ? "\(stats.load ?? 0)" : "–")
            }
            if let share = stats.share {
                GeometryReader { geometry in
                    HStack(spacing: 0) {
                        Rectangle().fill(Theme.accent).frame(width: geometry.size.width * stats.stt / (stats.stt + stats.lat))
                        Rectangle().fill(Theme.event.line)
                    }
                }
                .frame(height: 10)
                .clipShape(Capsule())
                Text(share).font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.ink)
            }
            HStack(alignment: .bottom, spacing: 10) {
                ForEach(weeks, id: \.start) { week in
                    VStack(spacing: 4) {
                        VStack(spacing: 0) {
                            Spacer(minLength: 0)
                            Rectangle().fill(Theme.line).frame(height: 90 * CGFloat(max(Double(week.minutes) - week.stt - week.lat, 0)) / CGFloat(most))
                            Rectangle().fill(Theme.event.line).frame(height: 90 * CGFloat(week.lat) / CGFloat(most))
                            Rectangle().fill(Theme.accent).frame(height: 90 * CGFloat(week.stt) / CGFloat(most))
                        }
                        .frame(height: 90)
                        .frame(maxWidth: .infinity)
                        .background(Theme.subtle)
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                        Text("\(week.units)×").font(.system(size: 11)).foregroundStyle(Theme.inkMuted)
                    }
                }
            }
            Hint(text: "Minuty za 8 týdnů: modře standard, fialově latina, šedě ostatní.")
        }
        .card(padding: 18)
    }

    private func metric(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.system(size: 11)).foregroundStyle(Theme.inkMuted)
            Text(value).font(.system(size: 20, weight: .heavy)).foregroundStyle(Theme.ink)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 10).fill(Theme.subtle))
    }

    @ViewBuilder private func fromTrainers(_ entries: [DiaryEntry]) -> some View {
        let plan = entries.first { $0.kind == "plan" }
        let notes = entries.filter { !($0.coachNote ?? "").isEmpty }.prefix(3)

        if plan != nil || !notes.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Label("Od trenéra", systemImage: "text.bubble.fill").font(.system(size: 15, weight: .bold))
                if let plan {
                    Text("Tréninkový plán od \(Dates.shortDay(plan.date)) · \(plan.authorName)").font(.system(size: 11, weight: .semibold))
                    Text(plan.note).font(.system(size: 13))
                }
                ForEach(Array(notes)) { entry in
                    Divider()
                    Text("K záznamu \(Dates.shortDay(entry.date)) · \(entry.coachName ?? "")").font(.system(size: 11, weight: .semibold))
                    Text(entry.coachNote ?? "").font(.system(size: 13))
                }
            }
            .foregroundStyle(Theme.training.ink)
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14).fill(Theme.training.background))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.training.line, lineWidth: 1))
        }
    }

    @ViewBuilder private func entries(_ diary: Diary) -> some View {
        let weeks = Dictionary(grouping: diary.entries) { DiaryText.weekStart($0.date) }.sorted { $0.key > $1.key }

        ForEach(weeks, id: \.key) { week in
            let done = week.value.filter { $0.kind != "plan" }

            Text("Týden od \(Dates.shortDay(week.key)) · \(done.count)× · \(DiaryText.hours(done.reduce(0) { $0 + $1.minutes }))")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(Theme.inkMuted)
                .padding(.top, 4)
            ForEach(week.value) { entry in entryCard(entry, diary) }
        }
    }

    private func entryCard(_ entry: DiaryEntry, _ diary: Diary) -> some View {
        let canEdit = diary.couple.isMember || entry.author.lowercased() == diary.username.lowercased()
        let details = [
            entry.style == "none" ? "" : DiaryText.style(entry.style),
            entry.minutes > 0 ? DiaryText.hours(entry.minutes) : "",
            entry.intensity > 0 ? "náročnost \(entry.intensity)/10" : "",
        ].filter { !$0.isEmpty }.joined(separator: " · ")

        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(Dates.shortDay(entry.date)) · \(DiaryText.kind(entry.kind))").font(.system(size: 14, weight: .bold)).foregroundStyle(Theme.ink)
                    if !details.isEmpty { Text(details).font(.system(size: 12)).foregroundStyle(Theme.inkMuted) }
                }
                Spacer()
                if canEdit {
                    Button {
                        editing = MacDiaryDraft(
                            id: entry.id, date: Dates.date(entry.date) ?? Date(), kind: entry.kind, style: entry.style,
                            minutes: entry.minutes, intensity: entry.intensity, note: entry.note
                        )
                    } label: { Image(systemName: "pencil") }
                        .buttonStyle(.borderless)
                        .help("Upravit")
                    Button { deleting = entry } label: { Image(systemName: "trash") }
                        .buttonStyle(.borderless)
                        .help("Smazat")
                }
            }
            if !entry.note.isEmpty { Text(entry.note).font(.system(size: 13)).foregroundStyle(Theme.ink) }
            if let note = entry.coachNote, !note.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    Label("Poznámka trenéra · \(entry.coachName ?? "")", systemImage: "text.bubble.fill").font(.system(size: 11, weight: .semibold))
                    Text(note).font(.system(size: 13))
                }
                .foregroundStyle(Theme.training.ink)
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 8).fill(Theme.training.background))
            }
            Text((entry.isTrainer ? "Trenér: " : "Zapsal/a: ") + entry.authorName
                + (entry.editors.isEmpty ? "" : " · doplnil/a: \(entry.editors.joined(separator: ", "))"))
                .font(.system(size: 11))
                .foregroundStyle(Theme.inkSoft)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14).fill(entry.kind == "plan" ? Theme.training.background : Theme.surface))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(entry.kind == "plan" ? Theme.training.line : Theme.line, lineWidth: 1))
    }

    private func side(_ diary: Diary) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CardTitle(text: "Co vás čeká", systemImage: "calendar")
                if diary.upcoming.isEmpty { Hint(text: "Nic naplánovaného.") }
                ForEach(diary.upcoming, id: \.source) { item in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.range ?? "\(Dates.shortDay(item.date)) \(item.start)").font(.system(size: 11, weight: .semibold)).foregroundStyle(Theme.inkMuted)
                        Text(item.title).font(.system(size: 13, weight: .bold)).foregroundStyle(Theme.ink)
                    }
                    .card(padding: 10)
                }
                if !diary.toLog.isEmpty {
                    CardTitle(text: "Doplnit do deníku", systemImage: "plus.circle").padding(.top, 8)
                    ForEach(diary.toLog, id: \.source) { item in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(Dates.shortDay(item.date)) \(item.start)–\(item.end)").font(.system(size: 11, weight: .semibold)).foregroundStyle(Theme.inkMuted)
                                Text(item.title).font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.ink)
                            }
                            Spacer()
                            Button("Zapsat") {
                                editing = MacDiaryDraft(
                                    date: Dates.date(item.date) ?? Date(), kind: "lekce", minutes: item.minutes > 0 ? item.minutes : 45,
                                    note: item.title, source: item.source
                                )
                            }
                            .buttonStyle(.link)
                        }
                        .card(padding: 10)
                    }
                }
                CardTitle(text: "Kdo deník vidí", systemImage: "person.2").padding(.top, 8)
                Hint(text: diary.trainers.isEmpty ? "Jen vy dva." : "Vy dva a \(diary.trainers.map(\.name).joined(separator: ", ")). Trenéry vybíráte na webu nebo v telefonu.")
            }
            .padding(16)
        }
    }
}

struct MacDiaryDraft: Identifiable {
    var id: Int?
    var date = Date()
    var kind = "trenink"
    var style = "both"
    var minutes = 90
    var intensity = 0
    var note = ""
    var source: String?

    var identity: String { "\(id ?? -1)\(source ?? "")\(kind)" }

    var body: [String: Any] {
        var entry: [String: Any] = [
            "date": Dates.key(date), "intensity": intensity, "kind": kind, "minutes": minutes, "note": note, "style": style,
        ]
        if let source { entry["source"] = source }
        return ["entry": entry]
    }
}

private struct MacEntryEditor: View {
    @State var draft: MacDiaryDraft
    let isMember: Bool
    let onSave: ([String: Any], Int?) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var isSaving = false

    private var isPlan: Bool { draft.kind == "plan" }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(draft.id != nil ? "Upravit záznam" : isPlan ? "Tréninkový plán" : "Nový záznam")
                .font(.system(size: 20, weight: .heavy))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(18)
                .background(Theme.gradient)
            Form {
                DatePicker(isPlan ? "Od kdy" : "Den", selection: $draft.date, displayedComponents: .date)
                Picker("Co to bylo", selection: $draft.kind) {
                    ForEach(DiaryText.kinds.filter { isMember || $0.0 != "soutez" }, id: \.0) { Text($0.1).tag($0.0) }
                }
                Picker("Tance", selection: $draft.style) {
                    ForEach(DiaryText.styles, id: \.0) { Text($0.1).tag($0.0) }
                }
                .pickerStyle(.segmented)
                Stepper("Minut: \(draft.minutes)", value: $draft.minutes, in: 0...720, step: 15)
                if !isPlan {
                    Picker("Náročnost", selection: $draft.intensity) {
                        Text("–").tag(0)
                        ForEach(1...10, id: \.self) { Text("\($0)").tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                TextField(isPlan ? "Plán" : "Poznámka", text: $draft.note, axis: .vertical)
                    .lineLimit(4...10)
            }
            .formStyle(.grouped)
            HStack {
                Spacer()
                Button("Zrušit") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                Button(isSaving ? "Ukládám…" : "Uložit") {
                    Task {
                        isSaving = true
                        if await onSave(draft.body, draft.id) { dismiss() }
                        isSaving = false
                    }
                }
                .keyboardShortcut(.defaultAction)
                .disabled(isSaving || (isPlan ? draft.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty : draft.minutes == 0))
            }
            .padding([.horizontal, .bottom], 18)
        }
        .frame(width: 520)
        .background(Theme.page)
    }
}
