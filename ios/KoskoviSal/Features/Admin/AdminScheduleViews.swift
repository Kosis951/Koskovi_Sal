import SwiftUI

private struct ScheduleDraft: Decodable {
    let title: String
    let body: String
    let published: Bool
    let cancelTrainings: Bool?
    // All schedules (one per trainer); nil from an older web.
    var schedules: [ScheduleEntry]? = nil
}

private struct ScheduleSaved: Decodable {
    let message: String?
    let schedule: ScheduleEntry?
}

// The visiting trainer's schedule: plain text as the trainer sends it. The
// text is edited in its own full-screen window, so the page never scrolls
// inside the text; saving stays at the bottom of the screen.
struct AdminScheduleView: View {
    @State private var entries: [ScheduleEntry] = []
    // The schedule being edited; nil for a new one.
    @State private var selectedID: Int?
    @State private var switchTarget: ScheduleEntry??
    @State private var isDeleting = false
    // The web knows more schedules (an older one only one).
    @State private var hasList = false
    @State private var title = ""
    @State private var text = ""
    @State private var published = false
    @State private var cancelTrainings = false
    @State private var saved: ScheduleDraftState?
    @State private var isSaving = false
    @State private var isEditingText = false
    @State private var showsPreview = false
    @State private var announcing: AnnouncementDraft?
    @State private var error: String?
    @State private var notice: String?
    @Environment(SessionModel.self) private var session

    private var isLoaded: Bool { saved != nil }
    private var current: ScheduleDraftState {
        ScheduleDraftState(title: title, text: text, published: published, cancelTrainings: cancelTrainings)
    }
    private var hasChanges: Bool { saved != nil && saved != current }
    private var days: [ScheduleDay] { ScheduleParser.parse(text, todayKey: Dates.todayKey()) }
    private var lessonCount: Int { days.reduce(0) { $0 + $1.rows.filter { $0.kind == .lesson }.count } }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let notice { NoticeBanner(text: notice) }
                if let error { ErrorBanner(text: error) }

                if saved?.published == true, session.canEditNews {
                    Button {
                        announcing = .schedule(title: title.trimmingCharacters(in: .whitespaces))
                    } label: {
                        Label("Oznámit lidem v Info", systemImage: "megaphone")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                }

                if hasList {
                    schedulePicker
                }

                VStack(spacing: 12) {
                    FieldBox(label: "Nadpis") {
                        TextField("Externí trenér", text: $title)
                    }
                    Toggle(isOn: $published) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Zveřejnit").font(.body.weight(.semibold))
                            Text("Uvidí ho všichni i bez přihlášení, propíše se do kalendáře sálu.").font(.caption).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .tint(Theme.accent)
                    Toggle(isOn: $cancelTrainings) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Zrušit tréninky v té době").font(.body.weight(.semibold))
                            Text("Jinak poběží tréninky vedle bloku trenéra.").font(.caption).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .tint(Theme.accent)
                }
                .card()
                .disabled(!isLoaded)

                Button { isEditingText = true } label: { textCard }
                    .buttonStyle(.plain)
                    .disabled(!isLoaded)

                if !days.isEmpty {
                    DisclosureGroup(isExpanded: $showsPreview) {
                        VStack(alignment: .leading, spacing: 8) {
                            ForEach(days) { day in
                                if let date = day.dateKey {
                                    Text(Dates.dayTitle(date).capitalized(with: Dates.czech))
                                        .font(.headline)
                                        .foregroundStyle(Theme.ink)
                                        .padding(.top, 6)
                                }
                                ForEach(day.rows) { row in
                                    ScheduleRowView(row: row, isPast: false, isNow: false, canRequest: false)
                                }
                            }
                        }
                        .padding(.top, 8)
                    } label: {
                        Label("Náhled, jak ho uvidí tanečníci", systemImage: "eye")
                            .font(.headline)
                            .foregroundStyle(Theme.ink)
                    }
                    .card()
                }

                if hasList, selectedID != nil {
                    Button(role: .destructive) { isDeleting = true } label: {
                        Label("Smazat rozpis", systemImage: "trash")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                }
            }
            .padding(16)
        }
        .confirmationDialog(
            "Rozpis má neuložené změny. Zahodit je?",
            isPresented: Binding(get: { switchTarget != nil }, set: { if !$0 { switchTarget = nil } }),
            titleVisibility: .visible
        ) {
            Button("Zahodit změny", role: .destructive) {
                if let target = switchTarget { open(target) }
                switchTarget = nil
            }
        }
        .confirmationDialog(
            "Smazat rozpis „\(title)“? Zmizí i jeho bloky z kalendáře sálu.",
            isPresented: $isDeleting,
            titleVisibility: .visible
        ) {
            Button("Smazat", role: .destructive) { Task { await remove() } }
        }
        .scrollDismissesKeyboard(.interactively)
        .pageBackground()
        .safeAreaInset(edge: .bottom, spacing: 0) { saveBar }
        .navigationTitle("Rozpis")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .sheet(item: $announcing) { draft in
            AnnouncementEditView(draft: draft) { notice = $0 }
        }
        .sheet(isPresented: $isEditingText) {
            ScheduleTextEditor(text: $text)
        }
    }

    private var textCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Text rozpisu", systemImage: "doc.plaintext")
                    .font(.headline)
                    .foregroundStyle(Theme.ink)
                Spacer()
                Text(text.isEmpty ? "Vložit" : "Upravit")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(Theme.accent)
            }
            Text(text.isEmpty ? "Zatím prázdný. Klepni a vlož rozpis, jak ho trenér poslal." : text)
                .font(.callout.monospaced())
                .foregroundStyle(text.isEmpty ? Theme.inkSoft : Theme.inkMuted)
                .lineLimit(5)
                .frame(maxWidth: .infinity, alignment: .leading)
            if !text.isEmpty {
                HStack(spacing: 8) {
                    Badge(text: days.count == 1 ? "1 den" : "\(days.count) dní", style: Theme.training)
                    Badge(text: "\(lessonCount) lekcí", style: Theme.event)
                }
            }
        }
        .card()
        .contentShape(Rectangle())
    }

    private var saveBar: some View {
        VStack(spacing: 6) {
            if hasChanges {
                Text("Máš neuložené změny")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Theme.cleanup.ink)
            }
            Button {
                Task { await save() }
            } label: {
                if isSaving { ProgressView().tint(.white) } else { Text(saveTitle) }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(isSaving || !isLoaded || !hasChanges)
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 8)
        .background(Theme.page.opacity(0.97).ignoresSafeArea(edges: .bottom))
    }

    private var saveTitle: String {
        if published && saved?.published == false { return "Uložit a zveřejnit" }
        if !published && saved?.published == true { return "Uložit a skrýt" }
        return "Uložit"
    }

    // One chip per trainer's schedule, and a new one.
    private var schedulePicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(entries) { entry in
                    chip(entry.title, detail: entry.published ? "zveřejněno" : "koncept", isOn: entry.id == selectedID) {
                        select(entry)
                    }
                }
                chip(selectedID == nil ? "Nový rozpis" : "+ Další", detail: nil, isOn: selectedID == nil) {
                    select(nil)
                }
            }
            .padding(.horizontal, 1)
        }
    }

    private func chip(_ text: String, detail: String?, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 0) {
                Text(text).font(.subheadline.weight(.semibold)).lineLimit(1)
                if let detail { Text(detail).font(.caption2).opacity(0.8) }
            }
            .foregroundStyle(isOn ? Color.white : Theme.ink)
            .padding(.horizontal, 14)
            .frame(minHeight: 40)
            .background(Capsule().fill(isOn ? Theme.accent : Theme.surface))
            .overlay(Capsule().stroke(isOn ? Theme.accent : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func select(_ entry: ScheduleEntry?) {
        guard entry?.id != selectedID else { return }
        if hasChanges {
            switchTarget = .some(entry)
        } else {
            open(entry)
        }
    }

    private func open(_ entry: ScheduleEntry?) {
        selectedID = entry?.id
        title = entry?.title ?? ""
        text = entry?.body ?? ""
        published = entry?.published ?? false
        cancelTrainings = entry?.cancelTrainings ?? false
        saved = current
    }

    private func load(select id: Int? = nil) async {
        do {
            let draft = try await API.get("/api/rozpis", as: ScheduleDraft.self)
            if let list = draft.schedules {
                hasList = true
                entries = list
                open(list.first { $0.id == (id ?? selectedID) } ?? list.first)
            } else {
                // An older web: one schedule.
                entries = []
                title = draft.title
                text = draft.body
                published = draft.published
                cancelTrainings = draft.cancelTrainings ?? false
                saved = current
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func remove() async {
        guard let id = selectedID else { return }

        do {
            let response = try await API.send("DELETE", "/api/rozpis?id=\(id)", as: MessageResponse.self)
            notice = response.message ?? "Smazáno."
            error = nil
            selectedID = nil
            await load()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }

        do {
            var body: [String: Any] = [
                "body": text,
                "cancelTrainings": cancelTrainings,
                "published": published,
                "title": title.trimmingCharacters(in: .whitespaces),
            ]
            if hasList {
                body["id"] = selectedID.map { $0 as Any } ?? "new"
            }
            let response = try await API.send("PUT", "/api/rozpis", body: body, as: ScheduleSaved.self)
            saved = current
            notice = response.message ?? "Uloženo."
            error = nil
            if hasList {
                await load(select: response.schedule?.id)
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct ScheduleDraftState: Equatable {
    let title: String
    let text: String
    let published: Bool
    let cancelTrainings: Bool
}

// The schedule's text on the whole screen: only the text scrolls here.
private struct ScheduleTextEditor: View {
    @Binding var text: String
    @Environment(\.dismiss) private var dismiss
    @FocusState private var isFocused: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Text("Řádek s datem (5.11.) začíná den, „10:00–10:45 – Jméno“ je lekce. Oběd a pauza se poznají, GROUP je seminář.")
                    .font(.caption)
                    .foregroundStyle(Theme.inkMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Theme.subtle)
                TextEditor(text: $text)
                    .font(.callout.monospaced())
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .scrollContentBackground(.hidden)
                    .padding(.horizontal, 12)
                    .focused($isFocused)
            }
            .background(Theme.surface.ignoresSafeArea())
            .navigationTitle("Text rozpisu")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    PasteButton(payloadType: String.self) { strings in
                        if let pasted = strings.first {
                            text = pasted
                        }
                    }
                    .labelStyle(.titleAndIcon)
                    .buttonBorderShape(.capsule)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Hotovo") { dismiss() }.fontWeight(.bold)
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Schovat klávesnici") { isFocused = false }
                }
            }
        }
        .presentationDragIndicator(.visible)
    }
}

struct AdminScheduleRequestsView: View {
    @State private var requests: [ScheduleRequest] = []
    @State private var isLoading = false
    @State private var error: String?
    @State private var showsDone = false

    private var shown: [ScheduleRequest] {
        requests.filter { showsDone || $0.status == "pending" }.sorted { ($0.date, $0.start) < ($1.date, $1.start) }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Picker("Zobrazit", selection: $showsDone) {
                    Text("Čekající").tag(false)
                    Text("Všechny").tag(true)
                }
                .pickerStyle(.segmented)

                AdminState(isLoading: isLoading, error: error, isEmpty: shown.isEmpty, emptyText: "Žádné žádosti.")

                ForEach(shown) { request in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Badge(text: request.kind == "move" ? "Přesun" : "Zrušení", style: request.kind == "move" ? Theme.event : Theme.busy)
                            Spacer()
                            if request.status == "done" {
                                Badge(text: "Vyřízeno", style: Theme.free)
                            }
                        }
                        Text("\(request.lessonName) · \(Dates.dayTitle(request.date)) \(request.start)–\(request.end)")
                            .font(.body.weight(.semibold))
                            .foregroundStyle(Theme.ink)
                        Text("Žádá: \(request.requesterName)").font(.subheadline).foregroundStyle(Theme.inkMuted)
                        if request.kind == "move" {
                            let preferred = request.preferred ?? ""
                            Text("Kam: \(preferred.isEmpty ? "neuvedeno, zeptej se" : preferred)")
                                .font(.subheadline.weight(preferred.isEmpty ? .regular : .semibold))
                                .foregroundStyle(preferred.isEmpty ? Theme.inkMuted : Theme.ink)
                        }
                        if let note = request.note, !note.isEmpty {
                            Text(note).font(.footnote).foregroundStyle(Theme.inkMuted)
                        }
                        HStack(spacing: 10) {
                            if let phone = request.phone, !phone.isEmpty, let url = URL(string: "https://wa.me/\(phone.filter(\.isNumber))") {
                                Link(destination: url) {
                                    Label("WhatsApp", systemImage: "message.fill")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.white)
                                        .frame(maxWidth: .infinity, minHeight: 40)
                                        .background(Capsule().fill(Color(red: 0.15, green: 0.68, blue: 0.38)))
                                }
                            }
                            Button(request.status == "done" ? "Vrátit" : "Vyřízeno") {
                                Task { await setStatus(request, request.status == "done" ? "pending" : "done") }
                            }
                            .buttonStyle(SecondaryButtonStyle())
                        }
                    }
                    .card()
                }
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle("Žádosti z rozpisu")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }

        do {
            requests = try await API.get("/api/rozpis/zadosti", as: ScheduleRequestsResponse.self).requests
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func setStatus(_ request: ScheduleRequest, _ status: String) async {
        do {
            _ = try await API.send("PATCH", "/api/rozpis/zadosti/\(API.segment(request.id))", body: ["status": status], as: Empty.self)
            await load()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
